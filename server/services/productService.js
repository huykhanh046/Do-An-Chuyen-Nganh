/**
 * HK STORE - PRODUCT, CATEGORY, REVIEW & WISHLIST SERVICE
 */
const crypto = require("crypto");
const db = require("../db");
const { AppError } = require("../utils/errors");
const { mapProductRow, mapReviewRow, slugifyVietnamese } = require("../utils/mappers");
const productRepo = require("../repositories/productRepository");
const cmsRepo = require("../repositories/cmsRepository");

function validateProductPayload(body) {
  const name = String(body.name || "").trim();
  if (!name) return { error: "Tên sản phẩm không được để trống." };

  const price = Number(body.price);
  if (isNaN(price) || price < 0) return { error: "Giá bán phải là số nguyên không âm." };

  let originalPrice = null;
  if (body.originalPrice !== null && body.originalPrice !== "" && body.originalPrice !== undefined) {
    originalPrice = Number(body.originalPrice);
    if (isNaN(originalPrice) || originalPrice < price) {
      return { error: "Giá gốc (nếu có) không được thấp hơn giá bán." };
    }
  }

  const variants = Array.isArray(body.variants) ? body.variants : [];
  if (variants.length === 0) {
    return { error: "Sản phẩm phải có ít nhất một biến thể (size, màu, tồn kho)." };
  }

  const pairSet = new Set();
  for (const v of variants) {
    if (!v.size || !v.colorName) {
      return { error: "Biến thể phải có đầy đủ Size và Màu sắc." };
    }
    const key = `${String(v.size).trim().toLowerCase()}__${String(v.colorName).trim().toLowerCase()}`;
    if (pairSet.has(key)) {
      return { error: `Trùng lặp biến thể cùng Size (${v.size}) và Màu (${v.colorName})!` };
    }
    pairSet.add(key);

    const stock = Number(v.stock);
    if (isNaN(stock) || stock < 0 || !Number.isInteger(stock)) {
      return { error: "Tồn kho biến thể phải là số nguyên không âm." };
    }
  }

  return { name, price, originalPrice, variants };
}

async function generateUniqueProductSlug(conn, name, excludeId = null) {
  const baseSlug = slugifyVietnamese(name);
  let candidate = baseSlug;
  let suffix = 1;
  while (true) {
    const [rows] = excludeId
      ? await conn.query("SELECT id FROM products WHERE slug = ? AND id <> ? LIMIT 1", [candidate, excludeId])
      : await conn.query("SELECT id FROM products WHERE slug = ? LIMIT 1", [candidate]);
    if (rows.length === 0) return candidate;
    suffix++;
    candidate = `${baseSlug}-${suffix}`;
  }
}

function buildAutoSku(productId, size, colorName, idx) {
  const sPart = slugifyVietnamese(size).toUpperCase().slice(0, 6) || "SIZE";
  const cPart = slugifyVietnamese(colorName).toUpperCase().slice(0, 6) || "CLR";
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `HK-${productId}-${sPart}-${cPart}-${idx + 1}-${rand}`;
}

async function listCategories() {
  await cmsRepo.ensureCmsReady();
  return productRepo.findAllCategories();
}

async function updateCategoryImage(slug, imageUrl) {
  await cmsRepo.ensureCmsReady();
  const cleanSlug = String(slug || "").trim();
  const cleanUrl = String(imageUrl || "").trim();
  if (!cleanSlug) throw new AppError(400, "Thiếu mã danh mục.");
  if (!cleanUrl) throw new AppError(400, "Vui lòng chọn hoặc nhập ảnh cho Bộ sưu tập.");

  const existing = await productRepo.findCategoryBySlug(cleanSlug);
  if (!existing) throw new AppError(404, "Không tìm thấy danh mục Bộ sưu tập.");

  return productRepo.updateCategoryImage(cleanSlug, cleanUrl);
}

async function listProducts() {
  return productRepo.findAllProductsWithVariants();
}

async function getProduct(identifier) {
  const product = await productRepo.findProductByIdentifier(identifier);
  if (!product) throw new AppError(404, "Không tìm thấy sản phẩm!");
  return product;
}

