/**
 * HK STORE - SYSTEM CONTROLLER (/health, /stats, /bootstrap, /admin/run-database-setup)
 */
const db = require("../db");
const { sendServerError } = require("../utils/errors");
const { mapUserRow } = require("../utils/mappers");
const userRepo = require("../repositories/userRepository");
const productRepo = require("../repositories/productRepository");
const cartRepo = require("../repositories/cartRepository");
const orderRepo = require("../repositories/orderRepository");
const cmsRepo = require("../repositories/cmsRepository");

async function health(req, res) {
  const result = await db.testConnection();
  if (result.connected) {
    return res.json({
      status: "ok",
      message: "Kết nối cơ sở dữ liệu MySQL thành công!",
      database: result.database,
      version: result.version,
      serverTime: result.serverTime,
      host: result.host,
      port: result.port,
      user: result.user,
      counts: result.counts
    });
  }
  return res.status(503).json({
    status: "error",
    message:
      "Chưa thể kết nối tới MySQL. Vui lòng kiểm tra dịch vụ MySQL đang chạy trên máy (XAMPP / MySQL Service) và cổng 3306.",
    details: result
  });
}

async function stats(req, res) {
  try {
    const tableStats = await db.getTableStats();
    return res.json({ status: "ok", stats: tableStats });
  } catch (err) {
    return sendServerError(res, "GET /api/stats", err);
  }
}

async function bootstrap(req, res) {
  try {
    await cmsRepo.ensureCmsReady();
    const isAdmin = Boolean(req.user && req.user.role === "admin");

    const [categories, products, reviews, cmsBanners] = await Promise.all([
      productRepo.findAllCategories(),
      productRepo.findAllProductsWithVariants(),
      productRepo.findAllReviewsGrouped(),
      cmsRepo.findBanners(isAdmin)
    ]);

    let currentUser = null;
    let cart = [];
    let wishlist = [];
    let orders = null;
    let users = null;

    if (req.user) {
      currentUser = mapUserRow(req.user);
      [cart, wishlist, orders] = await Promise.all([
        cartRepo.findUserCartRaw(req.user.id),
        productRepo.findWishlistProductIds(req.user.id),
        orderRepo.findOrdersForUser(req.user)
      ]);

      if (isAdmin) {
        const userRows = await userRepo.findAll();
        users = userRows.map(mapUserRow);
      } else {
        users = [currentUser];
      }
    }

    return res.json({
      status: "ok",
      tokenInvalid: req.tokenInvalid,
      categories,
      products,
      reviews,
      cmsBanners,
      currentUser,
      cart,
      wishlist,
      orders,
      users
    });
  } catch (err) {
    return sendServerError(res, "GET /api/bootstrap", err);
  }
}

async function runDatabaseSetup(req, res) {
  try {
    let allowSetup = Boolean(req.user && req.user.role === "admin");
    if (!allowSetup && process.env.NODE_ENV !== "production") {
      try {
        const totalUsers = await userRepo.countAll();
        if (totalUsers === 0) allowSetup = true;
      } catch (e) {
        allowSetup = true;
      }
    }

    if (!allowSetup) {
      return res.status(403).json({ status: "error", message: "Chỉ Quản trị viên (Admin) mới được phép nạp lại CSDL." });
    }

    const result = await db.runSetupScript();
    const tableStats = await db.getTableStats();
    return res.json({ status: "ok", ...result, stats: tableStats });
  } catch (err) {
    return sendServerError(res, "POST /api/admin/run-database-setup", err);
  }
}

module.exports = {
  health,
  stats,
  bootstrap,
  runDatabaseSetup
};
