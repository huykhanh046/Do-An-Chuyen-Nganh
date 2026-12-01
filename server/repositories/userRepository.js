/**
 * HK STORE - USER REPOSITORY (Data Access Layer)
 */
const db = require("../db");

async function findByEmail(email, conn = null) {
  const exec = conn ? conn : db;
  const result = await exec.query("SELECT * FROM users WHERE email = ? LIMIT 1", [email]);
  const rows = conn ? result[0] : result;
  return rows && rows.length > 0 ? rows[0] : null;
}

async function findById(id, conn = null) {
  const exec = conn ? conn : db;
  const result = await exec.query("SELECT * FROM users WHERE id = ? LIMIT 1", [id]);
  const rows = conn ? result[0] : result;
  return rows && rows.length > 0 ? rows[0] : null;
}

async function findActiveById(id) {
  const rows = await db.query("SELECT * FROM users WHERE id = ? AND status = 'active' LIMIT 1", [id]);
  return rows && rows.length > 0 ? rows[0] : null;
}

async function findAll() {
  return db.query(
    `SELECT id, full_name, email, phone, address, avatar_url, role, status,
            is_email_verified, email_verified_at, last_login_at, login_count, created_at, updated_at
     FROM users
     ORDER BY created_at DESC, id ASC`
  );
}

async function recordLogin(userId) {
  await db.query("UPDATE users SET last_login_at = NOW(), login_count = login_count + 1 WHERE id = ?", [userId]);
  return findById(userId);
}

async function createWithDefaultAddress({ fullName, email, passwordHash, phone, address, isEmailVerified }) {
  return db.withTransaction(async (conn) => {
    const verifiedFlag = isEmailVerified ? 1 : 0;
    const [insertRes] = await conn.query(
      `INSERT INTO users (full_name, email, password_hash, phone, address, role, status, is_email_verified, email_verified_at, last_login_at, login_count)
       VALUES (?, ?, ?, ?, ?, 'customer', 'active', ?, ${verifiedFlag ? "NOW()" : "NULL"}, NOW(), 1)`,
      [fullName, email, passwordHash, phone || null, address, verifiedFlag]
    );
    const userId = insertRes.insertId;

    if (address) {
      await conn.query(
        `INSERT INTO user_addresses (user_id, receiver_name, receiver_phone, street_address, ward, district, city, is_default)
         VALUES (?, ?, ?, ?, '', '', '', 1)`,
        [userId, fullName, phone || "Chưa cập nhật", address]
      );
    }

    const [rows] = await conn.query("SELECT * FROM users WHERE id = ? LIMIT 1", [userId]);
    return rows[0];
  });
}

async function updatePasswordByEmail(email, passwordHash) {
  return db.query("UPDATE users SET password_hash = ?, updated_at = NOW() WHERE email = ?", [passwordHash, email]);
}

async function updateProfileWithAddress(userId, { fullName, phone, address }) {
  return db.withTransaction(async (conn) => {
    await conn.query("UPDATE users SET full_name = ?, phone = ?, address = ?, updated_at = NOW() WHERE id = ?", [
      fullName,
      phone || null,
      address,
      userId
    ]);

    if (address) {
      const [addrRows] = await conn.query(
        "SELECT id FROM user_addresses WHERE user_id = ? AND is_default = 1 LIMIT 1",
        [userId]
      );
      if (addrRows.length > 0) {
        await conn.query(
          "UPDATE user_addresses SET receiver_name = ?, receiver_phone = ?, street_address = ? WHERE id = ?",
          [fullName, phone || "Chưa cập nhật", address, addrRows[0].id]
        );
      } else {
        await conn.query(
          "INSERT INTO user_addresses (user_id, receiver_name, receiver_phone, street_address, ward, district, city, is_default) VALUES (?, ?, ?, ?, '', '', '', 1)",
          [userId, fullName, phone || "Chưa cập nhật", address]
        );
      }
    }

    const [rows] = await conn.query("SELECT * FROM users WHERE id = ? LIMIT 1", [userId]);
    return rows[0];
  });
}

async function deleteById(userId) {
  return db.query("DELETE FROM users WHERE id = ?", [userId]);
}

async function countAll() {
  const rows = await db.query("SELECT COUNT(*) AS cnt FROM users");
  return Number((rows[0] && rows[0].cnt) || 0);
}

module.exports = {
  findByEmail,
  findById,
  findActiveById,
  findAll,
  recordLogin,
  createWithDefaultAddress,
  updatePasswordByEmail,
  updateProfileWithAddress,
  deleteById,
  countAll
};
