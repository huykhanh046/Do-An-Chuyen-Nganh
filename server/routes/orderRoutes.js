/**
 * HK STORE - ORDER ROUTES
 */
const express = require("express");
const { attachOptionalAuth, requireAuth, requireAdmin } = require("../middleware/authMiddleware");
const orderController = require("../controllers/orderController");

const router = express.Router();

router.get("/orders", attachOptionalAuth, requireAuth, orderController.listOrders);
router.get("/orders/:id", attachOptionalAuth, requireAuth, orderController.getOrder);
router.post("/orders", attachOptionalAuth, requireAuth, orderController.createOrder);
router.post("/orders/:id/cancel", attachOptionalAuth, requireAuth, orderController.cancelOrder);
router.put("/orders/:id/status", attachOptionalAuth, requireAuth, requireAdmin, orderController.updateStatus);
router.put("/orders/:id/tracking", attachOptionalAuth, requireAuth, requireAdmin, orderController.updateTracking);
router.put("/orders/:id/payment", attachOptionalAuth, requireAuth, requireAdmin, orderController.updatePayment);

module.exports = router;
