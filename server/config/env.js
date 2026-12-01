/**
 * HK STORE - SERVER CONFIGURATION
 * Quản lý tập trung biến môi trường, CORS allowlist và bí mật phiên đăng nhập.
 */
const crypto = require("crypto");

const PORT = process.env.PORT || 3001;

// Không sử dụng khóa bí mật cố định (hardcoded) trong mã nguồn.
// Nếu chưa cấu hình biến môi trường SESSION_SECRET/AUTH_SECRET, sinh khóa ngẫu nhiên 256-bit mỗi lần khởi động.
const envSecret = String(process.env.SESSION_SECRET || process.env.AUTH_SECRET || "").trim();
const hasConfiguredSecret = envSecret.length >= 16;
const SESSION_SECRET = hasConfiguredSecret ? envSecret : crypto.randomBytes(32).toString("hex");

if (!hasConfiguredSecret && process.env.NODE_ENV !== "test") {
  console.warn(
    "[SECURITY WARNING] Biến môi trường SESSION_SECRET chưa được cấu hình (>= 16 ký tự). " +
      "Hệ thống đang dùng khóa ngẫu nhiên tạm thời cho phiên hiện tại (token sẽ hết hiệu lực khi server khởi động lại)."
  );
}

const ALLOWED_ORIGINS = new Set([
  `http://localhost:${PORT}`,
  `http://127.0.0.1:${PORT}`,
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "https://hk-store-api.onrender.com",
  "https://hethongquanlythoitrang-hkstore.vercel.app"
]);

const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 5 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const GOOGLE_MAIL_SCRIPT_URL =
  process.env.GOOGLE_MAIL_SCRIPT_URL ||
  "https://script.google.com/macros/s/AKfycbzmP_ihBU_BbwizaRyeeI49PoOAhc3N7J3RSELv6d7ZanoVA8ThIm8XKhjBa1f7-9yF/exec";

module.exports = {
  PORT,
  SESSION_SECRET,
  hasConfiguredSecret,
  ALLOWED_ORIGINS,
  TOKEN_TTL_MS,
  OTP_TTL_MS,
  MAX_OTP_ATTEMPTS,
  GOOGLE_MAIL_SCRIPT_URL
};
