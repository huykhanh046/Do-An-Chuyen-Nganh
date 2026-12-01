/**
 * HK STORE - CART ROUTES
 */
const express = require("express");
const { attachOptionalAuth, requireAuth } = require("../middleware/authMiddleware");
const cartController = require("../controllers/cartController");

const router = express.Router();

router.get("/cart", attachOptionalAuth, requireAuth, cartController.getCart);
router.post("/cart/items", attachOptionalAuth, requireAuth, cartController.addCartItem);
router.put("/cart/items/:variantId", attachOptionalAuth, requireAuth, cartController.updateCartItem);
router.delete("/cart/items/:variantId", attachOptionalAuth, requireAuth, cartController.removeCartItem);
router.delete("/cart", attachOptionalAuth, requireAuth, cartController.clearCart);
router.post("/cart/merge", attachOptionalAuth, requireAuth, cartController.mergeCart);

module.exports = router;
