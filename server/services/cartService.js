/**
 * HK STORE - CART SERVICE
 */
const db = require("../db");
const { AppError } = require("../utils/errors");
const cartRepo = require("../repositories/cartRepository");

async function getCart(userId) {
  return cartRepo.findUserCartRaw(userId);
}

async function addCartItem(userId, rawVariantId, rawQuantity) {
  const variantId = Number(rawVariantId);
  const qty = parseInt(rawQuantity, 10) || 1;
  if (!Number.isInteger(variantId) || variantId <= 0 || qty <= 0) {
    throw new AppError(400, "Dữ liệu biến thể hoặc số lượng không hợp lệ.");
  }

  const variant = await cartRepo.findVariantWithActiveProduct(variantId);
  if (!variant || !variant.is_active) {
    throw new AppError(404, "Sản phẩm hoặc biến thể không tồn tại.");
  }

  const stock = Number(variant.stock_quantity) || 0;
  if (stock <= 0) {
    throw new AppError(400, "Biến thể này hiện đã hết hàng.");
  }

  const existing = await cartRepo.findCartItem(userId, variantId);
  const currentQty = existing ? Number(existing.quantity) : 0;
  const nextQty = currentQty + qty;
  if (nextQty > stock) {
    throw new AppError(400, `Số lượng tối đa có thể thêm là ${stock} (Hiện đã có ${currentQty} trong giỏ).`);
  }

  await cartRepo.upsertCartItem(userId, variantId, nextQty);
  return cartRepo.findUserCartRaw(userId);
}

async function updateCartItem(userId, rawVariantId, rawQuantity) {
  const variantId = Number(rawVariantId);
  const qty = parseInt(rawQuantity, 10);
  if (!Number.isInteger(variantId) || variantId <= 0 || isNaN(qty)) {
    throw new AppError(400, "Dữ liệu cập nhật giỏ hàng không hợp lệ.");
  }

  if (qty <= 0) {
    await cartRepo.deleteCartItem(userId, variantId);
    const items = await cartRepo.findUserCartRaw(userId);
    return { adjusted: false, items, message: "Đã cập nhật số lượng." };
  }

  const variant = await cartRepo.findVariantStock(variantId);
  if (!variant) throw new AppError(404, "Biến thể không tồn tại.");

  const stock = Number(variant.stock_quantity) || 0;
  const adjusted = qty > stock;
  const finalQty = Math.min(qty, stock);

  if (finalQty <= 0) {
    await cartRepo.deleteCartItem(userId, variantId);
  } else {
    await cartRepo.upsertCartItem(userId, variantId, finalQty);
  }

  const items = await cartRepo.findUserCartRaw(userId);
  return {
    adjusted,
    items,
    message: adjusted ? `Số lượng đã điều chỉnh về mức tồn kho tối đa (${stock}).` : "Đã cập nhật số lượng."
  };
}

async function removeCartItem(userId, rawVariantId) {
  const variantId = Number(rawVariantId);
  if (!Number.isInteger(variantId) || variantId <= 0) {
    throw new AppError(400, "Mã biến thể không hợp lệ.");
  }
  await cartRepo.deleteCartItem(userId, variantId);
  return cartRepo.findUserCartRaw(userId);
}

async function clearCart(userId) {
  await cartRepo.clearUserCart(userId);
  return [];
}

async function mergeGuestCart(userId, guestItems = []) {
  if (!Array.isArray(guestItems) || guestItems.length === 0) {
    const items = await cartRepo.findUserCartRaw(userId);
    return { items, adjustedCount: 0 };
  }

  let adjustedCount = 0;
  await db.withTransaction(async (conn) => {
    for (const g of guestItems) {
      const vid = Number(g.variantId);
      const qty = parseInt(g.quantity, 10) || 0;
      if (!Number.isInteger(vid) || vid <= 0 || qty <= 0) continue;

      const [vRows] = await conn.query(
        `SELECT pv.stock_quantity, p.is_active FROM product_variants pv
         INNER JOIN products p ON pv.product_id = p.id
         WHERE pv.id = ? LIMIT 1`,
        [vid]
      );
      if (!vRows || vRows.length === 0 || !vRows[0].is_active) continue;

      const stock = Number(vRows[0].stock_quantity) || 0;
      if (stock <= 0) continue;

      const [cRows] = await conn.query(
        "SELECT quantity FROM cart_items WHERE user_id = ? AND variant_id = ? LIMIT 1",
        [userId, vid]
      );
      const currentQty = cRows.length > 0 ? Number(cRows[0].quantity) : 0;
      let nextQty = currentQty + qty;
      if (nextQty > stock) {
        nextQty = stock;
        adjustedCount++;
      }

      await conn.query(
        `INSERT INTO cart_items (user_id, variant_id, quantity)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE quantity = ?, updated_at = NOW()`,
        [userId, vid, nextQty, nextQty]
      );
    }
  });

  const items = await cartRepo.findUserCartRaw(userId);
  return { items, adjustedCount };
}

module.exports = {
  getCart,
  addCartItem,
  updateCartItem,
  removeCartItem,
  clearCart,
  mergeGuestCart
};
