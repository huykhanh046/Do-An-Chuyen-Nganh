/**
 * HK STORE - SYSTEM ROUTES
 */
const express = require("express");
const { attachOptionalAuth } = require("../middleware/authMiddleware");
const systemController = require("../controllers/systemController");

const router = express.Router();

router.get("/health", systemController.health);
router.get("/stats", systemController.stats);
router.get("/bootstrap", attachOptionalAuth, systemController.bootstrap);
router.post("/admin/run-database-setup", attachOptionalAuth, systemController.runDatabaseSetup);

module.exports = router;
