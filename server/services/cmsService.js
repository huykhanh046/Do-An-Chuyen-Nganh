/**
 * HK STORE - CMS BANNERS SERVICE
 */
const { AppError } = require("../utils/errors");
const cmsRepo = require("../repositories/cmsRepository");

const VALID_BANNER_POSITIONS = new Set(["hero_banner", "lookbook", "promo_bar"]);

async function listBanners(includeAll = false) {
  return cmsRepo.findBanners(includeAll);
}

async function createBanner(body = {}) {
  const position = VALID_BANNER_POSITIONS.has(body.position) ? body.position : "hero_banner";
  const title = String(body.title || "").trim();
  const subtitle = String(body.subtitle || "").trim();
  const imageUrl = String(body.imageUrl || body.image_url || "").trim();
  const linkUrl = String(body.linkUrl || body.link_url || "products.html").trim() || "products.html";
  const ctaText = String(body.ctaText || body.cta_text || "").trim();
  const isActive = body.isActive === false || body.isActive === 0 ? false : true;
  const sortOrder = Number.isFinite(Number(body.sortOrder)) ? parseInt(body.sortOrder, 10) : 0;

  if (!title) throw new AppError(400, "Vui lòng nhập tiêu đề Banner.");
  if (!imageUrl && position !== "promo_bar") throw new AppError(400, "Vui lòng nhập đường dẫn ảnh Banner.");

  return cmsRepo.createBanner({ position, title, subtitle, imageUrl, linkUrl, ctaText, isActive, sortOrder });
}

async function updateBanner(rawId, body = {}) {
  const id = parseInt(rawId, 10);
  if (!id) throw new AppError(400, "ID Banner không hợp lệ.");

  const cur = await cmsRepo.findById(id);
  if (!cur) throw new AppError(404, "Không tìm thấy Banner.");

  const position = body.position && VALID_BANNER_POSITIONS.has(body.position) ? body.position : cur.position;
  const title = body.title !== undefined ? String(body.title).trim() : cur.title;
  const subtitle = body.subtitle !== undefined ? String(body.subtitle).trim() : cur.subtitle;
  const imageUrl = body.imageUrl !== undefined ? String(body.imageUrl).trim() : cur.image_url;
  const linkUrl = body.linkUrl !== undefined ? String(body.linkUrl).trim() || "products.html" : cur.link_url;
  const ctaText = body.ctaText !== undefined ? String(body.ctaText).trim() : cur.cta_text;
  const isActive = body.isActive !== undefined ? Boolean(body.isActive) : Boolean(Number(cur.is_active));
  const sortOrder = body.sortOrder !== undefined ? parseInt(body.sortOrder, 10) || 0 : cur.sort_order;

  return cmsRepo.updateBanner(id, { position, title, subtitle, imageUrl, linkUrl, ctaText, isActive, sortOrder });
}

async function deleteBanner(rawId) {
  const id = parseInt(rawId, 10);
  if (!id) throw new AppError(400, "ID Banner không hợp lệ.");
  await cmsRepo.deleteBanner(id);
  return { deletedId: String(id) };
}

module.exports = {
  listBanners,
  createBanner,
  updateBanner,
  deleteBanner
};
