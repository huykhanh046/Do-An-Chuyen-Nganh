/**
 * HK STORE - AUTHENTICATION & RBAC MIDDLEWARE
 */
const userRepo = require("../repositories/userRepository");
const { verifyToken } = require("../utils/security");

async function attachOptionalAuth(req, res, next) {
  req.user = null;
  req.tokenInvalid = false;
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) return next();

  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    req.tokenInvalid = true;
    return next();
  }

  try {
    const user = await userRepo.findActiveById(payload.id);
    if (!user) {
      req.tokenInvalid = true;
      return next();
    }
    req.user = user;
  } catch (err) {
    if (process.env.NODE_ENV !== "test") {
      console.error("[Auth] DB check error:", err.message);
    }
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ status: "error", message: "Vui lòng đăng nhập để thực hiện thao tác này." });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({ status: "error", message: "Bạn không có quyền quản trị (Admin)." });
  }
  next();
}

module.exports = {
  attachOptionalAuth,
  requireAuth,
  requireAdmin
};