async function createProduct(body = {}) {
  const validated = validateProductPayload(body);
  if (validated.error) throw new AppError(400, validated.error);

  const images = Array.isArray(body.images) && body.images.length > 0 ? body.images : ["assets/images/error-404.svg"];
  const thumb = images[0];

  return db.withTransaction(async (conn) => {
    const catId = await productRepo.resolveCategoryId(conn, body.category, body.categoryName);
    const slug = await generateUniqueProductSlug(conn, validated.name);

    const [ins] = await conn.query(
      `INSERT INTO products (category_id, name, slug, badge, description, base_price, original_price, material, fit, thumbnail_url, images_json, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        catId,
        validated.name,
        slug,
        body.badge || null,
        String(body.description || ""),
        validated.price,
        validated.originalPrice,
        String(body.material || "100% Cotton định lượng cao"),
        String(body.fit || "Boxy Oversize"),
        thumb,
        JSON.stringify(images),
        body.status === "archived" ? 0 : 1
      ]
    );
    const newProductId = ins.insertId;

    for (let i = 0; i < validated.variants.length; i++) {
      const v = validated.variants[i];
      const rawSku = String(v.sku || "").trim().toUpperCase();
      const sku = rawSku || buildAutoSku(newProductId, v.size, v.colorName, i);

      const [dupSku] = await conn.query("SELECT id FROM product_variants WHERE sku = ? LIMIT 1", [sku]);
      if (dupSku.length > 0) {
        throw new AppError(409, `Mã SKU "${sku}" đã được sử dụng ở sản phẩm khác.`);
      }

      await conn.query(
        `INSERT INTO product_variants (product_id, sku, size, color, color_code, price, stock_quantity, image_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newProductId,
          sku,
          String(v.size).trim(),
          String(v.colorName).trim(),
          String(v.colorCode || "#111111").trim(),
          validated.price,
          Number(v.stock),
          thumb
        ]
      );
    }

    const [pRows] = await conn.query(
      "SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ? LIMIT 1",
      [newProductId]
    );
    const [vRows] = await conn.query("SELECT * FROM product_variants WHERE product_id = ? ORDER BY id ASC", [newProductId]);
    return mapProductRow(pRows[0], vRows);
  });
}

