/**
 * HK STORE - CART REPOSITORY
 */
const db = require("../db");
const { normalizeDateToIso } = require("../utils/mappers");

async function findUserCartRaw(userId) {
  const rows = await db.query(
    `SELECT ci.variant_id, ci.quantity, ci.added_at, pv.product_id
     FROM cart_items ci
     INNER JOIN product_variants pv ON ci.variant_id = pv.id
     WHERE ci.user_id = ?
     ORDER BY ci.added_at DESC, ci.id DESC`,
    [userId]
  );
  return rows.map((r) => ({
    productId: String(r.product_id),
    variantId: String(r.variant_id),
    quantity: Number(r.quantity) || 1,
    addedAt: normalizeDateToIso(r.added_at)
  }));
}

async function findVariantWithActiveProduct(variantId) {
  const rows = await db.query(
    `SELECT pv.*, p.is_active FROM product_variants pv
     INNER JOIN products p ON pv.product_id = p.id
     WHERE pv.id = ? LIMIT 1`,
    [variantId]
  );
  return rows && rows.length > 0 ? rows[0] : null;
}

async function findVariantStock(variantId) {
  const rows = await db.query("SELECT stock_quantity FROM product_variants WHERE id = ? LIMIT 1", [variantId]);
  return rows && rows.length > 0 ? rows[0] : null;
}

async function findCartItem(userId, variantId) {
  const rows = await db.query("SELECT id, quantity FROM cart_items WHERE user_id = ? AND variant_id = ? LIMIT 1", [
    userId,
    variantId
  ]);
  return rows && rows.length > 0 ? rows[0] : null;
}

async function upsertCartItem(userId, variantId, quantity) {
  return db.query(
    `INSERT INTO cart_items (user_id, variant_id, quantity)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE quantity = ?, updated_at = NOW()`,
    [userId, variantId, quantity, quantity]
  );
}

async function deleteCartItem(userId, variantId) {
  return db.query("DELETE FROM cart_items WHERE user_id = ? AND variant_id = ?", [userId, variantId]);
}

async function clearUserCart(userId) {
  return db.query("DELETE FROM cart_items WHERE user_id = ?", [userId]);
}

module.exports = {
  findUserCartRaw,
  findVariantWithActiveProduct,
  findVariantStock,
  findCartItem,
  upsertCartItem,
  deleteCartItem,
  clearUserCart
};
