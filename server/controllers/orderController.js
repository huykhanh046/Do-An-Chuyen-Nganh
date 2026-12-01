/**
 * HK STORE - ORDER CONTROLLER
 */
const { sendServerError } = require("../utils/errors");
const orderService = require("../services/orderService");

async function listOrders(req, res) {
  try {
    const orders = await orderService.listOrders(req.user);
    return res.json({ status: "ok", orders });
  } catch (err) {
    return sendServerError(res, "GET /api/orders", err);
  }
}

async function getOrder(req, res) {
  try {
    const order = await orderService.getOrder(req.user, req.params.id);
    return res.json({ status: "ok", order });
  } catch (err) {
    return sendServerError(res, "GET /api/orders/:id", err);
  }
}

async function createOrder(req, res) {
  try {
    const order = await orderService.createOrder(req.user, req.body || {});
    return res.status(201).json({ status: "ok", order, message: "Đặt hàng thành công!" });
  } catch (err) {
    return sendServerError(res, "POST /api/orders", err);
  }
}

async function cancelOrder(req, res) {
  try {
    const order = await orderService.cancelOrder(req.user, req.params.id, req.body && req.body.reason);
    return res.json({ status: "ok", order, message: "Đã hủy đơn hàng và hoàn lại tồn kho thành công." });
  } catch (err) {
    return sendServerError(res, "POST /api/orders/:id/cancel", err);
  }
}

async function updateStatus(req, res) {
  try {
    const result = await orderService.updateOrderStatus(req.params.id, req.body || {});
    return res.json({ status: "ok", ...result });
  } catch (err) {
    return sendServerError(res, "PUT /api/orders/:id/status", err);
  }
}

async function updateTracking(req, res) {
  try {
    const result = await orderService.updateOrderTracking(req.params.id, req.body || {});
    return res.json({ status: "ok", ...result });
  } catch (err) {
    return sendServerError(res, "PUT /api/orders/:id/tracking", err);
  }
}

async function updatePayment(req, res) {
  try {
    const result = await orderService.updateOrderPayment(req.params.id, req.body && req.body.paymentStatus);
    return res.json({ status: "ok", ...result });
  } catch (err) {
    return sendServerError(res, "PUT /api/orders/:id/payment", err);
  }
}

module.exports = {
  listOrders,
  getOrder,
  createOrder,
  cancelOrder,
  updateStatus,
  updateTracking,
  updatePayment
};
