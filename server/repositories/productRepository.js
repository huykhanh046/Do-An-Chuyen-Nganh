/**
 * HK STORE - PRODUCT, CATEGORY, REVIEW & WISHLIST REPOSITORY
 */
const db = require("../db");
const { mapProductRow, mapCategoryRow, mapReviewRow } = require("../utils/mappers");

async function findAllCategories() {
  const rows = await db.query("SELECT id, name, slug, description, image_url FROM categories ORDER BY id ASC");
  return rows.map(mapCategoryRow);
}

async function findCategoryBySlug(slug) {
  const rows = await db.query("SELECT id, name, slug, description, image_url FROM categories WHERE slug = ? LIMIT 1", [slug]);
  return rows.length > 0 ? mapCategoryRow(rows[0]) : null;
}

async function updateCategoryImage(slug, imageUrl) {
  await db.query("UPDATE categories SET image_url = ? WHERE slug = ?", [imageUrl, slug]);
  return findCategoryBySlug(slug);
}

async function resolveCategoryId(conn, categorySlug, categoryName) {
  const slug = String(categorySlug || "ao-thun").trim().toLowerCase();
  const [rows] = await conn.query("SELECT id FROM categories WHERE slug = ? LIMIT 1", [slug]);
  if (rows && rows.length > 0) return rows[0].id;
  const [inserted] = await conn.query("INSERT INTO categories (name, slug) VALUES (?, ?)", [categoryName || slug, slug]);
  return inserted.insertId;
}

async function findAllProductsWithVariants() {
  const products = await db.query(
    `SELECT p.*, c.name AS category_name, c.slug AS category_slug
     FROM products p
     LEFT JOIN categories c ON p.category_id = c.id
     ORDER BY p.created_at DESC, p.id DESC`
  );
  const variants = await db.query("SELECT * FROM product_variants ORDER BY id ASC");
  const byProd = {};
  variants.forEach((v) => {
    if (!byProd[v.product_id]) byProd[v.product_id] = [];
    byProd[v.product_id].push(v);
  });
  return products.map((p) => mapProductRow(p, byProd[p.id] || []));
}

async function findProductByIdentifier(identifier) {
  const isId = /^\d+$/.test(String(identifier));
  const sql = isId
    ? "SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ?"
    : "SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.slug = ?";

  const rows = await db.query(sql, [identifier]);
  if (!rows || rows.length === 0) return null;
  const variants = await db.query("SELECT * FROM product_variants WHERE product_id = ? ORDER BY id ASC", [rows[0].id]);
  return mapProductRow(rows[0], variants);
}

async function findProductRowById(productId) {
  const rows = await db.query("SELECT id FROM products WHERE id = ? LIMIT 1", [productId]);
  return rows && rows.length > 0 ? rows[0] : null;
}

async function deleteProductById(productId) {
  return db.query("DELETE FROM products WHERE id = ?", [productId]);
}

async function findAllReviewsGrouped() {
  const rows = await db.query("SELECT * FROM product_reviews ORDER BY created_at DESC, id DESC");
  const map = {};
  rows.forEach((r) => {
    const pid = String(r.product_id);
    if (!map[pid]) map[pid] = [];
    map[pid].push(mapReviewRow(r));
  });
  return map;
}

async function findReviewsByProductId(productId) {
  const rows = await db.query(
    "SELECT * FROM product_reviews WHERE product_id = ? ORDER BY created_at DESC, id DESC",
    [productId]
  );
  return rows.map(mapReviewRow);
}

async function findWishlistProductIds(userId) {
  const rows = await db.query(
    "SELECT product_id FROM wishlists WHERE user_id = ? ORDER BY created_at DESC, id DESC",
    [userId]
  );
  return rows.map((r) => String(r.product_id));
}

async function toggleWishlist(userId, productId) {
  const existing = await db.query("SELECT id FROM wishlists WHERE user_id = ? AND product_id = ? LIMIT 1", [
    userId,
    productId
  ]);
  let added = false;
  if (existing && existing.length > 0) {
    await db.query("DELETE FROM wishlists WHERE id = ?", [existing[0].id]);
  } else {
    await db.query("INSERT INTO wishlists (user_id, product_id) VALUES (?, ?)", [userId, productId]);
    added = true;
  }
  const wishlist = await findWishlistProductIds(userId);
  return { added, wishlist };
}

module.exports = {
  findAllCategories,
  findCategoryBySlug,
  updateCategoryImage,
  resolveCategoryId,
  findAllProductsWithVariants,
  findProductByIdentifier,
  findProductRowById,
  deleteProductById,
  findAllReviewsGrouped,
  findReviewsByProductId,
  findWishlistProductIds,
  toggleWishlist
};
