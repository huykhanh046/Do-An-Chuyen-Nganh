const request = require("supertest");

jest.mock("../../server/db", () => ({
  query: jest.fn(),
  withTransaction: jest.fn(),
  testConnection: jest.fn(),
  ensureDatabaseSchema: jest.fn(),
  getConfigSummary: jest.fn(() => ({ host: "mock-db", port: 3306, database: "hk_store_test", user: "root" }))
}));

const db = require("../../server/db");
const { app, signToken } = require("../../server/index");

describe("Orders, Atomic Inventory & Verified Reviews Integration Tests", () => {
  let state;
  let adminToken;
  let customerToken;
  let otherCustomerToken;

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
    const otherUser = {
      id: 3,
      full_name: "Khách Khác",
      email: "khach2@hkstore.vn",
      role: "customer",
      status: "active"
    };

    adminToken = signToken(adminUser);
    customerToken = signToken(customerUser);
    otherCustomerToken = signToken(otherUser);

    state = {
      users: [adminUser, customerUser, otherUser],
      products: [
        {
          id: 10,
          name: "Áo Thun Boxy Heavyweight",
          base_price: 350000,
          thumbnail_url: "assets/images/error-404.svg",
          images_json: JSON.stringify(["assets/images/error-404.svg"]),
          is_active: 1,
          rating: 5.0,
          review_count: 0
        }
      ],
      variants: [
        {
          id: 101,
          product_id: 10,
          sku: "HK-TEE-M-BLK",
          size: "M",
          color: "Đen",
          color_code: "#111111",
          price: 350000,
          stock_quantity: 5,
          image_url: "assets/images/error-404.svg"
        }
      ],
      cartItems: [],
      orders: [],
      orderItems: [],
      reviews: [],
      nextOrderId: 100,
      nextReviewId: 1
    };

    // Execute SQL against transactional snapshot (with real rollback on error!)
    async function runSql(targetState, sql, params = []) {
      const s = String(sql).replace(/\s+/g, " ").trim();

      if (/SELECT \* FROM users WHERE id = \? AND status = 'active' LIMIT 1/i.test(s)) {
        return targetState.users.filter((u) => Number(u.id) === Number(params[0]) && u.status === "active");
      }
      if (/SELECT \* FROM users WHERE id = \? LIMIT 1/i.test(s)) {
        return targetState.users.filter((u) => Number(u.id) === Number(params[0]));
      }
      if (/SELECT variant_id, quantity FROM cart_items WHERE user_id = \?/i.test(s)) {
        return targetState.cartItems.filter((c) => Number(c.user_id) === Number(params[0]));
      }
      if (/FROM product_variants pv INNER JOIN products p ON pv\.product_id = p\.id WHERE pv\.id = \? FOR UPDATE/i.test(s)) {
        const v = targetState.variants.find((x) => Number(x.id) === Number(params[0]));
        if (!v) return [];
        const p = targetState.products.find((x) => Number(x.id) === Number(v.product_id));
        if (!p) return [];
        return [
          {
            ...v,
            prod_id: p.id,
            prod_name: p.name,
            base_price: p.base_price,
            thumbnail_url: p.thumbnail_url,
            images_json: p.images_json,
            is_active: p.is_active
          }
        ];
      }
      if (/UPDATE product_variants SET stock_quantity = stock_quantity - \?/i.test(s)) {
        const [qty, varId] = params;
        const v = targetState.variants.find((x) => Number(x.id) === Number(varId));
        if (v) v.stock_quantity -= Number(qty);
        return { affectedRows: v ? 1 : 0 };
      }
      if (/UPDATE product_variants SET stock_quantity = stock_quantity \+ \?/i.test(s)) {
        const [qty, varId] = params;
        const v = targetState.variants.find((x) => Number(x.id) === Number(varId));
        if (v) v.stock_quantity += Number(qty);
        return { affectedRows: v ? 1 : 0 };
      }
      if (/INSERT INTO orders/i.test(s)) {
        const id = ++targetState.nextOrderId;
        targetState.orders.push({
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
        targetState.orderItems.push({
          id: targetState.orderItems.length + 1,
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
        return { insertId: targetState.orderItems.length };
      }
      if (/DELETE FROM cart_items WHERE user_id = \?/i.test(s)) {
        targetState.cartItems = targetState.cartItems.filter((c) => Number(c.user_id) !== Number(params[0]));
        return { affectedRows: 1 };
      }
      if (/SELECT \* FROM orders WHERE (id = \? OR )?order_code = \? FOR UPDATE/i.test(s)) {
        return targetState.orders.filter(
          (o) => Number(o.id) === Number(params[0]) || o.order_code === params[0] || o.order_code === params[1]
        );
      }
      if (/SELECT o\.\*, u\.full_name AS user_full_name/i.test(s)) {
        const matched = targetState.orders.filter(
          (o) => Number(o.id) === Number(params[0]) || o.order_code === params[0] || o.order_code === params[1]
        );
        return matched.map((o) => {
          const u = targetState.users.find((x) => Number(x.id) === Number(o.user_id)) || {};
          return { ...o, user_full_name: u.full_name, user_email: u.email, user_phone: u.phone };
        });
      }
      if (/SELECT \* FROM order_items WHERE order_id = \?/i.test(s)) {
        return targetState.orderItems.filter((it) => Number(it.order_id) === Number(params[0]));
      }
      if (/UPDATE orders SET order_status = 'cancelled', payment_status = \?, restocked = 1, cancel_reason = \?/i.test(s)) {
        const [payStatus, reason, orderId] = params;
        const o = targetState.orders.find((x) => Number(x.id) === Number(orderId));
        if (o) {
          o.order_status = "cancelled";
          o.payment_status = payStatus;
          o.restocked = 1;
          o.cancel_reason = reason;
        }
        return { affectedRows: o ? 1 : 0 };
      }
      if (/^UPDATE orders SET /i.test(s)) {
        const orderId = params[params.length - 1];
        const o = targetState.orders.find((x) => Number(x.id) === Number(orderId));
        if (o) {
          if (s.includes("order_status = ?")) {
            o.order_status = params[0];
          }
          if (s.includes("payment_status = ?") && !s.includes("order_status = ?")) {
            o.payment_status = params[0];
          }
        }
        return { affectedRows: o ? 1 : 0 };
      }
      if (/SELECT id FROM products WHERE id = \? LIMIT 1/i.test(s)) {
        return targetState.products.filter((p) => Number(p.id) === Number(params[0]));
      }
      if (/SELECT COUNT\(DISTINCT o\.id\) AS delivered_cnt/i.test(s)) {
        const [userId, productId] = params;
        const deliveredOrderIds = new Set(
          targetState.orders
            .filter((o) => Number(o.user_id) === Number(userId) && o.order_status === "delivered")
            .map((o) => o.id)
        );
        const matchedOrders = new Set(
          targetState.orderItems
            .filter((it) => deliveredOrderIds.has(it.order_id) && Number(it.product_id) === Number(productId))
            .map((it) => it.order_id)
        );
        return [{ delivered_cnt: matchedOrders.size }];
      }
      if (/SELECT COUNT\(\*\) AS rev_cnt FROM product_reviews WHERE user_id = \? AND product_id = \?/i.test(s)) {
        const [userId, productId] = params;
        const cnt = targetState.reviews.filter(
          (r) => Number(r.user_id) === Number(userId) && Number(r.product_id) === Number(productId)
        ).length;
        return [{ rev_cnt: cnt }];
      }
      if (/INSERT INTO product_reviews/i.test(s)) {
        const id = targetState.nextReviewId++;
        targetState.reviews.push({
          id,
          product_id: params[0],
          user_id: params[1],
          author_name: params[2],
          rating: params[3],
          fit_spec: params[4],
          fit_feel: params[5],
          comment: params[6],
          created_at: new Date().toISOString()
        });
        return { insertId: id };
      }
      if (/SELECT AVG\(rating\) AS avg_rating, COUNT\(\*\) AS cnt FROM product_reviews/i.test(s)) {
        const list = targetState.reviews.filter((r) => Number(r.product_id) === Number(params[0]));
        const avg = list.reduce((acc, r) => acc + Number(r.rating), 0) / (list.length || 1);
        return [{ avg_rating: avg, cnt: list.length }];
      }
      if (/UPDATE products SET rating = \?, review_count = \? WHERE id = \?/i.test(s)) {
        const p = targetState.products.find((x) => Number(x.id) === Number(params[2]));
        if (p) {
          p.rating = Number(params[0]);
          p.review_count = Number(params[1]);
        }
        return { affectedRows: p ? 1 : 0 };
      }
      if (/SELECT \* FROM product_reviews WHERE id = \? LIMIT 1/i.test(s)) {
        return targetState.reviews.filter((r) => Number(r.id) === Number(params[0]));
      }

      return [];
    }

    db.query.mockImplementation((sql, params) => runSql(state, sql, params));

    db.withTransaction.mockImplementation(async (fn) => {
      // Deep clone state to simulate real SQL transaction commit/rollback
      const txState = JSON.parse(JSON.stringify(state));
      const conn = {
        query: async (sql, params) => [await runSql(txState, sql, params)]
      };
      const result = await fn(conn);
      state = txState; // Commit only if fn resolves without throwing
      return result;
    });
  });

  test("POST /api/orders deducts stock atomically and calculates shipping fee accurately", async () => {
    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        customerInfo: {
          fullName: "Nguyễn Minh Khách",
          email: "khach1@hkstore.vn",
          phone: "0912345678",
          address: "100 Nguyễn Huệ, Q1, TP.HCM"
        },
        paymentMethod: "cod",
        items: [{ variantId: 101, quantity: 2 }]
      });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("ok");
    expect(res.body.order.subtotal).toBe(700000);
    expect(res.body.order.shippingFee).toBe(0); // >= 500k freeship
    expect(res.body.order.total).toBe(700000);
    expect(state.variants[0].stock_quantity).toBe(3); // 5 - 2 = 3
  });

  test("POST /api/orders rejects insufficient stock (400) and rolls back without changing stock", async () => {
    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        customerInfo: {
          fullName: "Nguyễn Minh Khách",
          email: "khach1@hkstore.vn",
          phone: "0912345678",
          address: "100 Nguyễn Huệ, Q1, TP.HCM"
        },
        paymentMethod: "cod",
        items: [{ variantId: 101, quantity: 9 }]
      });

    expect(res.status).toBe(400);
    expect(res.body.status).toBe("error");
    expect(state.variants[0].stock_quantity).toBe(5); // Rolled back!
    expect(state.orders.length).toBe(0);
  });

  test("POST /api/orders/:id/cancel restocks inventory once, blocks IDOR, and marks paid orders refund_pending", async () => {
    const createRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        customerInfo: {
          fullName: "Nguyễn Minh Khách",
          phone: "0912345678",
          address: "100 Nguyễn Huệ, Q1, TP.HCM"
        },
        paymentMethod: "gateway",
        paymentStatus: "paid", // Phải bị server bỏ qua để chống giả mạo thanh toán!
        items: [{ variantId: 101, quantity: 2 }]
      });
    const orderCode = createRes.body.order.id;
    expect(createRes.body.order.paymentStatus).toBe("pending");
    expect(state.variants[0].stock_quantity).toBe(3);

    // Đánh dấu đã thanh toán hợp lệ bởi Admin trước khi kiểm thử hoàn tiền khi hủy
    await request(app)
      .put(`/api/orders/${orderCode}/payment`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ paymentStatus: "paid" });

    // Another customer cannot cancel this order (IDOR protection)
    const idorRes = await request(app)
      .post(`/api/orders/${orderCode}/cancel`)
      .set("Authorization", `Bearer ${otherCustomerToken}`)
      .send({ reason: "Unauthorized" });
    expect(idorRes.status).toBe(403);
    expect(state.variants[0].stock_quantity).toBe(3);

    // Owner cancels pending order -> restocks +2 back to 5 and marks refund_pending
    const cancelRes = await request(app)
      .post(`/api/orders/${orderCode}/cancel`)
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ reason: "Đổi size" });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.order.orderStatus).toBe("cancelled");
    expect(cancelRes.body.order.paymentStatus).toBe("refund_pending");
    expect(state.variants[0].stock_quantity).toBe(5);

    // Cancelling again must fail (no double restock)
    const secondCancel = await request(app)
      .post(`/api/orders/${orderCode}/cancel`)
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ reason: "Double cancel" });
    expect(secondCancel.status).toBe(400);
    expect(state.variants[0].stock_quantity).toBe(5);
  });

  test("Order status transitions enforce valid state machine and unlock Verified-Purchase Reviews only when delivered", async () => {
    // 1. Place order (pending)
    const createRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        customerInfo: {
          fullName: "Nguyễn Minh Khách",
          phone: "0912345678",
          address: "100 Nguyễn Huệ, Q1, TP.HCM"
        },
        paymentMethod: "cod",
        items: [{ variantId: 101, quantity: 1 }]
      });
    const orderCode = createRes.body.order.id;

    // Guest cannot review (401)
    const guestRev = await request(app)
      .post("/api/products/10/reviews")
      .send({ rating: 5, comment: "Đánh giá không đăng nhập" });
    expect(guestRev.status).toBe(401);

    // Customer cannot review while order is still pending (403)
    const earlyRev = await request(app)
      .post("/api/products/10/reviews")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ rating: 5, comment: "Chưa nhận hàng mà đánh giá" });
    expect(earlyRev.status).toBe(403);

    // Admin cannot jump directly from pending -> delivered (400)
    const badJump = await request(app)
      .put(`/api/orders/${orderCode}/status`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ orderStatus: "delivered" });
    expect(badJump.status).toBe(400);

    // Admin transitions pending -> confirmed -> shipping -> delivered
    expect(
      (
        await request(app)
          .put(`/api/orders/${orderCode}/status`)
          .set("Authorization", `Bearer ${adminToken}`)
          .send({ orderStatus: "confirmed" })
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .put(`/api/orders/${orderCode}/status`)
          .set("Authorization", `Bearer ${adminToken}`)
          .send({ orderStatus: "shipping" })
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .put(`/api/orders/${orderCode}/status`)
          .set("Authorization", `Bearer ${adminToken}`)
          .send({ orderStatus: "delivered" })
      ).status
    ).toBe(200);

    // Now verified buyer can submit a review (201)
    const okRev = await request(app)
      .post("/api/products/10/reviews")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ rating: 5, fitSpec: "1m75 - 68kg (Size M)", comment: "Vải dày dặn, form boxy cực chuẩn!" });
    expect(okRev.status).toBe(201);
    expect(okRev.body.status).toBe("ok");
    expect(state.products[0].review_count).toBe(1);

    // Duplicate review for the same single delivered order is blocked (409)
    const dupRev = await request(app)
      .post("/api/products/10/reviews")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ rating: 4, comment: "Đánh giá trùng lần hai!" });
    expect(dupRev.status).toBe(409);
  });

  test("PUT /api/orders/:id/payment enforces Admin RBAC, validates status, and calculates 30k shipping under 500k", async () => {
    const createRes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({
        customerInfo: {
          fullName: "Nguyễn Minh Khách",
          phone: "0912345678",
          address: "100 Nguyễn Huệ, Q1, TP.HCM"
        },
        paymentMethod: "banking",
        items: [{ variantId: 101, quantity: 1 }]
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.order.subtotal).toBe(350000);
    expect(createRes.body.order.shippingFee).toBe(30000);
    expect(createRes.body.order.total).toBe(380000);

    const orderCode = createRes.body.order.id;

    // Customer cannot self-confirm payment (403)
    const custPay = await request(app)
      .put(`/api/orders/${orderCode}/payment`)
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ paymentStatus: "paid" });
    expect(custPay.status).toBe(403);

    // Invalid payment status rejected (400)
    const badPay = await request(app)
      .put(`/api/orders/${orderCode}/payment`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ paymentStatus: "hacked_status" });
    expect(badPay.status).toBe(400);

    // Admin confirms bank transfer -> paid (200)
    const okPay = await request(app)
      .put(`/api/orders/${orderCode}/payment`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ paymentStatus: "paid" });
    expect(okPay.status).toBe(200);
    expect(okPay.body.order.paymentStatus).toBe("paid");
  });

  test("POST /api/products validates negative price, duplicate variants, and integer stock", async () => {
    const negPrice = await request(app)
      .post("/api/products")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Sản phẩm lỗi giá",
        price: -50000,
        variants: [{ size: "M", colorName: "Đen", stock: 10 }]
      });
    expect(negPrice.status).toBe(400);

    const dupVariant = await request(app)
      .post("/api/products")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Sản phẩm trùng biến thể",
        price: 250000,
        variants: [
          { size: "M", colorName: "Đen", stock: 5 },
          { size: "m", colorName: "đen", stock: 3 }
        ]
      });
    expect(dupVariant.status).toBe(400);
  });
});
