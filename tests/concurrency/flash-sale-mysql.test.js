/**
 * REAL MYSQL CONCURRENCY PROOF TEST (NO MOCKS)
 * Chứng minh cơ chế InnoDB Transaction + SELECT ... FOR UPDATE + UNIQUE Idempotency-Key
 * khi 2 khách hàng đồng thời đặt mua sản phẩm cuối cùng trong Flash Sale.
 *
 * Chạy bằng lệnh: npm run test:concurrency
 */
const request = require("supertest");
const db = require("../../server/db");
const { app, hashPasswordScrypt, signToken } = require("../../server/index");

describe("Real MySQL Flash Sale Concurrency & Idempotency Tests", () => {
  let dbAvailable = false;
  let userA;
  let userB;
  let tokenA;
  let tokenB;
  let testProductId;
  let testVariantId;
  let testFlashSaleId;
  const createdOrderCodes = [];

  beforeAll(async () => {
    const connCheck = await db.testConnection();
    dbAvailable = Boolean(connCheck && connCheck.connected);
    if (!dbAvailable) {
      throw new Error(
        `Không thể kết nối MySQL thật (${connCheck && connCheck.host}:${connCheck && connCheck.port}/${connCheck && connCheck.database}): ` +
          `${(connCheck && connCheck.error) || "Vui lòng bật MySQL (XAMPP / MySQL Server / TiDB Cloud trong .env) trước khi chạy npm run test:concurrency."}`
      );
    }

    await db.ensureCmsTables();

    const suffix = Date.now();
    const passHash = hashPasswordScrypt("TestPass123!");
    const insA = await db.query(
      `INSERT INTO users (full_name, email, password_hash, phone, address, role, status, is_email_verified)
       VALUES (?, ?, ?, '0901111111', 'Test Addr A', 'customer', 'active', 1)`,
      [`Khách FlashSale A`, `concurrency_a_${suffix}@hkstore.test`, passHash]
    );
    const insB = await db.query(
      `INSERT INTO users (full_name, email, password_hash, phone, address, role, status, is_email_verified)
       VALUES (?, ?, ?, '0902222222', 'Test Addr B', 'customer', 'active', 1)`,
      [`Khách FlashSale B`, `concurrency_b_${suffix}@hkstore.test`, passHash]
    );

    userA = { id: insA.insertId, email: `concurrency_a_${suffix}@hkstore.test`, role: "customer" };
    userB = { id: insB.insertId, email: `concurrency_b_${suffix}@hkstore.test`, role: "customer" };
    tokenA = signToken(userA);
    tokenB = signToken(userB);

    const catRows = await db.query("SELECT id FROM categories LIMIT 1");
    const catId = catRows[0].id;

    const prodIns = await db.query(
      `INSERT INTO products (category_id, name, slug, description, base_price, thumbnail_url, images_json, is_active)
       VALUES (?, ?, ?, 'Concurrency test item', 500000, 'assets/images/error-404.svg', '["assets/images/error-404.svg"]', 1)`,
      [catId, `Flash Sale Concurrency Test ${suffix}`, `flash-sale-test-${suffix}`]
    );
    testProductId = prodIns.insertId;

    const varIns = await db.query(
      `INSERT INTO product_variants (product_id, sku, size, color, color_code, price, stock_quantity, image_url)
       VALUES (?, ?, 'L', 'Đen', '#111111', 500000, 1, 'assets/images/error-404.svg')`,
      [testProductId, `FS-CONC-${suffix}`]
    );
    testVariantId = varIns.insertId;

    const fsIns = await db.query(
      `INSERT INTO flash_sales (product_id, title, sale_price, flash_stock_limit, flash_sold_count, starts_at, ends_at, is_active)
       VALUES (?, 'CONCURRENCY FLASH SALE', 350000, 1, 0, DATE_SUB(NOW(), INTERVAL 10 MINUTE), DATE_ADD(NOW(), INTERVAL 1 HOUR), 1)`,
      [testProductId]
    );
    testFlashSaleId = fsIns.insertId;
  }, 30000);

  afterAll(async () => {
    if (!dbAvailable) return;
    try {
      for (const code of createdOrderCodes) {
        await db.query("DELETE FROM orders WHERE order_code = ?", [code]);
      }
      if (testFlashSaleId) await db.query("DELETE FROM flash_sales WHERE id = ?", [testFlashSaleId]);
      if (testVariantId) await db.query("DELETE FROM product_variants WHERE id = ?", [testVariantId]);
      if (testProductId) await db.query("DELETE FROM products WHERE id = ?", [testProductId]);
      if (userA) await db.query("DELETE FROM users WHERE id = ?", [userA.id]);
      if (userB) await db.query("DELETE FROM users WHERE id = ?", [userB.id]);
    } finally {
      await db.getPool().end();
    }
  });

  test("2 concurrent customers buying the last 1 Flash Sale item: exactly 1 succeeds (201), 1 fails (400), final stock = 0 (never negative)", async () => {
    const reqA = request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        customerInfo: { fullName: "Khách A", phone: "0901111111", address: "100 Lê Lợi, Q1" },
        paymentMethod: "cod",
        items: [{ variantId: testVariantId, quantity: 1 }]
      });

    const reqB = request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({
        customerInfo: { fullName: "Khách B", phone: "0902222222", address: "200 Nguyễn Huệ, Q1" },
        paymentMethod: "cod",
        items: [{ variantId: testVariantId, quantity: 1 }]
      });

    // Bắn đồng thời 2 yêu cầu vào MySQL thật (SELECT ... FOR UPDATE)
    const [resA, resB] = await Promise.all([reqA, reqB]);

    [resA, resB].forEach((r) => {
      if (r.body && r.body.order && r.body.order.id) createdOrderCodes.push(r.body.order.id);
    });

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 400]);

    // Kiểm tra dữ liệu thực tế trong MySQL sau khi 2 transaction hoàn tất
    const [vRow] = await db.query("SELECT stock_quantity FROM product_variants WHERE id = ?", [testVariantId]);
    const [fsRow] = await db.query("SELECT flash_sold_count FROM flash_sales WHERE id = ?", [testFlashSaleId]);
    const [ordCnt] = await db.query("SELECT COUNT(*) AS cnt FROM order_items WHERE variant_id = ?", [testVariantId]);

    expect(Number(vRow.stock_quantity)).toBe(0);
    expect(Number(fsRow.flash_sold_count)).toBe(1);
    expect(Number(ordCnt.cnt)).toBe(1);
  }, 20000);

  test("2 concurrent identical requests with the SAME Idempotency-Key create ONLY 1 order and deduct stock once", async () => {
    // Nạp lại 5 tồn kho & tắt flash sale limit để kiểm thử riêng Idempotency-Key
    await db.query("UPDATE product_variants SET stock_quantity = 5 WHERE id = ?", [testVariantId]);
    await db.query("UPDATE flash_sales SET is_active = 0 WHERE id = ?", [testFlashSaleId]);

    const sharedIdemKey = `REAL-IDEM-${Date.now()}`;
    const payload = {
      customerInfo: { fullName: "Khách A", phone: "0901111111", address: "100 Lê Lợi, Q1" },
      paymentMethod: "cod",
      items: [{ variantId: testVariantId, quantity: 1 }]
    };

    const [r1, r2] = await Promise.all([
      request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${tokenA}`)
        .set("Idempotency-Key", sharedIdemKey)
        .send(payload),
      request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${tokenA}`)
        .set("Idempotency-Key", sharedIdemKey)
        .send(payload)
    ]);

    expect([200, 201]).toContain(r1.status);
    expect([200, 201]).toContain(r2.status);
    expect(r1.body.order.id).toBe(r2.body.order.id);
    createdOrderCodes.push(r1.body.order.id);

    const [vRow] = await db.query("SELECT stock_quantity FROM product_variants WHERE id = ?", [testVariantId]);
    const [dupCnt] = await db.query("SELECT COUNT(*) AS cnt FROM orders WHERE idempotency_key = ?", [sharedIdemKey]);

    expect(Number(dupCnt.cnt)).toBe(1);
    expect(Number(vRow.stock_quantity)).toBe(4); // 5 - 1 = 4 (chỉ trừ 1 lần!)
  }, 20000);
});
