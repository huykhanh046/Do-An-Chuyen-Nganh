/**
 * HK STORE - ORDER & INVENTORY TRANSACTION SERVICE
 */
const db = require("../db");
const { AppError } = require("../utils/errors");
const {
  SHIPPING_CARRIERS,
  parseImagesJson,
  normalizeOrderStatus,
  normalizePaymentStatus,
  mapOrderRow
} = require("../utils/mappers");
const orderRepo = require("../repositories/orderRepository");

async function listOrders(user) {
  return orderRepo.findOrdersForUser(user);
}

async function getOrder(user, identifier) {
  const found = await orderRepo.findOrderByIdentifier(identifier);
  if (!found) throw new AppError(404, "Không tìm thấy đơn hàng.");
  const isAdmin = user.role === "admin";
  if (!isAdmin && Number(found.row.user_id) !== Number(user.id)) {
    throw new AppError(403, "Bạn không có quyền truy cập vào đơn hàng này!");
  }
  return found.dto;
}

async function createOrder(user, payload = {}) {
  const {
    customerInfo = {},
    paymentMethod = "cod",
    paymentProvider = null,
    paymentRef = null,
    paymentStatus = "pending",
    items: bodyItems
  } = payload;

  const fullName = String(customerInfo.fullName || "").trim();
  const email = String(customerInfo.email || user.email || "").trim();
  const phone = String(customerInfo.phone || "").replace(/[\s.-]/g, "").trim();
  const address = String(customerInfo.address || "").trim();
  const note = String(customerInfo.note || "").trim();

  if (fullName.length < 2 || !phone || address.length < 6) {
    throw new AppError(400, "Thông tin người nhận (họ tên, số điện thoại, địa chỉ) chưa hợp lệ.");
  }

  const allowedMethods = new Set(["cod", "banking", "bank_transfer", "gateway", "vnpay", "momo"]);
  const safeMethod = allowedMethods.has(paymentMethod) ? paymentMethod : "cod";
  const allowedPayStatus = new Set(["pending", "paid"]);
  const safePayStatus = allowedPayStatus.has(paymentStatus) ? paymentStatus : "pending";

  return db.withTransaction(async (conn) => {
    const [cartRows] = await conn.query("SELECT variant_id, quantity FROM cart_items WHERE user_id = ?", [user.id]);
    let requestedItems = cartRows.map((c) => ({ variantId: Number(c.variant_id), quantity: Number(c.quantity) }));
    if (requestedItems.length === 0 && Array.isArray(bodyItems) && bodyItems.length > 0) {
      requestedItems = bodyItems
        .map((it) => ({ variantId: Number(it.variantId), quantity: parseInt(it.quantity, 10) }))
        .filter((it) => Number.isInteger(it.variantId) && it.variantId > 0 && it.quantity > 0);
    }

    if (requestedItems.length === 0) {
      throw new AppError(400, "Giỏ hàng của bạn đang trống.");
    }

    const preparedItems = [];
    for (const reqItem of requestedItems) {
      const [vRows] = await conn.query(
        `SELECT pv.*, p.id AS prod_id, p.name AS prod_name, p.base_price, p.thumbnail_url, p.images_json, p.is_active
         FROM product_variants pv
         INNER JOIN products p ON pv.product_id = p.id
         WHERE pv.id = ? FOR UPDATE`,
        [reqItem.variantId]
      );

      if (!vRows || vRows.length === 0 || !vRows[0].is_active) {
        throw new AppError(400, "Một sản phẩm trong giỏ hàng không còn tồn tại hoặc đã ngừng kinh doanh.");
      }

      const v = vRows[0];
      const currentStock = Number(v.stock_quantity) || 0;
      if (currentStock < reqItem.quantity) {
        throw new AppError(
          400,
          `Biến thể "${v.prod_name}" (${v.size} - ${v.color}) chỉ còn ${currentStock} cái trong kho (Bạn đặt ${reqItem.quantity}).`
        );
      }

      await conn.query("UPDATE product_variants SET stock_quantity = stock_quantity - ?, updated_at = NOW() WHERE id = ?", [
        reqItem.quantity,
        v.id
      ]);

      const unitPrice = Number(v.base_price) || Number(v.price) || 0;
      const lineTotal = unitPrice * reqItem.quantity;
      const imgs = parseImagesJson(v.images_json, v.thumbnail_url);

      preparedItems.push({
        productId: v.prod_id,
        variantId: v.id,
        name: v.prod_name,
        sku: v.sku || "",
        size: v.size,
        colorName: v.color,
        image: v.image_url || imgs[0],
        unitPrice,
        quantity: reqItem.quantity,
        lineTotal
      });
    }

    const subtotal = preparedItems.reduce((s, it) => s + it.lineTotal, 0);
    const shippingFee = subtotal >= 500000 || subtotal === 0 ? 0 : 30000;
    const totalAmount = subtotal + shippingFee;

    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const randPart = Math.floor(1000 + Math.random() * 9000);
    const orderCode = `ORD-${datePart}-${randPart}`;
    const snapshotAddress = `Người nhận: ${fullName} | SĐT: ${phone} | Địa chỉ: ${address}`;

    const [orderIns] = await conn.query(
      `INSERT INTO orders (
        order_code, user_id, customer_name, customer_email, customer_phone, customer_address,
        shipping_address_snapshot, subtotal, shipping_fee, total_amount,
        payment_method, payment_provider, payment_ref, payment_status, order_status, note
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        orderCode,
        user.id,
        fullName,
        email,
        phone,
        address,
        snapshotAddress,
        subtotal,
        shippingFee,
        totalAmount,
        safeMethod,
        paymentProvider || null,
        paymentRef || null,
        safePayStatus,
        note
      ]
    );
    const newOrderId = orderIns.insertId;

    for (const it of preparedItems) {
      const variantInfoSnapshot = `SKU: ${it.sku || "N/A"} | Size: ${it.size} | Màu: ${it.colorName}`;
      await conn.query(
        `INSERT INTO order_items (
          order_id, product_id, variant_id, product_name_snapshot, variant_info_snapshot,
          sku_snapshot, size_snapshot, color_name_snapshot, image_snapshot, quantity, unit_price, line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newOrderId,
          it.productId,
          it.variantId,
          it.name,
          variantInfoSnapshot,
          it.sku,
          it.size,
          it.colorName,
          it.image,
          it.quantity,
          it.unitPrice,
          it.lineTotal
        ]
      );
    }

    await conn.query("DELETE FROM cart_items WHERE user_id = ?", [user.id]);

    const [oRows] = await conn.query(
      `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
       FROM orders o LEFT JOIN users u ON o.user_id = u.id WHERE o.id = ? LIMIT 1`,
      [newOrderId]
    );
    const [iRows] = await conn.query("SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC", [newOrderId]);
    return mapOrderRow(oRows[0], iRows);
  });
}

