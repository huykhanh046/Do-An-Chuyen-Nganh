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
 * Lấy số lượng chi tiết tất cả 11 bảng trong MySQL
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
    "payment_transactions",
    "vouchers",
    "flash_sales",
    "home_showcases"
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
 * Tự động khởi tạo bảng CMS (cms_banners) & dữ liệu mẫu mặc định nếu chưa có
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
      \`image_url\` MEDIUMTEXT NOT NULL,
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

  // Helper nâng cấp cột sang MEDIUMTEXT an toàn 100% trên cả MySQL 8, MariaDB và TiDB Cloud Serverless
  // (TiDB không cho MODIFY trực tiếp từ VARCHAR -> MEDIUMTEXT nên cần bước chuyển qua cột tạm)
  const ensureMediumTextColumn = async (tableName, colName, notNull = false) => {
    try {
      const [cols] = await currentPool.query(`SHOW COLUMNS FROM \`${tableName}\` LIKE ?`, [colName]);
      if (!cols || cols.length === 0) return;
      const colType = String(cols[0].Type || "").toLowerCase();
      if (colType.includes("mediumtext") || colType.includes("longtext")) return;

      const nullClause = notNull ? "NOT NULL" : "DEFAULT NULL";
      try {
        await currentPool.query(`ALTER TABLE \`${tableName}\` MODIFY COLUMN \`${colName}\` MEDIUMTEXT ${nullClause}`);
        return;
      } catch (modErr) {
        // Fallback chuẩn TiDB Cloud cho VARCHAR -> MEDIUMTEXT
        const tmpCol = `${colName}_mt_tmp`;
        try {
          await currentPool.query(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${tmpCol}\` MEDIUMTEXT DEFAULT NULL`);
        } catch (e) {}
        await currentPool.query(`UPDATE \`${tableName}\` SET \`${tmpCol}\` = \`${colName}\``);
        await currentPool.query(`ALTER TABLE \`${tableName}\` DROP COLUMN \`${colName}\``);
        await currentPool.query(
          `ALTER TABLE \`${tableName}\` CHANGE COLUMN \`${tmpCol}\` \`${colName}\` MEDIUMTEXT ${nullClause}`
        );
        console.log(`[MySQL] Upgraded ${tableName}.${colName} -> MEDIUMTEXT (TiDB-safe swap)`);
      }
    } catch (err) {
      console.warn(`[MySQL] ensureMediumTextColumn(${tableName}.${colName}) warning:`, err.message);
    }
  };

  // Đảm bảo bảng categories luôn có cột image_url (MEDIUMTEXT)
  try {
    const [catCols] = await currentPool.query("SHOW COLUMNS FROM `categories` LIKE 'image_url'");
    if (!catCols || catCols.length === 0) {
      await currentPool.query("ALTER TABLE `categories` ADD COLUMN `image_url` MEDIUMTEXT DEFAULT NULL");
    }
  } catch (catErr) {
    console.warn("[MySQL] categories.image_url check warning:", catErr.message);
  }

  await ensureMediumTextColumn("cms_banners", "image_url", true);
  await ensureMediumTextColumn("products", "thumbnail_url", false);
  await ensureMediumTextColumn("products", "images_json", false);
  await ensureMediumTextColumn("product_variants", "image_url", false);
  await ensureMediumTextColumn("order_items", "image_snapshot", false);

  // Đảm bảo bảng orders có các cột idempotency_key, voucher_code, discount_amount
  const ensureColumn = async (tableName, colName, colDef) => {
    try {
      const [cols] = await currentPool.query(`SHOW COLUMNS FROM \`${tableName}\` LIKE ?`, [colName]);
      if (!cols || cols.length === 0) {
        await currentPool.query(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${colName}\` ${colDef}`);
      }
    } catch (err) {
      console.warn(`[MySQL] ensureColumn(${tableName}.${colName}) warning:`, err.message);
    }
  };

  await ensureColumn("orders", "idempotency_key", "VARCHAR(128) DEFAULT NULL");
  await ensureColumn("orders", "voucher_code", "VARCHAR(50) DEFAULT NULL");
  await ensureColumn("orders", "discount_amount", "DECIMAL(12,2) NOT NULL DEFAULT 0.00");

  try {
    const [idxRows] = await currentPool.query("SHOW INDEX FROM `orders` WHERE Key_name = 'uq_orders_idempotency_key'");
    if (!idxRows || idxRows.length === 0) {
      await currentPool.query("ALTER TABLE `orders` ADD UNIQUE KEY `uq_orders_idempotency_key` (`idempotency_key`)");
    }
  } catch (idxErr) {
    console.warn("[MySQL] orders.uq_orders_idempotency_key warning:", idxErr.message);
  }

  // Bảng giao dịch cổng thanh toán thực tế / Sandbox (VNPay & MoMo)
  await currentPool.query(`
    CREATE TABLE IF NOT EXISTS \`payment_transactions\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`order_id\` BIGINT UNSIGNED NOT NULL,
      \`order_code\` VARCHAR(50) NOT NULL,
      \`provider\` ENUM('vnpay', 'momo') NOT NULL,
      \`txn_ref\` VARCHAR(100) NOT NULL,
      \`gateway_trans_id\` VARCHAR(120) DEFAULT NULL,
      \`amount\` DECIMAL(12,2) NOT NULL,
      \`currency\` VARCHAR(10) NOT NULL DEFAULT 'VND',
      \`status\` ENUM('initiated', 'paid', 'failed', 'refund_pending', 'refunded') NOT NULL DEFAULT 'initiated',
      \`mode\` ENUM('sandbox', 'live') NOT NULL DEFAULT 'sandbox',
      \`signature\` VARCHAR(255) DEFAULT NULL,
      \`pay_url\` TEXT DEFAULT NULL,
      \`ipn_payload_json\` TEXT DEFAULT NULL,
      \`refund_ref\` VARCHAR(100) DEFAULT NULL,
      \`refund_reason\` VARCHAR(255) DEFAULT NULL,
      \`refunded_at\` TIMESTAMP NULL DEFAULT NULL,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_payment_txn_ref\` (\`txn_ref\`),
      UNIQUE KEY \`uq_payment_gateway_trans\` (\`provider\`, \`gateway_trans_id\`),
      KEY \`idx_payment_order_id\` (\`order_id\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Bảng Voucher giảm giá có điều kiện
  await currentPool.query(`
    CREATE TABLE IF NOT EXISTS \`vouchers\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`code\` VARCHAR(50) NOT NULL,
      \`title\` VARCHAR(150) NOT NULL,
      \`discount_type\` ENUM('percent', 'fixed', 'freeship') NOT NULL DEFAULT 'percent',
      \`discount_value\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      \`max_discount\` DECIMAL(12,2) DEFAULT NULL,
      \`min_order_amount\` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      \`usage_limit\` INT UNSIGNED NOT NULL DEFAULT 100,
      \`used_count\` INT UNSIGNED NOT NULL DEFAULT 0,
      \`starts_at\` TIMESTAMP NULL DEFAULT NULL,
      \`ends_at\` TIMESTAMP NULL DEFAULT NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_vouchers_code\` (\`code\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Bảng Flash Sale theo khung giờ & giới hạn số lượng
  await currentPool.query(`
    CREATE TABLE IF NOT EXISTS \`flash_sales\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`product_id\` BIGINT UNSIGNED NOT NULL,
      \`title\` VARCHAR(150) NOT NULL DEFAULT 'FLASH SALE KHUNG GIỜ VÀNG',
      \`sale_price\` DECIMAL(12,2) NOT NULL,
      \`flash_stock_limit\` INT UNSIGNED NOT NULL DEFAULT 10,
      \`flash_sold_count\` INT UNSIGNED NOT NULL DEFAULT 0,
      \`starts_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`ends_at\` TIMESTAMP NOT NULL,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      KEY \`idx_flash_sales_product_active\` (\`product_id\`, \`is_active\`, \`starts_at\`, \`ends_at\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Bảng Trưng bày Trang chủ: quản lý danh sách sản phẩm cho 'Sản phẩm mới về' & 'Sản phẩm bán chạy nhất'
  await currentPool.query(`
    CREATE TABLE IF NOT EXISTS \`home_showcases\` (
      \`id\` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      \`section\` ENUM('new_arrivals', 'best_sellers') NOT NULL,
      \`product_id\` BIGINT UNSIGNED NOT NULL,
      \`sort_order\` INT NOT NULL DEFAULT 0,
      \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_home_showcase_section_product\` (\`section\`, \`product_id\`),
      KEY \`idx_home_showcase_section_active\` (\`section\`, \`is_active\`, \`sort_order\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // Tự động nạp sản phẩm mẫu cho mục 'Sản phẩm mới về' và 'Sản phẩm bán chạy nhất' nếu bảng trống
  try {
    const [hsCount] = await currentPool.query("SELECT COUNT(*) AS cnt FROM home_showcases");
    if (!hsCount[0] || Number(hsCount[0].cnt) === 0) {
      const [newestProds] = await currentPool.query(
        "SELECT id FROM products WHERE is_active = 1 ORDER BY created_at DESC, id DESC LIMIT 4"
      );
      for (let i = 0; i < newestProds.length; i++) {
        await currentPool.query(
          "INSERT IGNORE INTO home_showcases (section, product_id, sort_order, is_active) VALUES ('new_arrivals', ?, ?, 1)",
          [newestProds[i].id, i + 1]
        );
      }

      const [bestProds] = await currentPool.query(
        "SELECT id FROM products WHERE is_active = 1 ORDER BY (badge = 'Bán chạy') DESC, rating DESC, id ASC LIMIT 4"
      );
      for (let i = 0; i < bestProds.length; i++) {
        await currentPool.query(
          "INSERT IGNORE INTO home_showcases (section, product_id, sort_order, is_active) VALUES ('best_sellers', ?, ?, 1)",
          [bestProds[i].id, i + 1]
        );
      }
    }
  } catch (hsErr) {
    console.warn("[MySQL] seed home_showcases warning:", hsErr.message);
  }

  // Nạp dữ liệu Voucher mẫu nếu bảng trống
  try {
    const [vCount] = await currentPool.query("SELECT COUNT(*) AS cnt FROM vouchers");
    if (!vCount[0] || Number(vCount[0].cnt) === 0) {
      await currentPool.query(
        `INSERT INTO vouchers (code, title, discount_type, discount_value, max_discount, min_order_amount, usage_limit, used_count, starts_at, ends_at, is_active) VALUES
         ('HK10', 'Giảm 10% (tối đa 100K) đơn từ 300K', 'percent', 10, 100000, 300000, 500, 0, DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_ADD(NOW(), INTERVAL 180 DAY), 1),
         ('STREET50K', 'Giảm trực tiếp 50K đơn từ 450K', 'fixed', 50000, 50000, 450000, 200, 0, DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_ADD(NOW(), INTERVAL 180 DAY), 1),
         ('FREESHIP', 'Miễn phí vận chuyển đơn từ 150K', 'freeship', 30000, 30000, 150000, 1000, 0, DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_ADD(NOW(), INTERVAL 180 DAY), 1)`
      );
    }
  } catch (vErr) {
    console.warn("[MySQL] seed vouchers warning:", vErr.message);
  }

  // Nạp Flash Sale mẫu khung giờ đang diễn ra nếu bảng trống
  try {
    const [fCount] = await currentPool.query("SELECT COUNT(*) AS cnt FROM flash_sales");
    if (!fCount[0] || Number(fCount[0].cnt) === 0) {
      await currentPool.query(
        `INSERT INTO flash_sales (product_id, title, sale_price, flash_stock_limit, flash_sold_count, starts_at, ends_at, is_active) VALUES
         (1, 'FLASH SALE KHUNG GIỜ VÀNG', 289000, 20, 4, DATE_SUB(NOW(), INTERVAL 1 HOUR), DATE_ADD(NOW(), INTERVAL 7 DAY), 1),
         (4, 'FLASH SALE KHUNG GIỜ VÀNG', 469000, 15, 3, DATE_SUB(NOW(), INTERVAL 1 HOUR), DATE_ADD(NOW(), INTERVAL 7 DAY), 1)`
      );
    }
  } catch (fErr) {
    console.warn("[MySQL] seed flash_sales warning:", fErr.message);
  }

  const [bCount] = await currentPool.query("SELECT COUNT(*) AS cnt FROM cms_banners");
  if (!bCount[0] || Number(bCount[0].cnt) === 0) {
    await currentPool.query(
      `INSERT INTO cms_banners (position, title, subtitle, image_url, link_url, cta_text, is_active, sort_order) VALUES
       ('hero_banner', 'HK STORE EDITORIAL COLLECTION', 'Bộ sưu tập Streetwear tối giản mới nhất 2026', 'assets/images/hero-streetwear-1.jpg', 'products.html', 'Khám phá ngay', 1, 1),
       ('lookbook', 'CITY WANDERER LOOKBOOK', 'Gợi ý bản phối nhiều lớp (Layering) đề cao sự phóng khoáng trong từng chuyển động: kết hợp áo khoác form Boxy, áo thun Cotton Heavyweight và quần ống rộng giúp tôn tỉ lệ cơ thể và thoải mái suốt ngày dài.', 'assets/images/lookbook-streetwear.jpg', 'products.html', 'Khám phá trọn bộ sưu tập', 1, 1)`
    );
  }

  // Tự động khắc phục các link imgix.net sandbox đã hết hạn (HTTP 402) trong CSDL sang ảnh hoạt động ổn định
  try {
    await currentPool.query(
      "UPDATE cms_banners SET image_url = 'assets/images/hero-streetwear-1.jpg' WHERE position = 'hero_banner' AND image_url LIKE '%6ae2d7c9faf5cc20900f415a.imgix.net%'"
    );
    await currentPool.query(
      "UPDATE cms_banners SET image_url = 'assets/images/lookbook-streetwear.jpg' WHERE position = 'lookbook' AND image_url LIKE '%6ae2d7c9faf5cc20900f415a.imgix.net%'"
    );

    const productImageFixes = [
      {
        id: 1,
        thumb: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=900&q=85",
        gallery: JSON.stringify([
          "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=900&q=85",
          "https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?w=900&q=85"
        ])
      },
      {
        id: 3,
        thumb: "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=900&q=85",
        gallery: JSON.stringify([
          "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=900&q=85",
          "https://images.unsplash.com/photo-1551028719-00167b16eac5?w=900&q=85"
        ])
      },
      {
        id: 4,
        thumb: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=900&q=85",
        gallery: JSON.stringify([
          "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=900&q=85",
          "https://images.unsplash.com/photo-1556905055-8f358a7a47b2?w=900&q=85"
        ])
      },
      {
        id: 5,
        thumb: "https://images.unsplash.com/photo-1542272604-787c3835535d?w=900&q=85",
        gallery: JSON.stringify([
          "https://images.unsplash.com/photo-1542272604-787c3835535d?w=900&q=85",
          "https://images.unsplash.com/photo-1624378439575-d8705ad7ae80?w=900&q=85"
        ])
      }
    ];

    for (const fix of productImageFixes) {
      await currentPool.query(
        "UPDATE products SET thumbnail_url = ?, images_json = ? WHERE id = ? AND (thumbnail_url LIKE '%6ae2d7c9faf5cc20900f415a.imgix.net%' OR images_json LIKE '%6ae2d7c9faf5cc20900f415a.imgix.net%')",
        [fix.thumb, fix.gallery, fix.id]
      );
      await currentPool.query(
        "UPDATE product_variants SET image_url = ? WHERE product_id = ? AND image_url LIKE '%6ae2d7c9faf5cc20900f415a.imgix.net%'",
        [fix.thumb, fix.id]
      );
      await currentPool.query(
        "UPDATE order_items SET image_snapshot = ? WHERE product_id = ? AND image_snapshot LIKE '%6ae2d7c9faf5cc20900f415a.imgix.net%'",
        [fix.thumb, fix.id]
      );
    }
  } catch (migErr) {
    console.error("[MySQL] Image URL auto-repair warning:", migErr.message);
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
