/**
 * HK STORE - CATEGORIES, PRODUCTS, REVIEWS & WISHLIST ROUTES
 */
const express = require("express");
const { attachOptionalAuth, requireAuth, requireAdmin } = require("../middleware/authMiddleware");
const productController = require("../controllers/productController");

const router = express.Router();

router.get("/categories", productController.listCategories);
router.put("/categories/:slug/image", attachOptionalAuth, requireAuth, requireAdmin, productController.updateCategoryImage);

router.get("/products", productController.listProducts);
router.get("/products/:identifier", productController.getProduct);
router.post("/products", attachOptionalAuth, requireAuth, requireAdmin, productController.createProduct);
router.put("/products/:id", attachOptionalAuth, requireAuth, requireAdmin, productController.updateProduct);
router.delete("/products/:id", attachOptionalAuth, requireAuth, requireAdmin, productController.deleteProduct);

router.get("/products/:id/reviews", productController.listReviews);
router.post("/products/:id/reviews", attachOptionalAuth, requireAuth, productController.addReview);

router.get("/wishlist", attachOptionalAuth, requireAuth, productController.getWishlist);
router.post("/wishlist/toggle", attachOptionalAuth, requireAuth, productController.toggleWishlist);

module.exports = router;