async function cancelOrder(user, identifier, rawReason) {
  const reason = String(rawReason || "Khách hàng yêu cầu hủy").trim();
  const isAdmin = user.role === "admin";

  return db.withTransaction(async (conn) => {
    const isNumeric = /^\d+$/.test(String(identifier));
    const [oRows] = isNumeric
      ? await conn.query("SELECT * FROM orders WHERE id = ? OR order_code = ? FOR UPDATE", [Number(identifier), identifier])
      : await conn.query("SELECT * FROM orders WHERE order_code = ? FOR UPDATE", [identifier]);

    if (!oRows || oRows.length === 0) throw new AppError(404, "Không tìm thấy đơn hàng.");

    const order = oRows[0];
    const curStatus = normalizeOrderStatus(order.order_status);

    if (!isAdmin) {
      if (Number(order.user_id) !== Number(user.id)) {
        throw new AppError(403, "Bạn không có quyền thao tác trên đơn hàng này.");
      }
      if (curStatus !== "pending") {
        throw new AppError(400, "Chỉ có thể hủy đơn hàng khi đơn đang ở trạng thái 'Chờ xác nhận'.");
      }
    } else if (curStatus !== "pending" && curStatus !== "confirmed") {
      throw new AppError(400, "Không thể hủy đơn hàng đang giao hoặc đã giao thành công.");
    }

    const [items] = await conn.query("SELECT * FROM order_items WHERE order_id = ?", [order.id]);

    if (!order.restocked) {
      for (const it of items) {
        if (it.variant_id) {
          await conn.query("UPDATE product_variants SET stock_quantity = stock_quantity + ?, updated_at = NOW() WHERE id = ?", [
            Number(it.quantity) || 0,
            it.variant_id
          ]);
        }
      }
    }

    const nextPayStatus = normalizePaymentStatus(order.payment_status) === "paid" ? "refund_pending" : order.payment_status;

    await conn.query(
      `UPDATE orders
       SET order_status = 'cancelled', payment_status = ?, restocked = 1, cancel_reason = ?, updated_at = NOW()
       WHERE id = ?`,
      [nextPayStatus, reason, order.id]
    );

    const [refreshed] = await conn.query(
      `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
       FROM orders o LEFT JOIN users u ON o.user_id = u.id WHERE o.id = ? LIMIT 1`,
      [order.id]
    );
    return mapOrderRow(refreshed[0], items);
  });
}