async function updateProduct(rawProductId, body = {}) {
  const productId = Number(rawProductId);
  if (!Number.isInteger(productId) || productId <= 0) {
    throw new AppError(400, "Mã sản phẩm không hợp lệ.");
  }

  const validated = validateProductPayload(body);
  if (validated.error) throw new AppError(400, validated.error);

  const images = Array.isArray(body.images) && body.images.length > 0 ? body.images : ["assets/images/error-404.svg"];
  const thumb = images[0];

  return db.withTransaction(async (conn) => {
    const [existRows] = await conn.query("SELECT id FROM products WHERE id = ? LIMIT 1", [productId]);
    if (existRows.length === 0) throw new AppError(404, "Không tìm thấy sản phẩm cần cập nhật.");

    const catId = await productRepo.resolveCategoryId(conn, body.category, body.categoryName);
    const slug = await generateUniqueProductSlug(conn, validated.name, productId);

    await conn.query(
      `UPDATE products
       SET category_id = ?, name = ?, slug = ?, badge = ?, description = ?, base_price = ?, original_price = ?,
           material = ?, fit = ?, thumbnail_url = ?, images_json = ?, is_active = ?, updated_at = NOW()
       WHERE id = ?`,
      [
        catId,
        validated.name,
        slug,
        body.badge || null,
        String(body.description || ""),
        validated.price,
        validated.originalPrice,
        String(body.material || "100% Cotton định lượng cao"),
        String(body.fit || "Boxy Oversize"),
        thumb,
        JSON.stringify(images),
        body.status === "archived" ? 0 : 1,
        productId
      ]
    );

    const [existingVariants] = await conn.query("SELECT id FROM product_variants WHERE product_id = ?", [productId]);
    const existingVarIds = new Set(existingVariants.map((v) => String(v.id)));
    const keptVarIds = new Set();

    for (let i = 0; i < validated.variants.length; i++) {
      const v = validated.variants[i];
      const rawVarId = v.id !== undefined && v.id !== null ? String(v.id) : "";
      const isExistingVar = /^\d+$/.test(rawVarId) && existingVarIds.has(rawVarId);
      const rawSku = String(v.sku || "").trim().toUpperCase();
      const sku = rawSku || buildAutoSku(productId, v.size, v.colorName, i);

      const [dupSku] = isExistingVar
        ? await conn.query("SELECT id FROM product_variants WHERE sku = ? AND id <> ? LIMIT 1", [sku, Number(rawVarId)])
        : await conn.query("SELECT id FROM product_variants WHERE sku = ? LIMIT 1", [sku]);

      if (dupSku.length > 0) {
        throw new AppError(409, `Mã SKU "${sku}" đã được sử dụng ở sản phẩm khác.`);
      }

      if (isExistingVar) {
        await conn.query(
          `UPDATE product_variants
           SET sku = ?, size = ?, color = ?, color_code = ?, price = ?, stock_quantity = ?, image_url = ?, updated_at = NOW()
           WHERE id = ? AND product_id = ?`,
          [
            sku,
            String(v.size).trim(),
            String(v.colorName).trim(),
            String(v.colorCode || "#111111").trim(),
            validated.price,
            Number(v.stock),
            thumb,
            Number(rawVarId),
            productId
          ]
        );
        keptVarIds.add(Number(rawVarId));
      } else {
        const [insVar] = await conn.query(
          `INSERT INTO product_variants (product_id, sku, size, color, color_code, price, stock_quantity, image_url)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            productId,
            sku,
            String(v.size).trim(),
            String(v.colorName).trim(),
            String(v.colorCode || "#111111").trim(),
            validated.price,
            Number(v.stock),
            thumb
          ]
        );
        keptVarIds.add(insVar.insertId);
      }
    }

    for (const oldVar of existingVariants) {
      if (!keptVarIds.has(Number(oldVar.id))) {
        await conn.query("DELETE FROM product_variants WHERE id = ? AND product_id = ?", [oldVar.id, productId]);
      }
    }

    const [pRows] = await conn.query(
      "SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ? LIMIT 1",
      [productId]
    );
    const [vRows] = await conn.query("SELECT * FROM product_variants WHERE product_id = ? ORDER BY id ASC", [productId]);
    return mapProductRow(pRows[0], vRows);
  });
}

async function deleteProduct(rawProductId) {
  const productId = Number(rawProductId);
  if (!Number.isInteger(productId) || productId <= 0) {
    throw new AppError(400, "Mã sản phẩm không hợp lệ.");
  }
  const existing = await productRepo.findProductRowById(productId);
  if (!existing) throw new AppError(404, "Không tìm thấy sản phẩm.");
  await productRepo.deleteProductById(productId);
  return { message: "Đã xóa sản phẩm khỏi cơ sở dữ liệu MySQL." };
}

async function listProductReviews(rawProductId) {
  const productId = Number(rawProductId);
  if (!Number.isInteger(productId) || productId <= 0) {
    throw new AppError(400, "Mã sản phẩm không hợp lệ.");
  }
  return productRepo.findReviewsByProductId(productId);
}

async function addVerifiedProductReview(user, rawProductId, { author, rating, fitSpec, fitFeel, comment }) {
  const productId = Number(rawProductId);
  const cleanAuthor = String(author || (user && user.full_name) || "").trim();
  const cleanComment = String(comment || "").trim();
  const safeRating = Math.max(1, Math.min(5, parseInt(rating, 10) || 5));

  if (!Number.isInteger(productId) || productId <= 0) {
    throw new AppError(400, "Mã sản phẩm không hợp lệ.");
  }
  if (!cleanAuthor || cleanComment.length < 6) {
    throw new AppError(400, "Vui lòng nhập tên hiển thị và nội dung nhận xét (tối thiểu 6 ký tự).");
  }

  return db.withTransaction(async (conn) => {
    const [pRows] = await conn.query("SELECT id FROM products WHERE id = ? LIMIT 1", [productId]);
    if (pRows.length === 0) throw new AppError(404, "Sản phẩm không tồn tại.");

    const [deliveredOrders] = await conn.query(
      `SELECT COUNT(DISTINCT o.id) AS delivered_cnt
       FROM orders o
       INNER JOIN order_items oi ON oi.order_id = o.id
       WHERE o.user_id = ? AND o.order_status = 'delivered' AND oi.product_id = ?`,
      [user.id, productId]
    );
    const deliveredCount = Number((deliveredOrders[0] && deliveredOrders[0].delivered_cnt) || 0);
    if (deliveredCount <= 0) {
      throw new AppError(
        403,
        "Chỉ khách hàng đã đặt mua và nhận hàng thành công (Đơn hàng Đã giao) mới có thể đánh giá sản phẩm này."
      );
    }

    const [existingRevs] = await conn.query(
      "SELECT COUNT(*) AS rev_cnt FROM product_reviews WHERE user_id = ? AND product_id = ?",
      [user.id, productId]
    );
    const existingRevCount = Number((existingRevs[0] && existingRevs[0].rev_cnt) || 0);
    if (existingRevCount >= deliveredCount) {
      throw new AppError(409, "Bạn đã gửi đánh giá cho sản phẩm này trong đơn hàng đã nhận.");
    }

    const [ins] = await conn.query(
      `INSERT INTO product_reviews (product_id, user_id, author_name, rating, fit_spec, fit_feel, comment)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        productId,
        user.id,
        cleanAuthor,
        safeRating,
        String(fitSpec || "").trim(),
        String(fitFeel || "Chuẩn form Oversize").trim(),
        cleanComment
      ]
    );

    const [agg] = await conn.query(
      "SELECT AVG(rating) AS avg_rating, COUNT(*) AS cnt FROM product_reviews WHERE product_id = ?",
      [productId]
    );
    await conn.query("UPDATE products SET rating = ?, review_count = ? WHERE id = ?", [
      Number(agg[0].avg_rating || 5).toFixed(1),
      Number(agg[0].cnt || 0),
      productId
    ]);

    const [rRows] = await conn.query("SELECT * FROM product_reviews WHERE id = ? LIMIT 1", [ins.insertId]);
    return mapReviewRow(rRows[0]);
  });
}

async function getWishlist(userId) {
  return productRepo.findWishlistProductIds(userId);
}

async function toggleWishlist(userId, rawProductId) {
  const productId = Number(rawProductId);
  if (!Number.isInteger(productId) || productId <= 0) {
    throw new AppError(400, "Mã sản phẩm không hợp lệ.");
  }
  const existing = await productRepo.findProductRowById(productId);
  if (!existing) throw new AppError(404, "Sản phẩm không tồn tại.");
  return productRepo.toggleWishlist(userId, productId);
}

module.exports = {
  validateProductPayload,
  listCategories,
  updateCategoryImage,
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  listProductReviews,
  addVerifiedProductReview,
  getWishlist,
  toggleWishlist
};
