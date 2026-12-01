/**
 * HK STORE - CART CONTROLLER
 */
const { sendServerError } = require("../utils/errors");
const cartService = require("../services/cartService");

async function getCart(req, res) {
  try {
    const items = await cartService.getCart(req.user.id);
    return res.json({ status: "ok", items });
  } catch (err) {
    return sendServerError(res, "GET /api/cart", err);
  }
}

async function addCartItem(req, res) {
  try {
    const items = await cartService.addCartItem(req.user.id, req.body && req.body.variantId, req.body && req.body.quantity);
    return res.json({ status: "ok", items });
  } catch (err) {
    return sendServerError(res, "POST /api/cart/items", err);
  }
}

async function updateCartItem(req, res) {
  try {
    const result = await cartService.updateCartItem(req.user.id, req.params.variantId, req.body && req.body.quantity);
    return res.json({ status: "ok", ...result });
  } catch (err) {
    return sendServerError(res, "PUT /api/cart/items/:variantId", err);
  }
}

async function removeCartItem(req, res) {
  try {
    const items = await cartService.removeCartItem(req.user.id, req.params.variantId);
    return res.json({ status: "ok", items });
  } catch (err) {
    return sendServerError(res, "DELETE /api/cart/items/:variantId", err);
  }
}

async function clearCart(req, res) {
  try {
    const items = await cartService.clearCart(req.user.id);
    return res.json({ status: "ok", items });
  } catch (err) {
    return sendServerError(res, "DELETE /api/cart", err);
  }
}

async function mergeCart(req, res) {
  try {
    const result = await cartService.mergeGuestCart(req.user.id, req.body && req.body.items);
    return res.json({ status: "ok", ...result });
  } catch (err) {
    return sendServerError(res, "POST /api/cart/merge", err);
  }
}

module.exports = {
  getCart,
  addCartItem,
  updateCartItem,
  removeCartItem,
  clearCart,
  mergeCart
};
