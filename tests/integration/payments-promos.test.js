const request = require("supertest");

jest.mock("../../server/db", () => ({
  query: jest.fn(),
  withTransaction: jest.fn(),
  testConnection: jest.fn(),
  ensureCmsTables: jest.fn(async () => {}),
  dbConfig: { host: "mock-db", port: 3306, database: "hk_store_test", user: "root" }
}));

const db = require("../../server/db");
const {
  app,
  signToken,
  signVnpayParams,
  signMomoIpnPayload
} = require("../../server/index");

describe("VNPay/MoMo Signed Gateway, IPN Idempotency, Refund, Order Idempotency, Voucher & Flash Sale Tests", () => {
  let state;
  let adminToken;
  let customerToken;

  beforeEach(() => {
    jest.clearAllMocks();

    const adminUser = {
      id: 1,
      full_name: "Quản trị viên",
      email: "admin@hkstore.vn",
      role: "admin",
      status: "active"
    };
    const customerUser = {
      id: 2,
      full_name: "Nguyễn Minh Khách",
      email: "khach1@hkstore.vn",
      role: "customer",
      status: "active"
    };

    adminToken = signToken(adminUser);
    customerToken = signToken(customerUser);

    const now = Date.now();
    state = {
      users: [adminUser, customerUser],
      products: [
        {
          id: 10,
          name: "Áo Thun Boxy Flash Sale",
          base_price: 400000,
          thumbnail_url: "assets/images/error-404.svg",
          images_json: JSON.stringify(["assets/images/error-404.svg"]),
          is_active: 1
        }
      ],
      variants: [
        {
          id: 101,
          product_id: 10,
          sku: "HK-FS-M",
          size: "M",
          color: "Đen",
          color_code: "#111111",
          price: 400000,
          stock_quantity: 10,
          image_url: "assets/images/error-404.svg"
        }
      ],
      cartItems: [],
      orders: [],
      orderItems: [],
      paymentTransactions: [],
      vouchers: [
        {
          id: 1,
          code: "HK10",
          title: "Giảm 10% tối đa 100K đơn từ 300K",
          discount_type: "percent",
          discount_value: 10,
          max_discount: 100000,
          min_order_amount: 300000,
          usage_limit: 5,
          used_count: 0,
          starts_at: new Date(now - 3600000).toISOString(),
          ends_at: new Date(now + 86400000).toISOString(),
          is_active: 1
        },
        {
          id: 2,
          code: "EXPIRED50",
          title: "Voucher đã hết hạn",
          discount_type: "fixed",
          discount_value: 50000,
          max_discount: 50000,
          min_order_amount: 0,
          usage_limit: 10,
          used_count: 0,
          starts_at: new Date(now - 86400000 * 5).toISOString(),
          ends_at: new Date(now - 3600000).toISOString(),
          is_active: 1
        }
      ],
      flashSales: [
        {
          id: 1,
          product_id: 10,
          title: "FLASH SALE KHUNG GIỜ VÀNG",
          sale_price: 299000,
          flash_stock_limit: 2,
          flash_sold_count: 0,
          starts_at: new Date(now - 3600000).toISOString(),
          ends_at: new Date(now + 3600000).toISOString(),
          is_active: 1
        }
      ],
      homeShowcases: [],
      nextOrderId: 500,
      nextTxId: 1
    };

    async function runSql(st, sql, params = []) {
      const s = String(sql).replace(/\s+/g, " ").trim();

      if (/SELECT \* FROM users WHERE id = \? AND status = 'active' LIMIT 1/i.test(s)) {
        return st.users.filter((u) => Number(u.id) === Number(params[0]) && u.status === "active");
      }
      if (/SELECT \* FROM users WHERE id = \? LIMIT 1/i.test(s)) {
        return st.users.filter((u) => Number(u.id) === Number(params[0]));
      }
      if (/WHERE o\.idempotency_key = \? LIMIT 1/i.test(s)) {
        return st.orders
          .filter((o) => o.idempotency_key && o.idempotency_key === params[0])
          .map((o) => ({ ...o, user_full_name: "Khách", user_email: o.customer_email, user_phone: o.customer_phone }));
      }
      if (/SELECT variant_id, quantity FROM cart_items WHERE user_id = \?/i.test(s)) {
        return st.cartItems.filter((c) => Number(c.user_id) === Number(params[0]));
      }
      if (/FROM product_variants pv INNER JOIN products p ON pv\.product_id = p\.id WHERE pv\.id = \? FOR UPDATE/i.test(s)) {
        const v = st.variants.find((x) => Number(x.id) === Number(params[0]));
        if (!v) return [];
        const p = st.products.find((x) => Number(x.id) === Number(v.product_id));
        if (!p) return [];
        return [{ ...v, prod_id: p.id, prod_name: p.name, base_price: p.base_price, thumbnail_url: p.thumbnail_url, images_json: p.images_json, is_active: p.is_active }];
      }
      if (/SELECT \* FROM flash_sales WHERE product_id = \? AND is_active = 1/i.test(s)) {
        return st.flashSales.filter((f) => Number(f.product_id) === Number(params[0]) && f.is_active);
      }
      if (/UPDATE flash_sales SET flash_sold_count = flash_sold_count \+ \?/i.test(s)) {
        const f = st.flashSales.find((x) => Number(x.id) === Number(params[1]));
        if (f) f.flash_sold_count += Number(params[0]);
        return { affectedRows: f ? 1 : 0 };
      }
      if (/UPDATE product_variants SET stock_quantity = stock_quantity - \?/i.test(s)) {
        const v = st.variants.find((x) => Number(x.id) === Number(params[1]));
        if (v) v.stock_quantity -= Number(params[0]);
        return { affectedRows: v ? 1 : 0 };
      }
      if (/SELECT \* FROM vouchers WHERE code = \? LIMIT 1/i.test(s)) {
        return st.vouchers.filter((v) => v.code.toUpperCase() === String(params[0]).toUpperCase());
      }
      if (/UPDATE vouchers SET used_count = used_count \+ 1/i.test(s)) {
        const v = st.vouchers.find((x) => Number(x.id) === Number(params[0]));
        if (v) v.used_count += 1;
        return { affectedRows: v ? 1 : 0 };
      }
      if (/INSERT INTO orders/i.test(s)) {
        const id = ++st.nextOrderId;
        st.orders.push({
          id,
          order_code: params[0],
          user_id: params[1],
          customer_name: params[2],
          customer_email: params[3],
          customer_phone: params[4],
          customer_address: params[5],
          shipping_address_snapshot: params[6],
          subtotal: params[7],
          shipping_fee: params[8],
          voucher_code: params[9],
          discount_amount: params[10],
          total_amount: params[11],
          idempotency_key: params[12],
          payment_method: params[13],
          payment_provider: params[14],
          payment_ref: params[15],
          payment_status: params[16],
          order_status: "pending",
          restocked: 0,
          note: params[17],
          created_at: new Date().toISOString()
        });
        return { insertId: id };
      }
      if (/INSERT INTO order_items/i.test(s)) {
        st.orderItems.push({
          id: st.orderItems.length + 1,
          order_id: params[0],
          product_id: params[1],
          variant_id: params[2],
          product_name_snapshot: params[3],
          variant_info_snapshot: params[4],
          sku_snapshot: params[5],
          size_snapshot: params[6],
          color_name_snapshot: params[7],
          image_snapshot: params[8],
          quantity: params[9],
          unit_price: params[10],
          line_total: params[11]
        });
        return { insertId: st.orderItems.length };
      }
      if (/DELETE FROM cart_items WHERE user_id = \?/i.test(s)) {
        return { affectedRows: 1 };
      }
      if (/SELECT o\.\*, u\.full_name AS user_full_name/i.test(s)) {
        return st.orders
          .filter((o) => Number(o.id) === Number(params[0]) || o.order_code === params[0] || o.order_code === params[1])
          .map((o) => ({ ...o, user_full_name: "Khách", user_email: o.customer_email, user_phone: o.customer_phone }));
      }
      if (/SELECT \* FROM order_items WHERE order_id = \?/i.test(s)) {
        return st.orderItems.filter((it) => Number(it.order_id) === Number(params[0]));
      }
      if (/INSERT INTO payment_transactions/i.test(s)) {
        const id = st.nextTxId++;
        st.paymentTransactions.push({
          id,
          order_id: params[0],
          order_code: params[1],
          provider: params[2],
          txn_ref: params[3],
          amount: params[4],
          currency: "VND",
          status: "initiated",
          mode: params[5],
          signature: params[6],
          pay_url: params[7],
          gateway_trans_id: null,
          refund_ref: null
        });
        return { insertId: id };
      }
      if (/UPDATE orders SET payment_method = 'gateway', payment_provider = \?, payment_ref = \?/i.test(s)) {
        const o = st.orders.find((x) => Number(x.id) === Number(params[2]));
        if (o) {
          o.payment_method = "gateway";
          o.payment_provider = params[0];
          o.payment_ref = params[1];
        }
        return { affectedRows: o ? 1 : 0 };
      }
      if (/SELECT \* FROM payment_transactions WHERE txn_ref = \? AND provider = '(vnpay|momo)' FOR UPDATE/i.test(s)) {
        const provider = /provider = 'momo'/i.test(s) ? "momo" : "vnpay";
        return st.paymentTransactions.filter((t) => t.txn_ref === params[0] && t.provider === provider);
      }
      if (/SELECT \* FROM orders WHERE id = \? FOR UPDATE/i.test(s)) {
        return st.orders.filter((o) => Number(o.id) === Number(params[0]));
      }
      if (/SELECT \* FROM orders WHERE (id = \? OR )?order_code = \? FOR UPDATE/i.test(s)) {
        return st.orders.filter(
          (o) => Number(o.id) === Number(params[0]) || o.order_code === params[0] || o.order_code === params[1]
        );
      }
      if (/UPDATE payment_transactions SET status = \?, gateway_trans_id = \?, ipn_payload_json = \?/i.test(s)) {
        const tx = st.paymentTransactions.find((x) => Number(x.id) === Number(params[3]));
        if (tx) {
          tx.status = params[0];
          tx.gateway_trans_id = params[1];
          tx.ipn_payload_json = params[2];
        }
        return { affectedRows: tx ? 1 : 0 };
      }
      if (/UPDATE orders SET payment_status = 'paid', payment_provider = '(vnpay|momo)'/i.test(s)) {
        const o = st.orders.find((x) => Number(x.id) === Number(params[1]));
        if (o) {
          o.payment_status = "paid";
          o.payment_ref = params[0];
        }
        return { affectedRows: o ? 1 : 0 };
      }
      if (/SELECT \* FROM payment_transactions WHERE order_id = \? AND status IN/i.test(s)) {
        return st.paymentTransactions.filter(
          (t) => Number(t.order_id) === Number(params[0]) && (t.status === "paid" || t.status === "refund_pending")
        );
      }
      if (/UPDATE payment_transactions SET status = 'refunded', refund_ref = \?/i.test(s)) {
        const tx = st.paymentTransactions.find((x) => Number(x.id) === Number(params[2]));
        if (tx) {
          tx.status = "refunded";
          tx.refund_ref = params[0];
          tx.refund_reason = params[1];
        }
        return { affectedRows: tx ? 1 : 0 };
      }
      if (/SELECT id, name, base_price FROM products WHERE id = \? LIMIT 1/i.test(s)) {
        return st.products.filter((p) => Number(p.id) === Number(params[0]));
      }
      if (/INSERT INTO flash_sales/i.test(s)) {
        const id = st.flashSales.length + 10;
        const row = {
          id,
          product_id: params[0],
          title: params[1],
          sale_price: params[2],
          flash_stock_limit: params[3],
          flash_sold_count: 0,
          starts_at: params[4],
          ends_at: params[5],
          is_active: params[6]
        };
        st.flashSales.push(row);
        return { insertId: id };
      }
      if (/SELECT fs\.\*, p\.name AS product_name.*FROM flash_sales fs LEFT JOIN products p.*WHERE fs\.id = \? LIMIT 1/i.test(s)) {
        return st.flashSales
          .filter((f) => Number(f.id) === Number(params[0]))
          .map((f) => {
            const p = st.products.find((x) => Number(x.id) === Number(f.product_id)) || {};
            return { ...f, product_name: p.name, base_price: p.base_price, thumbnail_url: p.thumbnail_url, images_json: p.images_json };
          });
      }
      if (/SELECT id FROM vouchers WHERE code = \? LIMIT 1/i.test(s)) {
        return st.vouchers.filter((v) => v.code.toUpperCase() === String(params[0]).toUpperCase());
      }
      if (/INSERT INTO vouchers/i.test(s)) {
        const id = st.vouchers.length + 10;
        st.vouchers.push({
          id,
          code: params[0],
          title: params[1],
          discount_type: params[2],
          discount_value: params[3],
          max_discount: params[4],
          min_order_amount: params[5],
          usage_limit: params[6],
          used_count: 0,
          starts_at: params[7],
          ends_at: params[8],
          is_active: params[9]
        });
        return { insertId: id };
      }
      if (/SELECT id FROM products WHERE id = \? LIMIT 1/i.test(s)) {
        return st.products.filter((p) => Number(p.id) === Number(params[0]));
      }
      if (/SELECT id FROM home_showcases WHERE section = \? AND product_id = \? LIMIT 1/i.test(s)) {
        return st.homeShowcases.filter((h) => h.section === params[0] && Number(h.product_id) === Number(params[1]));
      }
      if (/INSERT INTO home_showcases/i.test(s)) {
        const id = st.homeShowcases.length + 1;
        st.homeShowcases.push({
          id,
          section: params[0],
          product_id: params[1],
          sort_order: params[2],
          is_active: params[3],
          created_at: new Date().toISOString()
        });
        return { insertId: id };
      }
      if (/SELECT hs\.\*, p\.name AS product_name.*FROM home_showcases hs LEFT JOIN products p.*WHERE hs\.id = \? LIMIT 1/i.test(s)) {
        return st.homeShowcases
          .filter((h) => Number(h.id) === Number(params[0]))
          .map((h) => {
            const p = st.products.find((x) => Number(x.id) === Number(h.product_id)) || {};
            return { ...h, product_name: p.name, base_price: p.base_price, original_price: null, badge: null, thumbnail_url: p.thumbnail_url, images_json: p.images_json };
          });
      }
      if (/SELECT \* FROM vouchers WHERE id = \? LIMIT 1/i.test(s)) {
        return st.vouchers.filter((v) => Number(v.id) === Number(params[0]));
      }
      if (/UPDATE orders SET payment_status = 'refunded'/i.test(s)) {
        const o = st.orders.find((x) => Number(x.id) === Number(params[0]));
        if (o) o.payment_status = "refunded";
        return { affectedRows: o ? 1 : 0 };
      }
      return [];
    }

    db.query.mockImplementation((sql, params) => runSql(state, sql, params));
    db.withTransaction.mockImplementation(async (fn) => {
      const txState = JSON.parse(JSON.stringify(state));
      const conn = { query: async (sql, params) => [await runSql(txState, sql, params)] };
      const res = await fn(conn);
      state = txState;
      return res;
    });
  });

  test("VNPay flow: creates HMAC-SHA512 txn, rejects bad checksum/amount, confirms valid IPN once (idempotent), and refunds once via Admin", async () => {
    // 1. Create order (Flash Sale applies 299k x 2 = 598k, freeship)
    const ordRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        customerInfo: { fullName: "Nguyễn Minh Khách", phone: "0912345678", address: "100 Lê Lợi, Q1" },
        paymentMethod: "gateway",
        paymentProvider: "vnpay",
        paymentStatus: "paid", // Spoof attempt must be ignored!
        items: [{ variantId: 101, quantity: 2 }]
      });

    expect(ordRes.status).toBe(201);
    expect(ordRes.body.order.paymentStatus).toBe("pending");
    expect(ordRes.body.order.total).toBe(598000); // Flash Sale price 299k * 2

    // 2. Initiate signed VNPay transaction
    const initRes = await request(app)
      .post("/api/payments/create")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ orderId: ordRes.body.order.id, provider: "vnpay" });

    expect(initRes.status).toBe(201);
    expect(initRes.body.transaction.signatureAlgorithm).toBe("HMAC-SHA512");
    const txnRef = initRes.body.transaction.txnRef;

    // 3. Forged signature IPN -> RspCode 97
    const badSig = await request(app).get("/api/payments/vnpay/ipn").query({
      vnp_TxnRef: txnRef,
      vnp_Amount: 598000 * 100,
      vnp_ResponseCode: "00",
      vnp_TransactionStatus: "00",
      vnp_SecureHash: "forged-checksum"
    });
    expect(badSig.body.RspCode).toBe("97");

    // 4. Valid signature but tampered amount -> RspCode 04
    const wrongAmtParams = {
      vnp_TxnRef: txnRef,
      vnp_Amount: 1000 * 100,
      vnp_ResponseCode: "00",
      vnp_TransactionStatus: "00",
      vnp_TransactionNo: "14001234"
    };
    wrongAmtParams.vnp_SecureHash = signVnpayParams(wrongAmtParams);
    const badAmt = await request(app).get("/api/payments/vnpay/ipn").query(wrongAmtParams);
    expect(badAmt.body.RspCode).toBe("04");

    // 5. Valid signed IPN -> RspCode 00 & order becomes paid
    const okParams = {
      vnp_TxnRef: txnRef,
      vnp_Amount: 598000 * 100,
      vnp_ResponseCode: "00",
      vnp_TransactionStatus: "00",
      vnp_TransactionNo: "14009999"
    };
    okParams.vnp_SecureHash = signVnpayParams(okParams);
    const okIpn = await request(app).get("/api/payments/vnpay/ipn").query(okParams);
    expect(okIpn.body.RspCode).toBe("00");
    expect(state.orders[0].payment_status).toBe("paid");

    // 6. Duplicate IPN replay -> RspCode 02 (idempotency!)
    const dupIpn = await request(app).get("/api/payments/vnpay/ipn").query(okParams);
    expect(dupIpn.body.RspCode).toBe("02");

    // 7. Customer cannot refund (403); Admin refunds once (200); second refund rejected (409)
    const custRefund = await request(app)
      .post("/api/payments/refund")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ orderId: ordRes.body.order.id });
    expect(custRefund.status).toBe(403);

    const adminRefund = await request(app)
      .post("/api/payments/refund")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ orderId: ordRes.body.order.id, reason: "Khách hủy đơn" });
    expect(adminRefund.status).toBe(200);
    expect(adminRefund.body.refundRef).toMatch(/^REF-VNPAY-/);
    expect(state.orders[0].payment_status).toBe("refunded");

    const doubleRefund = await request(app)
      .post("/api/payments/refund")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ orderId: ordRes.body.order.id });
    expect(doubleRefund.status).toBe(409);
  });

  test("MoMo flow: creates HMAC-SHA256 txn, validates IPN signature, amount & duplicate delivery", async () => {
    const ordRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        customerInfo: { fullName: "Nguyễn Minh Khách", phone: "0912345678", address: "100 Lê Lợi, Q1" },
        paymentMethod: "gateway",
        paymentProvider: "momo",
        items: [{ variantId: 101, quantity: 1 }]
      });
    const orderTotal = ordRes.body.order.total; // 299k + 30k ship = 329k

    const initRes = await request(app)
      .post("/api/payments/create")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ orderId: ordRes.body.order.id, provider: "momo" });
    expect(initRes.status).toBe(201);
    expect(initRes.body.transaction.signatureAlgorithm).toBe("HMAC-SHA256");
    const txnRef = initRes.body.transaction.txnRef;

    const momoIpnPayload = {
      partnerCode: "MOMO_HKSTORE_SANDBOX",
      orderId: txnRef,
      requestId: txnRef,
      amount: orderTotal,
      orderInfo: `Thanh toan ${ordRes.body.order.id}`,
      orderType: "momo_wallet",
      transId: 9876543210,
      resultCode: 0,
      message: "Successful.",
      payType: "qr",
      responseTime: Date.now(),
      extraData: ""
    };

    // Invalid signature -> 400
    const badRes = await request(app)
      .post("/api/payments/momo/ipn")
      .send({ ...momoIpnPayload, signature: "bad-sig" });
    expect(badRes.status).toBe(400);

    // Valid signature -> 200 & paid
    momoIpnPayload.signature = signMomoIpnPayload(momoIpnPayload);
    const okRes = await request(app).post("/api/payments/momo/ipn").send(momoIpnPayload);
    expect(okRes.status).toBe(200);
    expect(state.orders[0].payment_status).toBe("paid");

    // Duplicate MoMo IPN -> alreadyProcessed: true
    const dupRes = await request(app).post("/api/payments/momo/ipn").send(momoIpnPayload);
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.alreadyProcessed).toBe(true);
  });

  test("Idempotency-Key deduplicates repeated POST /api/orders without double-deducting stock", async () => {
    const idemKey = "HK-IDEM-TEST-001";
    const body = {
      customerInfo: { fullName: "Nguyễn Minh Khách", phone: "0912345678", address: "100 Lê Lợi, Q1" },
      paymentMethod: "cod",
      items: [{ variantId: 101, quantity: 1 }]
    };

    const first = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", idemKey)
      .send(body);
    expect(first.status).toBe(201);
    expect(state.variants[0].stock_quantity).toBe(9);

    const retry = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", idemKey)
      .send(body);
    expect(retry.status).toBe(200);
    expect(retry.body.deduplicated).toBe(true);
    expect(retry.body.order.id).toBe(first.body.order.id);
    expect(state.variants[0].stock_quantity).toBe(9); // Deducted ONLY ONCE!
  });

  test("Voucher validation & Flash Sale stock cap enforcement in POST /api/orders", async () => {
    // Expired voucher rejected
    const expRes = await request(app).post("/api/vouchers/validate").send({ code: "EXPIRED50", subtotal: 500000 });
    expect(expRes.status).toBe(400);

    // Below min_order_amount rejected
    const minRes = await request(app).post("/api/vouchers/validate").send({ code: "HK10", subtotal: 200000 });
    expect(minRes.status).toBe(400);

    // Exceeding Flash Sale stock limit (limit = 2, requesting 3) rejected with 400!
    const overFlash = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        customerInfo: { fullName: "Nguyễn Minh Khách", phone: "0912345678", address: "100 Lê Lợi, Q1" },
        paymentMethod: "cod",
        items: [{ variantId: 101, quantity: 3 }]
      });
    expect(overFlash.status).toBe(400);
    expect(state.variants[0].stock_quantity).toBe(10); // Rolled back!

    // Valid Flash Sale (299k x 2 = 598k) + Voucher HK10 (-10% = -59,800 -> 538,200)
    const okOrd = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        customerInfo: { fullName: "Nguyễn Minh Khách", phone: "0912345678", address: "100 Lê Lợi, Q1" },
        paymentMethod: "cod",
        voucherCode: "HK10",
        items: [{ variantId: 101, quantity: 2 }]
      });
    expect(okOrd.status).toBe(201);
    expect(okOrd.body.order.subtotal).toBe(598000);
    expect(okOrd.body.order.voucherCode).toBe("HK10");
    expect(okOrd.body.order.discountAmount).toBe(59800);
    expect(okOrd.body.order.total).toBe(538200);
    expect(state.vouchers[0].used_count).toBe(1);
    expect(state.flashSales[0].flash_sold_count).toBe(2);
  });

  test("Admin CRUD APIs for Flash Sale & custom Voucher enforce RBAC and business validation", async () => {
    // Customer blocked (403)
    const custFs = await request(app)
      .post("/api/admin/flash-sales")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ productId: 10, salePrice: 250000, flashStockLimit: 5, endsAt: new Date(Date.now() + 3600000).toISOString() });
    expect(custFs.status).toBe(403);

    const custVch = await request(app)
      .post("/api/admin/vouchers")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ code: "VIP20", discountType: "percent", discountValue: 20 });
    expect(custVch.status).toBe(403);

    // Admin Flash Sale: reject salePrice >= basePrice (400), accept valid (201)
    const badPriceFs = await request(app)
      .post("/api/admin/flash-sales")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ productId: 10, salePrice: 450000, flashStockLimit: 5, endsAt: new Date(Date.now() + 3600000).toISOString() });
    expect(badPriceFs.status).toBe(400);

    const okFs = await request(app)
      .post("/api/admin/flash-sales")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        productId: 10,
        title: "FLASH SALE 12.12",
        salePrice: 250000,
        flashStockLimit: 15,
        startsAt: new Date().toISOString(),
        endsAt: new Date(Date.now() + 86400000).toISOString()
      });
    expect(okFs.status).toBe(201);
    expect(okFs.body.flashSale.salePrice).toBe(250000);

    // Admin custom Voucher: reject duplicate code (409), accept new custom code (201)
    const dupVch = await request(app)
      .post("/api/admin/vouchers")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ code: "HK10", discountType: "percent", discountValue: 15 });
    expect(dupVch.status).toBe(409);

    const okVch = await request(app)
      .post("/api/admin/vouchers")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        code: "TET2026",
        title: "Ưu đãi Tết giảm 15%",
        discountType: "percent",
        discountValue: 15,
        maxDiscount: 120000,
        minOrderAmount: 350000,
        usageLimit: 50
      });
    expect(okVch.status).toBe(201);
    expect(okVch.body.voucher.code).toBe("TET2026");

    // Admin Home Showcases ('new_arrivals' & 'best_sellers'): RBAC 403 -> create 201 -> duplicate 409
    const custHs = await request(app)
      .post("/api/admin/home-showcases")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ section: "new_arrivals", productId: 10, sortOrder: 1 });
    expect(custHs.status).toBe(403);

    const okHs = await request(app)
      .post("/api/admin/home-showcases")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ section: "new_arrivals", productId: 10, sortOrder: 1, isActive: true });
    expect(okHs.status).toBe(201);
    expect(okHs.body.item.section).toBe("new_arrivals");

    const dupHs = await request(app)
      .post("/api/admin/home-showcases")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ section: "new_arrivals", productId: 10, sortOrder: 2 });
    expect(dupHs.status).toBe(409);

    const bestHs = await request(app)
      .post("/api/admin/home-showcases")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ section: "best_sellers", productId: 10, sortOrder: 1, isActive: true });
    expect(bestHs.status).toBe(201);
    expect(bestHs.body.item.section).toBe("best_sellers");
  });
});