async function updateOrderStatus(identifier, body = {}) {
  const { orderStatus, order_status, paymentStatus, payment_status, shippingCarrier, trackingCode, tracking_code } = body;
  const nextStatus = orderStatus || order_status;
  const nextPay = paymentStatus || payment_status;
  const nextTracking = trackingCode !== undefined ? trackingCode : tracking_code;

  const found = await orderRepo.findOrderByIdentifier(identifier);
  if (!found) throw new AppError(404, "Không tìm thấy đơn hàng.");

  const order = found.row;
  const currentStatus = normalizeOrderStatus(order.order_status);

  if (nextStatus) {
    if (currentStatus === "cancelled") {
      throw new AppError(400, "Đơn hàng đã hủy, không thể thay đổi trạng thái.");
    }
    if (currentStatus === "delivered" && nextStatus !== "delivered") {
      throw new AppError(400, "Đơn hàng đã giao thành công, không thể đổi về trạng thái trước đó.");
    }
    const validTransitions = {
      pending: ["confirmed", "cancelled"],
      confirmed: ["shipping", "cancelled"],
      shipping: ["delivered"],
      delivered: ["delivered"]
    };
    const allowed = validTransitions[currentStatus] || [];
    if (!allowed.includes(nextStatus)) {
      throw new AppError(400, `Không thể chuyển trạng thái từ "${currentStatus}" sang "${nextStatus}".`);
    }
  }

  const updates = [];
  const params = [];

  if (nextStatus) {
    updates.push("order_status = ?");
    params.push(nextStatus);
  }
  if (nextPay) {
    updates.push("payment_status = ?");
    params.push(nextPay);
  }
  if (shippingCarrier && String(shippingCarrier).trim()) {
    const cleanCarrier = String(shippingCarrier).trim();
    updates.push("shipping_carrier = ?", "shipping_carrier_name = ?");
    params.push(cleanCarrier, SHIPPING_CARRIERS[cleanCarrier] || cleanCarrier);
  }
  if (nextTracking !== undefined && String(nextTracking).trim()) {
    updates.push("tracking_code = ?", "tracking_updated_at = NOW()");
    params.push(String(nextTracking).trim().toUpperCase());
    if (!shippingCarrier && !order.shipping_carrier) {
      updates.push("shipping_carrier = ?", "shipping_carrier_name = ?");
      params.push("spx", SHIPPING_CARRIERS.spx);
    }
  }

  if (updates.length === 0) throw new AppError(400, "Không có trường nào cần cập nhật!");

  const updated = await orderRepo.updateOrderFields(order.id, updates, params);
  return {
    order: updated.dto,
    message:
      nextStatus === "shipping"
        ? "Đã chuyển sang Đang giao hàng!"
        : nextStatus === "delivered"
        ? "Đã xác nhận Giao thành công!"
        : "Đã cập nhật trạng thái đơn hàng."
  };
}

async function updateOrderTracking(identifier, { shippingCarrier = "spx", trackingCode = "" }) {
  const cleanCode = String(trackingCode || "").trim().toUpperCase();
  if (!cleanCode) throw new AppError(400, "Vui lòng nhập mã vận đơn giao hàng hợp lệ.");

  const found = await orderRepo.findOrderByIdentifier(identifier);
  if (!found) throw new AppError(404, "Không tìm thấy đơn hàng.");

  const cleanCarrier = String(shippingCarrier || found.row.shipping_carrier || "spx").trim();
  const carrierName = SHIPPING_CARRIERS[cleanCarrier] || cleanCarrier;
  const updated = await orderRepo.updateOrderFields(
    found.row.id,
    ["shipping_carrier = ?", "shipping_carrier_name = ?", "tracking_code = ?", "tracking_updated_at = NOW()"],
    [cleanCarrier, carrierName, cleanCode]
  );

  return { order: updated.dto, message: "Đã cập nhật mã vận đơn giao hàng!" };
}

async function updateOrderPayment(identifier, paymentStatus) {
  const allowed = new Set(["pending", "paid", "refund_pending", "refunded"]);
  if (!allowed.has(paymentStatus)) {
    throw new AppError(400, "Trạng thái thanh toán không hợp lệ.");
  }
  const found = await orderRepo.findOrderByIdentifier(identifier);
  if (!found) throw new AppError(404, "Không tìm thấy đơn hàng.");

  const updated = await orderRepo.updateOrderFields(found.row.id, ["payment_status = ?"], [paymentStatus]);
  return { order: updated.dto, message: "Đã cập nhật trạng thái thanh toán." };
}

module.exports = {
  listOrders,
  getOrder,
  createOrder,
  cancelOrder,
  updateOrderStatus,
  updateOrderTracking,
  updateOrderPayment
};
