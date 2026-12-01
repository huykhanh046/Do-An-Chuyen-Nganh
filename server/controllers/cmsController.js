/**
 * HK STORE - CMS BANNERS CONTROLLER
 */
const { sendServerError } = require("../utils/errors");
const cmsService = require("../services/cmsService");

async function listBanners(req, res) {
  try {
    const includeAll = req.query.all === "1" && Boolean(req.user && req.user.role === "admin");
    const banners = await cmsService.listBanners(includeAll);
    return res.json({ status: "ok", banners });
  } catch (err) {
    return sendServerError(res, "GET /api/cms/banners", err);
  }
}

async function createBanner(req, res) {
  try {
    const banner = await cmsService.createBanner(req.body || {});
    return res.status(201).json({ status: "ok", banner });
  } catch (err) {
    return sendServerError(res, "POST /api/cms/banners", err);
  }
}

async function updateBanner(req, res) {
  try {
    const banner = await cmsService.updateBanner(req.params.id, req.body || {});
    return res.json({ status: "ok", banner });
  } catch (err) {
    return sendServerError(res, "PUT /api/cms/banners/:id", err);
  }
}

async function deleteBanner(req, res) {
  try {
    const result = await cmsService.deleteBanner(req.params.id);
    return res.json({ status: "ok", ...result });
  } catch (err) {
    return sendServerError(res, "DELETE /api/cms/banners/:id", err);
  }
}

module.exports = {
  listBanners,
  createBanner,
  updateBanner,
  deleteBanner
};
