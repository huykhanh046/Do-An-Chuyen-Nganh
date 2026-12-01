/**
 * HK STORE - CMS BANNERS ROUTES
 */
const express = require("express");
const { attachOptionalAuth, requireAuth, requireAdmin } = require("../middleware/authMiddleware");
const cmsController = require("../controllers/cmsController");

const router = express.Router();

router.get("/cms/banners", attachOptionalAuth, cmsController.listBanners);
router.post("/cms/banners", attachOptionalAuth, requireAuth, requireAdmin, cmsController.createBanner);
router.put("/cms/banners/:id", attachOptionalAuth, requireAuth, requireAdmin, cmsController.updateBanner);
router.delete("/cms/banners/:id", attachOptionalAuth, requireAuth, requireAdmin, cmsController.deleteBanner);

module.exports = router;
