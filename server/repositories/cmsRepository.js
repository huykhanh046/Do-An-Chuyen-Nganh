/**
 * HK STORE - CMS BANNERS REPOSITORY
 */
const db = require("../db");
const { mapBannerRow } = require("../utils/mappers");

let cmsInitDone = false;

async function ensureCmsReady() {
  if (cmsInitDone) return;
  try {
    await db.ensureCmsTables();
    cmsInitDone = true;
  } catch (err) {
    if (process.env.NODE_ENV !== "test") {
      console.error("[CMS] ensureCmsTables warning:", err.message);
    }
  }
}

async function findBanners(includeAll = false) {
  await ensureCmsReady();
  const rows = await db.query(
    includeAll
      ? "SELECT * FROM cms_banners ORDER BY position ASC, sort_order ASC, id DESC"
      : "SELECT * FROM cms_banners WHERE is_active = 1 ORDER BY position ASC, sort_order ASC, id DESC"
  );
  return rows.map(mapBannerRow);
}

async function findById(id) {
  await ensureCmsReady();
  const rows = await db.query("SELECT * FROM cms_banners WHERE id = ? LIMIT 1", [id]);
  return rows && rows.length > 0 ? rows[0] : null;
}

async function createBanner({ position, title, subtitle, imageUrl, linkUrl, ctaText, isActive, sortOrder }) {
  await ensureCmsReady();
  const result = await db.query(
    `INSERT INTO cms_banners (position, title, subtitle, image_url, link_url, cta_text, is_active, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [position, title, subtitle, imageUrl, linkUrl, ctaText, isActive ? 1 : 0, sortOrder]
  );
  const created = await findById(result.insertId);
  return mapBannerRow(created);
}

async function updateBanner(id, { position, title, subtitle, imageUrl, linkUrl, ctaText, isActive, sortOrder }) {
  await ensureCmsReady();
  await db.query(
    `UPDATE cms_banners
     SET position = ?, title = ?, subtitle = ?, image_url = ?, link_url = ?, cta_text = ?, is_active = ?, sort_order = ?
     WHERE id = ?`,
    [position, title, subtitle, imageUrl, linkUrl, ctaText, isActive ? 1 : 0, sortOrder, id]
  );
  const updated = await findById(id);
  return mapBannerRow(updated);
}

async function deleteBanner(id) {
  await ensureCmsReady();
  await db.query("DELETE FROM cms_banners WHERE id = ?", [id]);
}

module.exports = {
  ensureCmsReady,
  findBanners,
  findById,
  createBanner,
  updateBanner,
  deleteBanner
};
