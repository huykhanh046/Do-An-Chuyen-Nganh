/**
 * HK STORE - ORDER REPOSITORY
 */
const db = require("../db");
const { mapOrderRow } = require("../utils/mappers");

async function findOrdersForUser(user) {
  const isAdmin = user && user.role === "admin";
  const sql = isAdmin
    ? `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
       FROM orders o
       LEFT JOIN users u ON o.user_id = u.id
       ORDER BY o.created_at DESC, o.id DESC`
    : `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
       FROM orders o
       LEFT JOIN users u ON o.user_id = u.id
       WHERE o.user_id = ?
       ORDER BY o.created_at DESC, o.id DESC`;

  const orders = isAdmin ? await db.query(sql) : await db.query(sql, [user.id]);
  if (!orders || orders.length === 0) return [];

  const orderIds = orders.map((o) => o.id);
  const placeholders = orderIds.map(() => "?").join(",");
  const items = await db.query(
    `SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`,
    orderIds
  );
  const itemsByOrder = {};
  items.forEach((it) => {
    if (!itemsByOrder[it.order_id]) itemsByOrder[it.order_id] = [];
    itemsByOrder[it.order_id].push(it);
  });
  return orders.map((o) => mapOrderRow(o, itemsByOrder[o.id] || []));
}

async function findOrderByIdentifier(identifier) {
  const isNumeric = /^\d+$/.test(String(identifier));
  const sql = isNumeric
    ? `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
       FROM orders o LEFT JOIN users u ON o.user_id = u.id
       WHERE o.id = ? OR o.order_code = ? LIMIT 1`
    : `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
       FROM orders o LEFT JOIN users u ON o.user_id = u.id
       WHERE o.order_code = ? LIMIT 1`;

  const params = isNumeric ? [Number(identifier), String(identifier)] : [String(identifier)];
  const rows = await db.query(sql, params);
  if (!rows || rows.length === 0) return null;
  const orderRow = rows[0];
  const items = await db.query("SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC", [orderRow.id]);
  return { row: orderRow, items, dto: mapOrderRow(orderRow, items) };
}

async function updateOrderFields(orderId, setClauses, params) {
  await db.query(`UPDATE orders SET ${setClauses.join(", ")}, updated_at = NOW() WHERE id = ?`, [...params, orderId]);
  return findOrderByIdentifier(orderId);
}

module.exports = {
  findOrdersForUser,
  findOrderByIdentifier,
  updateOrderFields
};
