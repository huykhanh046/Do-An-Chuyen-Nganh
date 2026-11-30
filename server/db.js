/**
 * HK STORE - MYSQL DATABASE CONNECTION & POOL MANAGER
 * Hệ quản trị: MySQL 8.0+ / MariaDB 10.11+
 * Thư viện: mysql2/promise
 */
const mysql = require("mysql2/promise");
const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const useSSL = String(process.env.DB_SSL || "").toLowerCase() === "true";

const dbConfig = {
  host: process.env.DB_HOST || "localhost",
  port: parseInt(process.env.DB_PORT, 10) || 3306,
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "hk_store",
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: "utf8mb4",
  dateStrings: true,
  multipleStatements: true,
  ...(useSSL ? { ssl: { minVersion: "TLSv1.2", rejectUnauthorized: true } } : {})
};

let pool = null;

function getPool() {
  if (!pool) {
    pool = mysql.createPool(dbConfig);
  }
  return pool;
}

/**
 * Thực thi các thao tác trong một MySQL Transaction an toàn (tự động commit/rollback)
 */
async function withTransaction(callback) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await callback(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch (rbErr) {
      console.error("[MySQL] Rollback error:", rbErr.message);
    }
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Kiểm tra kết nối tới MySQL và kiểm tra trạng thái database
 */
async function testConnection() {
  try {
    const currentPool = getPool();
    const [rows] = await currentPool.query("SELECT 1 + 1 AS result, NOW() AS server_time, VERSION() AS version");
    const [dbRows] = await currentPool.query("SELECT DATABASE() AS current_db");

    // Thống kê nhanh số lượng bản ghi các bảng chính
    let counts = {};
    try {
      const [u] = await currentPool.query("SELECT COUNT(*) AS total FROM users");
      const [c] = await currentPool.query("SELECT COUNT(*) AS total FROM categories");
      const [p] = await currentPool.query("SELECT COUNT(*) AS total FROM products");
      const [v] = await currentPool.query("SELECT COUNT(*) AS total FROM product_variants");
      const [ci] = await currentPool.query("SELECT COUNT(*) AS total FROM cart_items");
      const [o] = await currentPool.query("SELECT COUNT(*) AS total FROM orders");
      counts = {
        users: u[0].total,
        categories: c[0].total,
        products: p[0].total,
        product_variants: v[0].total,
        cart_items: ci[0].total,
        orders: o[0].total
      };
    } catch (tblErr) {
      counts = { note: "Cần import file database_setup.sql để khởi tạo bảng" };
    }

    return {
      connected: true,
      database: dbRows[0].current_db,
      version: rows[0].version,
      serverTime: rows[0].server_time,
      host: dbConfig.host,
      port: dbConfig.port,
      user: dbConfig.user,
      counts
    };
  } catch (error) {
    let friendlyError = error.message || error.sqlMessage || "";
    if (error.code === "ECONNREFUSED") {
      friendlyError = `Không thể kết nối đến MySQL tại ${dbConfig.host}:${dbConfig.port} (Dịch vụ MySQL chưa được khởi động trên máy).`;
    } else if (error.code === "ER_ACCESS_DENIED_ERROR") {
      friendlyError = `Sai thông tin đăng nhập MySQL (User: ${dbConfig.user}). Vui lòng kiểm tra lại DB_USER và DB_PASSWORD trong file .env.`;
    } else if (error.code === "ER_BAD_DB_ERROR") {
      friendlyError = `Cơ sở dữ liệu '${dbConfig.database}' chưa tồn tại. Vui lòng nạp file database_setup.sql để khởi tạo.`;
    }

    return {
      connected: false,
      error: friendlyError,
      code: error.code,
      host: dbConfig.host,
      port: dbConfig.port,
      user: dbConfig.user,
      database: dbConfig.database
    };
  }
}

/**
 * Thực thi câu truy vấn SQL an toàn
 */
async function query(sql, params = []) {
  const currentPool = getPool();
  const [results] = await currentPool.query(sql, params);
  return results;
}

/**
 * Lấy số lượng chi tiết tất cả 12 bảng trong MySQL
 */
async function getTableStats() {
  const currentPool = getPool();
  const tables = [
    "users",
    "user_addresses",
    "categories",
    "products",
    "product_variants",
    "cart_items",
    "orders",
    "order_items",
    "product_reviews",
    "wishlists",
    "cms_banners",
    "cms_posts"
  ];

  const stats = {};
  for (const t of tables) {
    try {
      const [r] = await currentPool.query(`SELECT COUNT(*) AS cnt FROM \`${t}\``);
      stats[t] = r[0].cnt;
    } catch (e) {
      stats[t] = null;
    }
  }
  return stats;
}

/**
 * Tự động khởi tạo 2 bảng CMS (cms_banners, cms_posts) & dữ liệu mẫu mặc định nếu chưa có
 * Giúp triển khai liền mạch trên TiDB Cloud / Render / XAMPP mà không cần chạy tay SQL.
 */
async function ensureCmsTables() {
  const currentPool = getPool();
  await currentPool.query(`
    CREATE TABLE IF NOT EXISTS \`cms_banners\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`position\` ENUM('hero_banner', 'lookbook', 'promo_bar') NOT NULL DEFAULT 'hero_banner',
      \`title\` VARCHAR(200) NOT NULL,
      \`subtitle\` VARCHAR(500) DEFAULT '',
      \`image_url\` TEXT NOT NULL,
      \`link_url\` VARCHAR(255) NOT NULL DEFAULT 'products.html',
      \`cta_text\` VARCHAR(80) DEFAULT '',
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`sort_order\` INT NOT NULL DEFAULT 0,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      INDEX \`idx_cms_banners_position_active\` (\`position\`, \`is_active\`, \`sort_order\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  await currentPool.query(`
    CREATE TABLE IF NOT EXISTS \`cms_posts\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`slug\` VARCHAR(180) NOT NULL,
      \`title\` VARCHAR(220) NOT NULL,
      \`category\` VARCHAR(80) NOT NULL DEFAULT 'Phối đồ Streetwear',
      \`cover_image\` TEXT NOT NULL,
      \`excerpt\` TEXT NOT NULL,
      \`content\` LONGTEXT NOT NULL,
      \`related_product_ids\` TEXT DEFAULT NULL,
      \`status\` ENUM('draft', 'published') NOT NULL DEFAULT 'published',
      \`author_name\` VARCHAR(120) NOT NULL DEFAULT 'HK Store Editorial',
      \`published_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_cms_posts_slug\` (\`slug\`),
      INDEX \`idx_cms_posts_status_pub\` (\`status\`, \`published_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  const [bCount] = await currentPool.query("SELECT COUNT(*) AS cnt FROM cms_banners");
  if (!bCount[0] || Number(bCount[0].cnt) === 0) {
    await currentPool.query(
      `INSERT INTO cms_banners (position, title, subtitle, image_url, link_url, cta_text, is_active, sort_order) VALUES
       ('hero_banner', 'HK STORE EDITORIAL COLLECTION', 'Bộ sưu tập Streetwear tối giản mới nhất 2026', 'https://6ae2d7c9faf5cc20900f415a.imgix.net/sandbox/Group-photo-editorial.jpg?w=3840&q=100', 'products.html', 'Khám phá ngay', 1, 1),
       ('lookbook', 'CITY WANDERER LOOKBOOK', 'Gợi ý bản phối nhiều lớp (Layering) đề cao sự phóng khoáng trong từng chuyển động: kết hợp áo khoác form Boxy, áo thun Cotton Heavyweight và quần ống rộng giúp tôn tỉ lệ cơ thể và thoải mái suốt ngày dài.', 'https://6ae2d7c9faf5cc20900f415a.imgix.net/sandbox/ig-@mikeysvendetta.jpg?w=3840&q=100', 'products.html', 'Khám phá trọn bộ sưu tập', 1, 1)`
    );
  }

  const [pCount] = await currentPool.query("SELECT COUNT(*) AS cnt FROM cms_posts");
  if (!pCount[0] || Number(pCount[0].cnt) === 0) {
    await currentPool.query(
      `INSERT INTO cms_posts (slug, title, category, cover_image, excerpt, content, related_product_ids, status, author_name, published_at) VALUES
       ('bi-quyet-layering-streetwear-toi-gian', 'Bí quyết phối đồ Layering Streetwear tối giản chuẩn tỉ lệ Boxy', 'Phối đồ Streetwear', 'https://6ae2d7c9faf5cc20900f415a.imgix.net/sandbox/ig-@mikeysvendetta.jpg?w=1600&q=85', 'Cách kết hợp áo thun Heavyweight, hoodie zip và quần ống rộng giúp tổng thể gọn gàng, tôn dáng mà vẫn thoải mái cả ngày.', 'Phong cách Streetwear tối giản không nằm ở việc mặc thật nhiều họa tiết, mà nằm ở phom dáng (silhouette) và chất liệu vải.\n\n1. Bắt đầu bằng lớp nền Cotton Heavyweight 260gsm: Một chiếc áo thun form Boxy có độ dày vừa đủ sẽ giữ phom vai đứng và tạo độ rủ tự nhiên khi mặc kèm áo khoác.\n\n2. Cân bằng tỉ lệ trên - dưới: Nếu bạn chọn áo khoác Bomber hoặc Hoodie Zip dáng lửng ngang hông, hãy phối cùng quần Jean Baggy hoặc Cargo ống suông để kéo dài đôi chân.\n\n3. Giữ bảng màu tối đa 3 tông trung tính: Đen Obsidian, Xám Wash và Trắng Alabaster luôn là bộ ba an toàn nhưng cực kỳ hiện đại.', '["1","3","5"]', 'published', 'HK Store Editorial', '2026-11-12 09:00:00'),
       ('chon-size-ao-thun-boxy-oversize', 'Hướng dẫn chọn size áo thun Boxy & Oversize không bị nuốt dáng', 'Cẩm nang chọn Size', 'https://6ae2d7c9faf5cc20900f415a.imgix.net/O1CN01trBCBM1pvKb5lAlyB_!!2211437675422.webp', 'Phân biệt rõ form Boxy và Oversize truyền thống để chọn đúng size ngay từ lần đặt hàng đầu tiên.', 'Rất nhiều bạn mới chơi Streetwear thường nhầm lẫn giữa áo Boxy và áo Oversize thông thường.\n\n- Form Boxy có bề ngang rộng thoải mái nhưng chiều dài thân áo được cắt gọn vừa chạm hông, cực kỳ hợp với người có chiều cao từ 1m60 đến 1m78.\n\n- Form Oversize có cả bề ngang lẫn chiều dài đều rộng, phù hợp mặc giấu quần hoặc phối layering phủ ngoài.\n\nMẹo nhỏ từ HK Store: Hãy đo chiều ngang ngực của chiếc áo bạn mặc ưng ý nhất tại nhà, sau đó đối chiếu trực tiếp với bảng thông số trên trang chi tiết sản phẩm.', '["1","2"]', 'published', 'HK Store Stylist', '2026-11-18 14:30:00'),
       ('cach-bao-quan-ao-ni-bong-va-denim-wash', '5 nguyên tắc bảo quản áo nỉ bông Hoodie & quần Denim Wash bền màu', 'Bảo quản trang phục', 'https://6ae2d7c9faf5cc20900f415a.imgix.net/O1CN01ESr5I61pvKacPdlUo_!!2211437675422.webp', 'Giữ độ đứng phom, tránh xù lông và bay màu wash chỉ với vài thói quen giặt giũ đơn giản tại nhà.', 'Các sản phẩm vải Heavyweight Cotton, nỉ bông và Denim Acid Wash sẽ bền đẹp nhiều năm nếu bạn áp dụng đúng 5 nguyên tắc sau:\n\n1. Lộn trái sản phẩm trước khi cho vào máy giặt để bảo vệ bề mặt vải và hình in.\n2. Sử dụng nước lạnh dưới 30°C và chế độ giặt nhẹ, tránh nước nóng làm co rút sợi cotton.\n3. Không dùng thuốc tẩy mạnh lên vải đen hoặc vải Acid Wash.\n4. Phơi ngang trên móc vai bản rộng trong bóng râm để áo không bị giãn cổ.\n5. Hạn chế sấy nhiệt cao để giữ bo tay và bo gấu luôn đàn hồi tốt.', '["4","5"]', 'published', 'HK Store Care', '2026-11-25 10:15:00')`
    );
  }
}

/**
 * Khởi tạo hoặc nạp lại seed script từ database_setup.sql
 */
async function runSetupScript() {
  const sqlPath = path.join(__dirname, "..", "database_setup.sql");
  if (!fs.existsSync(sqlPath)) {
    throw new Error("Không tìm thấy file database_setup.sql tại thư mục dự án!");
  }
  const sqlContent = fs.readFileSync(sqlPath, "utf8");

  // Kết nối không chọn DB trước để tạo DB nếu chưa có
  const adminConnection = await mysql.createConnection({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    multipleStatements: true,
    charset: "utf8mb4",
    ...(useSSL ? { ssl: { minVersion: "TLSv1.2", rejectUnauthorized: true } } : {})
  });

  try {
    await adminConnection.query(sqlContent);
    return {
      success: true,
      message: "Đã nạp toàn bộ cấu trúc 10 bảng và dữ liệu chuẩn hóa từ database_setup.sql thành công!"
    };
  } finally {
    await adminConnection.end();
  }
}

module.exports = {
  dbConfig,
  getPool,
  withTransaction,
  query,
  testConnection,
  getTableStats,
  ensureCmsTables,
  runSetupScript
};
