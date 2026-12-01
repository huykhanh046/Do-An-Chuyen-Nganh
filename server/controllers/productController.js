/**
 * HK STORE - PRODUCTS, CATEGORIES, REVIEWS & WISHLIST CONTROLLER
 */
const { sendServerError } = require("../utils/errors");
const productService = require("../services/productService");

async function listCategories(req, res) {
  try {
    const categories = await productService.listCategories();
    return res.json({ status: "ok", categories });
  } catch (err) {
    return sendServerError(res, "GET /api/categories", err);
  }
}

async function updateCategoryImage(req, res) {
  try {
    const category = await productService.updateCategoryImage(req.params.slug, req.body && req.body.imageUrl);
    return res.json({ status: "ok", category });
  } catch (err) {
    return sendServerError(res, "PUT /api/categories/:slug/image", err);
  }
}

async function listProducts(req, res) {
  try {
    const products = await productService.listProducts();
    return res.json({ status: "ok", products });
  } catch (err) {
    return sendServerError(res, "GET /api/products", err);
  }
}

async function getProduct(req, res) {
  try {
    const product = await productService.getProduct(req.params.identifier);
    return res.json({ status: "ok", product });
  } catch (err) {
    return sendServerError(res, "GET /api/products/:identifier", err);
  }
}

async function createProduct(req, res) {
  try {
    const product = await productService.createProduct(req.body || {});
    return res.status(201).json({ status: "ok", product, message: "Đã thêm sản phẩm mới vào MySQL!" });
  } catch (err) {
    return sendServerError(res, "POST /api/products", err);
  }
}

async function updateProduct(req, res) {
  try {
    const product = await productService.updateProduct(req.params.id, req.body || {});
    return res.json({ status: "ok", product, message: "Đã cập nhật sản phẩm trong MySQL!" });
  } catch (err) {
    return sendServerError(res, "PUT /api/products/:id", err);
  }
}

async function deleteProduct(req, res) {
  try {
    const result = await productService.deleteProduct(req.params.id);
    return res.json({ status: "ok", ...result });
  } catch (err) {
    return sendServerError(res, "DELETE /api/products/:id", err);
  }
}

async function listReviews(req, res) {
  try {
    const reviews = await productService.listProductReviews(req.params.id);
    return res.json({ status: "ok", reviews });
  } catch (err) {
    return sendServerError(res, "GET /api/products/:id/reviews", err);
  }
}

async function addReview(req, res) {
  try {
    const review = await productService.addVerifiedProductReview(req.user, req.params.id, req.body || {});
    return res.status(201).json({ status: "ok", review, message: "Cảm ơn bạn đã chia sẻ đánh giá!" });
  } catch (err) {
    return sendServerError(res, "POST /api/products/:id/reviews", err);
  }
}

async function getWishlist(req, res) {
  try {
    const wishlist = await productService.getWishlist(req.user.id);
    return res.json({ status: "ok", wishlist });
  } catch (err) {
    return sendServerError(res, "GET /api/wishlist", err);
  }
}

async function toggleWishlist(req, res) {
  try {
    const result = await productService.toggleWishlist(req.user.id, req.body && req.body.productId);
    return res.json({ status: "ok", ...result });
  } catch (err) {
    return sendServerError(res, "POST /api/wishlist/toggle", err);
  }
}

module.exports = {
  listCategories,
  updateCategoryImage,
  listProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  listReviews,
  addReview,
  getWishlist,
  toggleWishlist
};
