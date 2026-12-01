/**
 * HK STORE - AUTHENTICATION & USERS ROUTES
 */
const express = require("express");
const { attachOptionalAuth, requireAuth, requireAdmin } = require("../middleware/authMiddleware");
const authController = require("../controllers/authController");

const router = express.Router();

router.post("/auth/login", authController.login);
router.post("/auth/register/request-otp", authController.requestRegisterOtp);
router.post("/auth/register", authController.register);
router.get("/auth/me", attachOptionalAuth, requireAuth, authController.me);
router.post("/auth/forgot-password/request", authController.requestPasswordReset);
router.post("/auth/forgot-password/reset", authController.resetPassword);
router.put("/auth/profile", attachOptionalAuth, requireAuth, authController.updateProfile);

router.get("/users", attachOptionalAuth, requireAuth, requireAdmin, authController.listUsers);
router.delete("/users/:id", attachOptionalAuth, requireAuth, requireAdmin, authController.deleteUser);

module.exports = router;
