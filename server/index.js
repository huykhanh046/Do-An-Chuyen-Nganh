/**
 * HK STORE - BACKEND REST API SERVER (EXPRESS + MYSQL)
 * Cổng giao tiếp toàn diện giữa giao diện Web Frontend và hệ CSDL MySQL 8.0+ / MariaDB 10.11+
 */
const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const path = require("path");
const db = require("./db");

const app = express();
const PORT = process.env.PORT || 3001;
const envSecret = String(process.env.SESSION_SECRET || process.env.AUTH_SECRET || "").trim();
const hasConfiguredSecret = envSecret.length >= 16;
const SESSION_SECRET = hasConfiguredSecret ? envSecret : crypto.randomBytes(32).toString("hex");
if (!hasConfiguredSecret && process.env.NODE_ENV !== "test") {
  console.warn(
    "[SECURITY WARNING] Biến môi trường SESSION_SECRET chưa được cấu hình (>= 16 ký tự). " +
      "Hệ thống đang dùng khóa ngẫu nhiên tạm thời cho phiên hiện tại (token sẽ hết hiệu lực khi server khởi động lại)."
  );
}
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const GOOGLE_MAIL_SCRIPT_URL =
  process.env.GOOGLE_MAIL_SCRIPT_URL ||
  "https://script.google.com/macros/s/AKfycbzmP_ihBU_BbwizaRyeeI49PoOAhc3N7J3RSELv6d7ZanoVA8ThIm8XKhjBa1f7-9yF/exec";

// Bộ nhớ lưu mã OTP đăng ký & đặt lại mật khẩu phía server (băm HMAC-SHA256, hiệu lực 5 phút, tối đa 5 lần thử)
const registerOtpStore = new Map();
const passwordResetStore = new Map();
const RESET_OTP_TTL_MS = 5 * 60 * 1000;
const MAX_RESET_OTP_ATTEMPTS = 5;

function resetOtpStores() {
  registerOtpStore.clear();
  passwordResetStore.clear();
}

const mailTransport = {
  async sendMail({ toEmail, toName, subject, htmlBody }) {
    const mailRes = await fetch(GOOGLE_MAIL_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ toEmail, toName, subject, htmlBody })
    });
    return Boolean(mailRes && mailRes.ok);
  }
};

// -----------------------------------------------------------------------------
// 1. BẢO MẬT: SECURITY HEADERS, CORS ALLOWLIST & CHẶN FILE NHẠY CẢM
// -----------------------------------------------------------------------------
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

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

app.use(
  cors({
    origin: function (origin, callback) {
      if (!origin || origin === "null" || ALLOWED_ORIGINS.has(origin)) {
        return callback(null, true);
      }
      return callback(new Error("CORS origin not allowed"));
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key"]
  })
);

app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true, limit: "15mb" }));

// Chặn tuyệt đối truy cập các tệp cấu hình, backend source, tests và file SQL nhạy cảm qua HTTP
app.use((req, res, next) => {
  const reqPath = (req.path || "").toLowerCase();
  const blockedPrefixes = ["/.env", "/.git", "/server", "/node_modules", "/security", "/tests"];
  const blockedExact = [
    "/package.json",
    "/package-lock.json",
    "/database_setup.sql",
    "/database_setup_sqlserver.sql",
    "/agents.md"
  ];
  if (
    blockedPrefixes.some((p) => reqPath === p || reqPath.startsWith(p + "/") || reqPath.startsWith(p + ".")) ||
    blockedExact.includes(reqPath) ||
    reqPath.endsWith(".sql")
  ) {
    return res.status(403).json({ status: "error", message: "Truy cập bị từ chối." });
  }
  next();
});

// Phục vụ giao diện web tĩnh
app.use(express.static(path.join(__dirname, "..")));

// -----------------------------------------------------------------------------
// 2. TIỆN ÍCH BẢO MẬT: SCRYPT HASH, HMAC TOKEN & RATE LIMITING
// -----------------------------------------------------------------------------
function hashPasswordScrypt(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function verifyPasswordScrypt(password, storedHash) {
  if (!storedHash || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexHash] = parts;
  try {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(hexHash, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch (e) {
    return false;
  }
}

function signToken(user) {
  const payload = {
    id: Number(user.id),
    email: user.email,
    role: user.role,
    exp: Date.now() + TOKEN_TTL_MS
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", SESSION_SECRET).update(encoded).digest("base64url");
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!payload || !payload.id || !payload.exp || Date.now() > payload.exp) return null;
    return payload;
  } catch (e) {
    return null;
  }
}

// Rate limiter trong bộ nhớ (login & register)
const rateBuckets = new Map();
function checkRateLimit(key, maxAttempts = 10, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const list = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
  if (list.length >= maxAttempts) {
    rateBuckets.set(key, list);
    return false;
  }
  list.push(now);
  rateBuckets.set(key, list);
  return true;
}

function clearRateLimit(key) {
  rateBuckets.delete(key);
}

function resetAllRateLimits() {
  rateBuckets.clear();
}

function generateNumericOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtp(otpCode, email, purpose = "otp") {
  return crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(`${purpose}:${String(otpCode).trim()}:${String(email).trim().toLowerCase()}`)
    .digest("hex");
}

function verifyOtpHash(otpCode, email, expectedHash, purpose = "otp") {
  if (!otpCode || !expectedHash) return false;
  try {
    const actual = hashOtp(otpCode, email, purpose);
    return crypto.timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expectedHash, "hex"));
  } catch (e) {
    return false;
  }
}

// -----------------------------------------------------------------------------
// CẤU HÌNH CỔNG THANH TOÁN VNPAY (HMAC-SHA512) & MOMO (HMAC-SHA256)
// -----------------------------------------------------------------------------
const PUBLIC_API_BASE_URL = (process.env.PUBLIC_API_BASE_URL || `http://localhost:${PORT}`).replace(/\/+$/, "");
const FRONTEND_BASE_URL = (
  process.env.FRONTEND_BASE_URL ||
  (process.env.NODE_ENV === "production"
    ? "https://hethongquanlythoitrang-hkstore.vercel.app"
    : `http://localhost:${PORT}`)
).replace(/\/+$/, "");

const VNPAY_CONFIG = {
  tmnCode: String(process.env.VNPAY_TMN_CODE || "").trim(),
  hashSecret: String(process.env.VNPAY_HASH_SECRET || "").trim(),
  url: process.env.VNPAY_URL || "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html"
};
const MOMO_CONFIG = {
  partnerCode: String(process.env.MOMO_PARTNER_CODE || "").trim(),
  accessKey: String(process.env.MOMO_ACCESS_KEY || "").trim(),
  secretKey: String(process.env.MOMO_SECRET_KEY || "").trim(),
  endpoint: process.env.MOMO_ENDPOINT || "https://test-payment.momo.vn/v2/gateway/api/create"
};

function getVnpaySigningSecret() {
  return (
    VNPAY_CONFIG.hashSecret ||
    crypto.createHmac("sha256", SESSION_SECRET).update("hk-vnpay-sandbox-key").digest("hex")
  );
}

function getMomoSigningSecret() {
  return (
    MOMO_CONFIG.secretKey ||
    crypto.createHmac("sha256", SESSION_SECRET).update("hk-momo-sandbox-key").digest("hex")
  );
}

function formatVnpayDate(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    date.getFullYear() +
    pad(date.getMonth() + 1) +
    pad(date.getDate()) +
    pad(date.getHours()) +
    pad(date.getMinutes()) +
    pad(date.getSeconds())
  );
}

function buildVnpaySignData(params) {
  const keys = Object.keys(params)
    .filter((k) => k !== "vnp_SecureHash" && k !== "vnp_SecureHashType" && params[k] !== undefined && params[k] !== null && params[k] !== "")
    .sort();
  return keys
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(params[k])).replace(/%20/g, "+")}`)
    .join("&");
}

function signVnpayParams(params) {
  const signData = buildVnpaySignData(params);
  return crypto.createHmac("sha512", getVnpaySigningSecret()).update(Buffer.from(signData, "utf-8")).digest("hex");
}

function verifyVnpaySignature(params) {
  const received = String((params && params.vnp_SecureHash) || "").trim().toLowerCase();
  if (!received) return false;
  const expected = signVnpayParams(params).toLowerCase();
  try {
    const a = Buffer.from(received, "utf8");
    const b = Buffer.from(expected, "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch (e) {
    return false;
  }
}

function signMomoCreatePayload(payload) {
  const raw =
    `accessKey=${payload.accessKey}` +
    `&amount=${payload.amount}` +
    `&extraData=${payload.extraData || ""}` +
    `&ipnUrl=${payload.ipnUrl}` +
    `&orderId=${payload.orderId}` +
    `&orderInfo=${payload.orderInfo}` +
    `&partnerCode=${payload.partnerCode}` +
    `&redirectUrl=${payload.redirectUrl}` +
    `&requestId=${payload.requestId}` +
    `&requestType=${payload.requestType}`;
  return crypto.createHmac("sha256", getMomoSigningSecret()).update(raw).digest("hex");
}

function signMomoIpnPayload(payload) {
  const accessKey = MOMO_CONFIG.accessKey || "MOMO_SANDBOX_ACCESS";
  const raw =
    `accessKey=${accessKey}` +
    `&amount=${payload.amount}` +
    `&extraData=${payload.extraData || ""}` +
    `&message=${payload.message || ""}` +
    `&orderId=${payload.orderId}` +
    `&orderInfo=${payload.orderInfo || ""}` +
    `&orderType=${payload.orderType || "momo_wallet"}` +
    `&partnerCode=${payload.partnerCode}` +
    `&payType=${payload.payType || "qr"}` +
    `&requestId=${payload.requestId}` +
    `&responseTime=${payload.responseTime}` +
    `&resultCode=${payload.resultCode}` +
    `&transId=${payload.transId}`;
  return crypto.createHmac("sha256", getMomoSigningSecret()).update(raw).digest("hex");
}

function verifyMomoIpnSignature(body) {
  const received = String((body && body.signature) || "").trim().toLowerCase();
  if (!received) return false;
  const expected = signMomoIpnPayload(body).toLowerCase();
  try {
    const a = Buffer.from(received, "utf8");
    const b = Buffer.from(expected, "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch (e) {
    return false;
  }
}

function evaluateVoucher(voucherRow, subtotal, shippingFee) {
  if (!voucherRow || !voucherRow.is_active) {
    return { valid: false, message: "Mã giảm giá không tồn tại hoặc đã bị vô hiệu hóa." };
  }
  const now = Date.now();
  if (voucherRow.starts_at && new Date(voucherRow.starts_at).getTime() > now) {
    return { valid: false, message: "Mã giảm giá chưa đến thời gian áp dụng." };
  }
  if (voucherRow.ends_at && new Date(voucherRow.ends_at).getTime() < now) {
    return { valid: false, message: "Mã giảm giá đã hết hạn sử dụng." };
  }
  if (Number(voucherRow.used_count || 0) >= Number(voucherRow.usage_limit || 0)) {
    return { valid: false, message: "Mã giảm giá đã hết lượt sử dụng." };
  }
  const minOrder = Number(voucherRow.min_order_amount || 0);
  if (subtotal < minOrder) {
    return {
      valid: false,
      message: `Đơn hàng tối thiểu ${minOrder.toLocaleString("vi-VN")}₫ mới đủ điều kiện dùng mã ${voucherRow.code}.`
    };
  }

  let discountAmount = 0;
  const val = Number(voucherRow.discount_value || 0);
  const maxD = voucherRow.max_discount !== null && voucherRow.max_discount !== undefined ? Number(voucherRow.max_discount) : null;

  if (voucherRow.discount_type === "percent") {
    discountAmount = Math.round((subtotal * val) / 100);
    if (maxD !== null && discountAmount > maxD) discountAmount = maxD;
  } else if (voucherRow.discount_type === "fixed") {
    discountAmount = Math.min(subtotal, Math.round(val));
  } else if (voucherRow.discount_type === "freeship") {
    discountAmount = Math.min(shippingFee, Math.round(val || shippingFee));
  }

  return {
    valid: true,
    code: voucherRow.code,
    title: voucherRow.title,
    discountType: voucherRow.discount_type,
    discountAmount: Math.max(0, discountAmount)
  };
}

// Auth Middlewares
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
    const rows = await db.query("SELECT * FROM users WHERE id = ? AND status = 'active' LIMIT 1", [payload.id]);
    if (!rows || rows.length === 0) {
      req.tokenInvalid = true;
      return next();
    }
    req.user = rows[0];
  } catch (err) {
    console.error("[Auth] DB check error:", err.message);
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

// -----------------------------------------------------------------------------
// 3. HELPER MAPPERS (MYSQL ROW <-> FRONTEND DTO)
// -----------------------------------------------------------------------------
const SHIPPING_CARRIERS = {
  spx: "SPX Express (Shopee)",
  ghn: "GHN - Giao Hàng Nhanh",
  ghtk: "GHTK - Giao Hàng Tiết Kiệm",
  viettelpost: "Viettel Post",
  jt: "J&T Express",
  vnpost: "VNPost - Bưu điện Việt Nam",
  ninjavan: "Ninja Van",
  other: "Đơn vị vận chuyển khác"
};

function normalizeDateToIso(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const str = String(val);
  if (str.includes("T")) return str;
  return str.replace(" ", "T") + "+07:00";
}

function mapUserRow(u) {
  if (!u) return null;
  return {
    id: String(u.id),
    fullName: u.full_name || "",
    email: u.email || "",
    phone: u.phone || "",
    address: u.address || "",
    avatarUrl: u.avatar_url || "",
    role: u.role || "customer",
    status: u.status || "active",
    isEmailVerified: Boolean(u.is_email_verified),
    emailVerifiedAt: normalizeDateToIso(u.email_verified_at),
    lastLoginAt: normalizeDateToIso(u.last_login_at),
    loginCount: Number(u.login_count) || 0,
    createdAt: normalizeDateToIso(u.created_at),
    updatedAt: normalizeDateToIso(u.updated_at)
  };
}

function mapVariantRow(v) {
  return {
    id: String(v.id),
    productId: String(v.product_id),
    sku: v.sku || "",
    size: v.size || "M",
    colorName: v.color || "",
    colorCode: v.color_code || "#111111",
    price: Number(v.price) || 0,
    stock: Number(v.stock_quantity) || 0,
    imageUrl: v.image_url || ""
  };
}

function parseImagesJson(rawJson, fallbackThumb) {
  let images = [];
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (Array.isArray(parsed)) {
        images = parsed.filter((x) => typeof x === "string" && x.trim() !== "");
      }
    } catch (e) {}
  }
  if (images.length === 0 && fallbackThumb) {
    images = [fallbackThumb];
  }
  if (images.length === 0) {
    images = ["assets/images/error-404.svg"];
  }
  return images;
}

function mapProductRow(p, variants = []) {
  return {
    id: String(p.id),
    name: p.name || "",
    slug: p.slug || "",
    category: p.category_slug || "ao-thun",
    categoryName: p.category_name || "Áo thun",
    badge: p.badge || null,
    price: Number(p.base_price) || 0,
    originalPrice: p.original_price !== null && p.original_price !== undefined ? Number(p.original_price) : null,
    material: p.material || "100% Cotton định lượng cao",
    fit: p.fit || "Boxy Oversize",
    description: p.description || "",
    images: parseImagesJson(p.images_json, p.thumbnail_url),
    variants: variants.map(mapVariantRow),
    status: p.is_active ? "active" : "archived",
    rating: Number(p.rating) || 5.0,
    reviewCount: Number(p.review_count) || 0,
    createdAt: normalizeDateToIso(p.created_at),
    updatedAt: normalizeDateToIso(p.updated_at)
  };
}

function normalizePaymentMethod(pm) {
  if (pm === "bank_transfer") return "banking";
  if (pm === "vnpay" || pm === "momo") return "gateway";
  return pm || "cod";
}

function normalizePaymentStatus(ps) {
  if (ps === "unpaid") return "pending";
  return ps || "pending";
}

function normalizeOrderStatus(os) {
  if (os === "completed") return "delivered";
  return os || "pending";
}

function mapOrderRow(o, items = []) {
  return {
    id: o.order_code,
    dbId: Number(o.id),
    userId: o.user_id !== null && o.user_id !== undefined ? String(o.user_id) : null,
    customerInfo: {
      fullName: o.customer_name || o.user_full_name || "",
      email: o.customer_email || o.user_email || "",
      phone: o.customer_phone || o.user_phone || "",
      address: o.customer_address || o.shipping_address_snapshot || "",
      note: o.note || ""
    },
    items: items.map((it) => ({
      productId: it.product_id ? String(it.product_id) : "",
      variantId: it.variant_id ? String(it.variant_id) : "",
      name: it.product_name_snapshot || "",
      image: it.image_snapshot || "assets/images/error-404.svg",
      sku: it.sku_snapshot || "",
      size: it.size_snapshot || "",
      colorName: it.color_name_snapshot || "",
      price: Number(it.unit_price) || 0,
      quantity: Number(it.quantity) || 1,
      lineTotal: Number(it.line_total) || (Number(it.unit_price) || 0) * (Number(it.quantity) || 1)
    })),
    subtotal: Number(o.subtotal) || 0,
    shippingFee: Number(o.shipping_fee) || 0,
    voucherCode: o.voucher_code || null,
    discountAmount: Number(o.discount_amount) || 0,
    total: Number(o.total_amount) || 0,
    idempotencyKey: o.idempotency_key || null,
    paymentMethod: normalizePaymentMethod(o.payment_method),
    paymentProvider: o.payment_provider || (o.payment_method === "vnpay" || o.payment_method === "momo" ? o.payment_method : null),
    paymentRef: o.payment_ref || null,
    paymentStatus: normalizePaymentStatus(o.payment_status),
    orderStatus: normalizeOrderStatus(o.order_status),
    shippingCarrier: o.shipping_carrier || "",
    shippingCarrierName:
      o.shipping_carrier_name || (o.shipping_carrier ? SHIPPING_CARRIERS[o.shipping_carrier] || o.shipping_carrier : ""),
    trackingCode: o.tracking_code || "",
    trackingUpdatedAt: normalizeDateToIso(o.tracking_updated_at),
    restocked: Boolean(o.restocked),
    cancelReason: o.cancel_reason || "",
    createdAt: normalizeDateToIso(o.created_at),
    updatedAt: normalizeDateToIso(o.updated_at)
  };
}

function mapReviewRow(r) {
  let dateLabel = "";
  try {
    const d = new Date(normalizeDateToIso(r.created_at));
    if (!isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const yyyy = d.getFullYear();
      dateLabel = `${dd}/${mm}/${yyyy}`;
    }
  } catch (e) {}
  return {
    id: String(r.id),
    productId: String(r.product_id),
    userId: r.user_id ? String(r.user_id) : null,
    author: r.author_name || "Khách hàng",
    rating: Number(r.rating) || 5,
    fitSpec: r.fit_spec || "",
    fitFeel: r.fit_feel || "Chuẩn form Oversize",
    date: dateLabel,
    comment: r.comment || "",
    createdAt: normalizeDateToIso(r.created_at)
  };
}

function slugifyVietnamese(str) {
  return String(str || "san-pham")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "san-pham";
}

function isValidVietnamesePhone(phone) {
  const cleaned = String(phone || "").replace(/[\s.-]/g, "").trim();
  return !cleaned || /^(0|\+84)[0-9]{9,10}$/.test(cleaned);
}

async function fetchAllProductsWithVariants(connOrDb = db) {
  const products = await connOrDb.query(
    `SELECT p.*, c.name AS category_name, c.slug AS category_slug
     FROM products p
     LEFT JOIN categories c ON p.category_id = c.id
     ORDER BY p.created_at DESC, p.id DESC`
  );
  const variants = await connOrDb.query("SELECT * FROM product_variants ORDER BY id ASC");
  const byProd = {};
  variants.forEach((v) => {
    if (!byProd[v.product_id]) byProd[v.product_id] = [];
    byProd[v.product_id].push(v);
  });
  return products.map((p) => mapProductRow(p, byProd[p.id] || []));
}

async function fetchProductById(productId, connOrDb = db) {
  const rows = await connOrDb.query(
    `SELECT p.*, c.name AS category_name, c.slug AS category_slug
     FROM products p
     LEFT JOIN categories c ON p.category_id = c.id
     WHERE p.id = ? LIMIT 1`,
    [productId]
  );
  if (!rows || rows.length === 0) return null;
  const variants = await connOrDb.query("SELECT * FROM product_variants WHERE product_id = ? ORDER BY id ASC", [productId]);
  return mapProductRow(rows[0], variants);
}

async function fetchOrdersForUser(user) {
  const isAdmin = user && user.role === "admin";
  const sql = isAdmin
    ? `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
       FROM orders o
       LEFT JOIN users u ON o.user_id = u.id
       ORDER BY o.created_at DESC, o.id DESC`
    : `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
       FROM orders o
       LEFT JOIN users u ON o.user_id = u.id
       WHERE o.user_id = ?
       ORDER BY o.created_at DESC, o.id DESC`;

  const orders = isAdmin ? await db.query(sql) : await db.query(sql, [user.id]);
  if (!orders || orders.length === 0) return [];

  const orderIds = orders.map((o) => o.id);
  const placeholders = orderIds.map(() => "?").join(",");
  const items = await db.query(
    `SELECT * FROM order_items WHERE order_id IN (${placeholders}) ORDER BY id ASC`,
    orderIds
  );
  const itemsByOrder = {};
  items.forEach((it) => {
    if (!itemsByOrder[it.order_id]) itemsByOrder[it.order_id] = [];
    itemsByOrder[it.order_id].push(it);
  });
  return orders.map((o) => mapOrderRow(o, itemsByOrder[o.id] || []));
}

async function fetchOrderByIdentifier(identifier, connOrDb = db) {
  const isNumeric = /^\d+$/.test(String(identifier));
  const sql = isNumeric
    ? `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
       FROM orders o LEFT JOIN users u ON o.user_id = u.id
       WHERE o.id = ? OR o.order_code = ? LIMIT 1`
    : `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
       FROM orders o LEFT JOIN users u ON o.user_id = u.id
       WHERE o.order_code = ? LIMIT 1`;

  const params = isNumeric ? [Number(identifier), String(identifier)] : [String(identifier)];
  const rows = await connOrDb.query(sql, params);
  if (!rows || rows.length === 0) return null;
  const orderRow = rows[0];
  const items = await connOrDb.query("SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC", [orderRow.id]);
  return { row: orderRow, items, dto: mapOrderRow(orderRow, items) };
}

async function fetchUserCartRaw(userId, connOrDb = db) {
  const rows = await connOrDb.query(
    `SELECT ci.variant_id, ci.quantity, ci.added_at, pv.product_id
     FROM cart_items ci
     INNER JOIN product_variants pv ON ci.variant_id = pv.id
     WHERE ci.user_id = ?
     ORDER BY ci.added_at DESC, ci.id DESC`,
    [userId]
  );
  return rows.map((r) => ({
    productId: String(r.product_id),
    variantId: String(r.variant_id),
    quantity: Number(r.quantity) || 1,
    addedAt: normalizeDateToIso(r.added_at)
  }));
}

async function fetchUserWishlistIds(userId, connOrDb = db) {
  const rows = await connOrDb.query(
    "SELECT product_id FROM wishlists WHERE user_id = ? ORDER BY created_at DESC, id DESC",
    [userId]
  );
  return rows.map((r) => String(r.product_id));
}

function sendServerError(res, context, err) {
  console.error(`[API Error - ${context}]`, err);
  return res.status(500).json({ status: "error", message: "Hệ thống đang bận hoặc gặp sự cố kỹ thuật. Vui lòng thử lại sau." });
}

// -----------------------------------------------------------------------------
// 4. HEALTH CHECK, STATS & BOOTSTRAP HYDRATION ENDPOINTS
// -----------------------------------------------------------------------------
app.get("/api/health", async (req, res) => {
  const result = await db.testConnection();
  if (result.connected) {
    res.json({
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
  } else {
    res.status(503).json({
      status: "error",
      message: "Chưa thể kết nối tới MySQL. Vui lòng kiểm tra dịch vụ MySQL đang chạy trên máy (XAMPP / MySQL Service) và cổng 3306.",
      details: result
    });
  }
});

app.get("/api/stats", async (req, res) => {
  try {
    const stats = await db.getTableStats();
    res.json({ status: "ok", stats });
  } catch (err) {
    sendServerError(res, "GET /api/stats", err);
  }
});

app.get("/api/bootstrap", attachOptionalAuth, async (req, res) => {
  try {
    await ensureCmsReady();
    const categories = await db.query("SELECT id, name, slug, description, image_url FROM categories ORDER BY id ASC");
    const products = await fetchAllProductsWithVariants();

    const reviewRows = await db.query("SELECT * FROM product_reviews ORDER BY created_at DESC, id DESC");
    const reviewsMap = {};
    reviewRows.forEach((r) => {
      const pid = String(r.product_id);
      if (!reviewsMap[pid]) reviewsMap[pid] = [];
      reviewsMap[pid].push(mapReviewRow(r));
    });

    const isAdmin = Boolean(req.user && req.user.role === "admin");
    const bannerRows = await db.query(
      isAdmin
        ? "SELECT * FROM cms_banners ORDER BY position ASC, sort_order ASC, id DESC"
        : "SELECT * FROM cms_banners WHERE is_active = 1 ORDER BY position ASC, sort_order ASC, id DESC"
    );

    let activeFlashSales = [];
    try {
      const fsRows = await db.query(
        `SELECT fs.*, p.name AS product_name, p.base_price, p.thumbnail_url, p.images_json
         FROM flash_sales fs
         INNER JOIN products p ON p.id = fs.product_id AND p.is_active = 1
         WHERE fs.is_active = 1 AND fs.starts_at <= NOW() AND fs.ends_at >= NOW()
         ORDER BY fs.ends_at ASC, fs.id ASC`
      );
      activeFlashSales = fsRows.map(mapFlashSaleRow);
    } catch (fsErr) {}

    let homeShowcases = { new_arrivals: [], best_sellers: [] };
    try {
      const hsRows = await db.query(
        `SELECT hs.*, p.name AS product_name, p.base_price, p.original_price, p.badge, p.thumbnail_url, p.images_json
         FROM home_showcases hs
         INNER JOIN products p ON p.id = hs.product_id AND p.is_active = 1
         WHERE hs.is_active = 1
         ORDER BY hs.sort_order ASC, hs.id ASC`
      );
      hsRows.forEach((r) => {
        const mapped = mapHomeShowcaseRow(r);
        if (mapped.section === "new_arrivals") homeShowcases.new_arrivals.push(mapped);
        else if (mapped.section === "best_sellers") homeShowcases.best_sellers.push(mapped);
      });
    } catch (hsErr) {}

    let currentUser = null;
    let cart = [];
    let wishlist = [];
    let orders = null;
    let users = null;

    if (req.user) {
      currentUser = mapUserRow(req.user);
      cart = await fetchUserCartRaw(req.user.id);
      wishlist = await fetchUserWishlistIds(req.user.id);
      orders = await fetchOrdersForUser(req.user);

      if (isAdmin) {
        const userRows = await db.query(
          `SELECT id, full_name, email, phone, address, avatar_url, role, status,
                  is_email_verified, email_verified_at, last_login_at, login_count, created_at, updated_at
           FROM users ORDER BY created_at DESC, id ASC`
        );
        users = userRows.map(mapUserRow);
      } else {
        users = [currentUser];
      }
    }

    res.json({
      status: "ok",
      tokenInvalid: req.tokenInvalid,
      categories: categories.map((c) => ({
        id: String(c.id),
        name: c.name,
        slug: c.slug,
        description: c.description || "",
        imageUrl: c.image_url || ""
      })),
      products,
      reviews: reviewsMap,
      cmsBanners: bannerRows.map(mapBannerRow),
      flashSales: activeFlashSales,
      homeShowcases,
      currentUser,
      cart,
      wishlist,
      orders,
      users
    });
  } catch (err) {
    sendServerError(res, "GET /api/bootstrap", err);
  }
});

// -----------------------------------------------------------------------------
// 5. AUTHENTICATION & USERS ENDPOINTS
// -----------------------------------------------------------------------------
app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ status: "error", message: "Vui lòng nhập đầy đủ Email và Mật khẩu!" });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const rlKey = `login:${req.ip}:${normalizedEmail}`;
  if (!checkRateLimit(rlKey, 10, 15 * 60 * 1000)) {
    return res.status(429).json({
      status: "error",
      rateLimited: true,
      message: "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại."
    });
  }

  try {
    const users = await db.query("SELECT * FROM users WHERE email = ? LIMIT 1", [normalizedEmail]);
    if (!users || users.length === 0) {
      return res.status(401).json({ status: "error", message: "Email hoặc mật khẩu không chính xác!" });
    }

    const user = users[0];
    if (user.status === "banned") {
      return res.status(403).json({ status: "error", message: "Tài khoản này đã bị tạm khóa." });
    }

    if (!verifyPasswordScrypt(password, user.password_hash)) {
      return res.status(401).json({ status: "error", message: "Email hoặc mật khẩu không chính xác!" });
    }

    clearRateLimit(rlKey);
    await db.query("UPDATE users SET last_login_at = NOW(), login_count = login_count + 1 WHERE id = ?", [user.id]);
    const refreshed = await db.query("SELECT * FROM users WHERE id = ? LIMIT 1", [user.id]);

    const safeUser = mapUserRow(refreshed[0] || user);
    const token = signToken(refreshed[0] || user);

    return res.json({
      status: "ok",
      message: "Đăng nhập thành công!",
      user: safeUser,
      token
    });
  } catch (err) {
    sendServerError(res, "POST /api/auth/login", err);
  }
});

function buildRegisterOtpHtml({ fullName, otpCode, expiresInMinutes }) {
  const safeName = String(fullName || "Quý khách")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return [
    '<div style="font-family: Arial, Helvetica, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e5e5e5; padding: 32px; background: #ffffff; color: #111111;">',
    '  <div style="border-bottom: 2px solid #111111; padding-bottom: 16px; margin-bottom: 24px;">',
    '    <h2 style="margin: 0; font-size: 22px; font-weight: 900; letter-spacing: 1.5px; text-transform: uppercase; color: #111111;">HK STORE</h2>',
    '    <p style="margin: 4px 0 0; color: #1b6e32; font-size: 12px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase;">Xác thực Gmail đăng ký tài khoản</p>',
    '  </div>',
    '  <p style="font-size: 15px; line-height: 1.6; margin: 0 0 12px;">Xin chào <strong>' + safeName + '</strong>,</p>',
    '  <p style="font-size: 15px; line-height: 1.6; margin: 0 0 20px;">Vui lòng nhập mã xác thực OTP gồm 6 chữ số dưới đây để hoàn tất đăng ký tài khoản tại HK Store:</p>',
    '  <div style="margin: 24px 0; padding: 20px; background: #f7f7f5; border: 2px dashed #111111; text-align: center; border-radius: 4px;">',
    '    <span style="font-size: 34px; font-weight: 900; letter-spacing: 10px; color: #111111; font-family: monospace;">' + otpCode + '</span>',
    '  </div>',
    '  <p style="font-size: 13px; color: #555555; line-height: 1.6; margin: 0 0 24px;">',
    '    Mã xác thực có hiệu lực trong <strong>' + expiresInMinutes + ' phút</strong>. Không chia sẻ mã này cho bất kỳ ai.',
    '  </p>',
    '  <div style="border-top: 1px solid #eeeeee; padding-top: 16px; font-size: 12px; color: #888888;">',
    '    HK Store Streetwear · 126 Thanh Vinh 10, Hoà Khánh Bắc, Đà Nẵng · Hotline: 0965 811 846',
    '  </div>',
    '</div>'
  ].join("");
}

app.post("/api/auth/register/request-otp", async (req, res) => {
  const { fullName, email } = req.body || {};
  const cleanName = String(fullName || "").trim();
  const normalizedEmail = String(email || "").trim().toLowerCase();

  if (cleanName.length < 2) {
    return res.status(400).json({ status: "error", field: "name", message: "Vui lòng nhập họ và tên (tối thiểu 2 ký tự)." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ status: "error", field: "email", message: "Định dạng email chưa hợp lệ." });
  }

  const rlKey = `reg_otp:${req.ip}:${normalizedEmail}`;
  if (!checkRateLimit(rlKey, 5, 15 * 60 * 1000)) {
    return res.status(429).json({
      status: "error",
      message: "Bạn đã yêu cầu gửi mã OTP quá nhiều lần. Vui lòng đợi 15 phút."
    });
  }

  try {
    const existing = await db.query("SELECT id FROM users WHERE email = ? LIMIT 1", [normalizedEmail]);
    if (existing && existing.length > 0) {
      return res.status(409).json({
        status: "error",
        field: "email",
        message: "Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác."
      });
    }

    const otpCode = generateNumericOtp();
    registerOtpStore.set(normalizedEmail, {
      codeHash: hashOtp(otpCode, normalizedEmail, "register"),
      expiresAt: Date.now() + RESET_OTP_TTL_MS,
      attempts: 0
    });

    const sent = await mailTransport.sendMail({
      toEmail: normalizedEmail,
      toName: cleanName || "Quý khách",
      subject: `[${otpCode}] Mã xác thực đăng ký tài khoản HK Store`,
      htmlBody: buildRegisterOtpHtml({ fullName: cleanName, otpCode, expiresInMinutes: 5 })
    });

    if (!sent) {
      registerOtpStore.delete(normalizedEmail);
      return res.status(502).json({
        status: "error",
        message: "Không thể gửi mã OTP về Gmail lúc này. Vui lòng thử lại sau."
      });
    }

    return res.json({
      status: "ok",
      expiresInMinutes: 5,
      message: `Mã OTP 6 chữ số đã được gửi tới Gmail ${normalizedEmail}. Vui lòng kiểm tra hộp thư (kể cả Thư rác/Spam).`
    });
  } catch (err) {
    sendServerError(res, "POST /api/auth/register/request-otp", err);
  }
});

app.post("/api/auth/register", async (req, res) => {
  const rlKey = `register:${req.ip}`;
  if (!checkRateLimit(rlKey, 10, 15 * 60 * 1000)) {
    return res.status(429).json({
      status: "error",
      message: "Hệ thống ghi nhận quá nhiều yêu cầu đăng ký. Vui lòng thử lại sau ít phút."
    });
  }

  const { fullName, email, password, phone, address, otp } = req.body || {};
  const cleanName = String(fullName || "").trim();
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const cleanPhone = String(phone || "").replace(/[\s.-]/g, "").trim();
  const cleanAddress = String(address || "").trim();
  const cleanOtp = String(otp || "").trim();

  if (cleanName.length < 2) {
    return res.status(400).json({ status: "error", field: "name", message: "Vui lòng nhập họ và tên (tối thiểu 2 ký tự)." });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ status: "error", field: "email", message: "Định dạng email chưa hợp lệ." });
  }
  if (!password || String(password).length < 8) {
    return res.status(400).json({ status: "error", field: "password", message: "Mật khẩu phải có tối thiểu 8 ký tự." });
  }
  if (cleanPhone && !isValidVietnamesePhone(cleanPhone)) {
    return res.status(400).json({ status: "error", field: "phone", message: "Số điện thoại chưa hợp lệ." });
  }
  if (!/^\d{6}$/.test(cleanOtp)) {
    return res.status(400).json({
      status: "error",
      field: "otp",
      message: "Vui lòng nhập mã xác thực OTP gồm 6 chữ số đã gửi về Gmail."
    });
  }

  const otpEntry = registerOtpStore.get(normalizedEmail);
  if (!otpEntry) {
    return res.status(400).json({
      status: "error",
      field: "otp",
      message: "Chưa có mã OTP hợp lệ cho email này. Vui lòng yêu cầu gửi mã OTP mới."
    });
  }
  if (Date.now() > otpEntry.expiresAt) {
    registerOtpStore.delete(normalizedEmail);
    return res.status(400).json({
      status: "error",
      field: "otp",
      expired: true,
      message: "Mã OTP đã hết hiệu lực (quá 5 phút). Vui lòng bấm 'Gửi lại mã'."
    });
  }
  if (otpEntry.attempts >= MAX_RESET_OTP_ATTEMPTS) {
    registerOtpStore.delete(normalizedEmail);
    return res.status(400).json({
      status: "error",
      field: "otp",
      message: "Bạn đã nhập sai mã OTP quá 5 lần. Vui lòng yêu cầu mã mới."
    });
  }
  if (!verifyOtpHash(cleanOtp, normalizedEmail, otpEntry.codeHash, "register")) {
    otpEntry.attempts += 1;
    const remaining = MAX_RESET_OTP_ATTEMPTS - otpEntry.attempts;
    return res.status(400).json({
      status: "error",
      field: "otp",
      message:
        remaining > 0
          ? `Mã OTP không chính xác. Bạn còn ${remaining} lần thử.`
          : "Bạn đã nhập sai mã OTP quá 5 lần. Vui lòng yêu cầu mã mới."
    });
  }

  try {
    const existing = await db.query("SELECT id FROM users WHERE email = ? LIMIT 1", [normalizedEmail]);
    if (existing && existing.length > 0) {
      return res.status(409).json({
        status: "error",
        field: "email",
        message: "Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác."
      });
    }

    const passwordHash = hashPasswordScrypt(password);
    const verifiedFlag = 1;

    const createdUser = await db.withTransaction(async (conn) => {
      const [insertRes] = await conn.query(
        `INSERT INTO users (full_name, email, password_hash, phone, address, role, status, is_email_verified, email_verified_at, last_login_at, login_count)
         VALUES (?, ?, ?, ?, ?, 'customer', 'active', ?, NOW(), NOW(), 1)`,
        [cleanName, normalizedEmail, passwordHash, cleanPhone || null, cleanAddress, verifiedFlag]
      );
      const userId = insertRes.insertId;

      if (cleanAddress) {
        await conn.query(
          `INSERT INTO user_addresses (user_id, receiver_name, receiver_phone, street_address, ward, district, city, is_default)
           VALUES (?, ?, ?, ?, '', '', '', 1)`,
          [userId, cleanName, cleanPhone || "Chưa cập nhật", cleanAddress]
        );
      }

      const [rows] = await conn.query("SELECT * FROM users WHERE id = ? LIMIT 1", [userId]);
      return rows[0];
    });

    registerOtpStore.delete(normalizedEmail);
    const safeUser = mapUserRow(createdUser);
    const token = signToken(createdUser);

    res.status(201).json({
      status: "ok",
      message: "Đăng ký tài khoản thành công!",
      user: safeUser,
      token
    });
  } catch (err) {
    sendServerError(res, "POST /api/auth/register", err);
  }
});

app.get("/api/auth/me", attachOptionalAuth, requireAuth, (req, res) => {
  res.json({ status: "ok", user: mapUserRow(req.user) });
});

function buildResetPasswordHtml({ fullName, otpCode, expiresInMinutes }) {
  const safeName = String(fullName || "Quý khách")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return [
    '<div style="font-family: Arial, Helvetica, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e5e5e5; padding: 32px; background: #ffffff; color: #111111;">',
    '  <div style="border-bottom: 2px solid #111111; padding-bottom: 16px; margin-bottom: 24px;">',
    '    <h2 style="margin: 0; font-size: 22px; font-weight: 900; letter-spacing: 1.5px; text-transform: uppercase; color: #111111;">HK STORE</h2>',
    '    <p style="margin: 4px 0 0; color: #c83e2b; font-size: 12px; font-weight: 700; letter-spacing: 0.5px; text-transform: uppercase;">Khôi phục mật khẩu tài khoản</p>',
    '  </div>',
    '  <p style="font-size: 15px; line-height: 1.6; margin: 0 0 12px;">Xin chào <strong>' + safeName + '</strong>,</p>',
    '  <p style="font-size: 15px; line-height: 1.6; margin: 0 0 20px;">Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản HK Store của bạn. Vui lòng nhập mã xác minh gồm 6 chữ số dưới đây:</p>',
    '  <div style="margin: 24px 0; padding: 20px; background: #f7f7f5; border: 2px dashed #111111; text-align: center; border-radius: 4px;">',
    '    <span style="font-size: 34px; font-weight: 900; letter-spacing: 10px; color: #111111; font-family: monospace;">' + otpCode + '</span>',
    '  </div>',
    '  <p style="font-size: 13px; color: #555555; line-height: 1.6; margin: 0 0 24px;">',
    '    Mã xác minh có hiệu lực trong <strong>' + expiresInMinutes + ' phút</strong>. Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này và không chia sẻ mã cho bất kỳ ai.',
    '  </p>',
    '  <div style="border-top: 1px solid #eeeeee; padding-top: 16px; font-size: 12px; color: #888888;">',
    '    HK Store Streetwear · 126 Thanh Vinh 10, Hoà Khánh Bắc, Đà Nẵng · Hotline: 0965 811 846',
    '  </div>',
    '</div>'
  ].join("");
}

/**
 * Yêu cầu gửi mã xác minh 6 chữ số về Gmail để đặt lại mật khẩu
 */
app.post("/api/auth/forgot-password/request", async (req, res) => {
  const { email } = req.body || {};
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ status: "error", message: "Vui lòng nhập địa chỉ Gmail hợp lệ." });
  }

  const rlKey = `forgot_req:${req.ip}:${normalizedEmail}`;
  if (!checkRateLimit(rlKey, 5, 15 * 60 * 1000)) {
    return res.status(429).json({
      status: "error",
      message: "Bạn đã yêu cầu gửi mã xác minh quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại."
    });
  }

  try {
    const users = await db.query("SELECT id, full_name, email, status FROM users WHERE email = ? LIMIT 1", [normalizedEmail]);
    if (!users || users.length === 0) {
      return res.status(404).json({
        status: "error",
        message: "Email này chưa được đăng ký tài khoản tại HK Store."
      });
    }

    const user = users[0];
    if (user.status === "banned") {
      return res.status(403).json({ status: "error", message: "Tài khoản này đang bị tạm khóa." });
    }

    const otpCode = generateNumericOtp();
    const codeHash = hashOtp(otpCode, normalizedEmail, "reset");
    passwordResetStore.set(normalizedEmail, {
      codeHash,
      expiresAt: Date.now() + RESET_OTP_TTL_MS,
      attempts: 0
    });

    const subject = `[${otpCode}] Mã xác minh đặt lại mật khẩu HK Store`;
    const htmlBody = buildResetPasswordHtml({
      fullName: user.full_name,
      otpCode,
      expiresInMinutes: 5
    });

    const sent = await mailTransport.sendMail({
      toEmail: normalizedEmail,
      toName: user.full_name || "Quý khách",
      subject,
      htmlBody
    });

    if (!sent) {
      passwordResetStore.delete(normalizedEmail);
      return res.status(502).json({
        status: "error",
        message: "Không thể gửi email xác minh lúc này. Vui lòng thử lại sau."
      });
    }

    return res.json({
      status: "ok",
      expiresInMinutes: 5,
      message: `Mã xác minh 6 chữ số đã được gửi về Gmail ${normalizedEmail}. Vui lòng kiểm tra hộp thư (kể cả mục Thư rác/Spam).`
    });
  } catch (err) {
    sendServerError(res, "POST /api/auth/forgot-password/request", err);
  }
});

/**
 * Xác minh mã OTP và cập nhật mật khẩu mới trực tiếp vào MySQL
 */
app.post("/api/auth/forgot-password/reset", async (req, res) => {
  const { email, otp, newPassword } = req.body || {};
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const cleanOtp = String(otp || "").trim();
  const cleanPass = String(newPassword || "");

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return res.status(400).json({ status: "error", message: "Email không hợp lệ." });
  }
  if (!/^\d{6}$/.test(cleanOtp)) {
    return res.status(400).json({ status: "error", message: "Vui lòng nhập đầy đủ mã xác minh gồm 6 chữ số." });
  }
  if (cleanPass.length < 8) {
    return res.status(400).json({ status: "error", message: "Mật khẩu mới phải có tối thiểu 8 ký tự." });
  }

  const rlKey = `forgot_reset:${req.ip}:${normalizedEmail}`;
  if (!checkRateLimit(rlKey, 10, 15 * 60 * 1000)) {
    return res.status(429).json({
      status: "error",
      message: "Bạn đã thử xác minh quá nhiều lần. Vui lòng đợi ít phút."
    });
  }

  const entry = passwordResetStore.get(normalizedEmail);
  if (!entry) {
    return res.status(400).json({
      status: "error",
      message: "Chưa có yêu cầu đặt lại mật khẩu hoặc mã đã được sử dụng. Vui lòng yêu cầu gửi lại mã mới."
    });
  }
  if (Date.now() > entry.expiresAt) {
    passwordResetStore.delete(normalizedEmail);
    return res.status(400).json({
      status: "error",
      expired: true,
      message: "Mã xác minh đã hết hiệu lực (quá 5 phút). Vui lòng bấm 'Gửi lại mã'."
    });
  }
  if (entry.attempts >= MAX_RESET_OTP_ATTEMPTS) {
    passwordResetStore.delete(normalizedEmail);
    return res.status(400).json({
      status: "error",
      message: "Bạn đã nhập sai mã quá 5 lần. Vui lòng yêu cầu gửi lại mã xác minh mới."
    });
  }

  const isMatch = verifyOtpHash(cleanOtp, normalizedEmail, entry.codeHash, "reset");
  if (!isMatch) {
    entry.attempts += 1;
    const remaining = MAX_RESET_OTP_ATTEMPTS - entry.attempts;
    return res.status(400).json({
      status: "error",
      message:
        remaining > 0
          ? `Mã xác minh không chính xác. Bạn còn ${remaining} lần thử.`
          : "Bạn đã nhập sai mã quá 5 lần. Vui lòng bấm 'Gửi lại mã' mới."
    });
  }

  try {
    const newHash = hashPasswordScrypt(cleanPass);
    const result = await db.query("UPDATE users SET password_hash = ?, updated_at = NOW() WHERE email = ?", [
      newHash,
      normalizedEmail
    ]);
    if (!result || result.affectedRows === 0) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy tài khoản tương ứng." });
    }

    passwordResetStore.delete(normalizedEmail);
    clearRateLimit(`login:${req.ip}:${normalizedEmail}`);

    return res.json({
      status: "ok",
      message: "Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới ngay bây giờ."
    });
  } catch (err) {
    sendServerError(res, "POST /api/auth/forgot-password/reset", err);
  }
});

app.put("/api/auth/profile", attachOptionalAuth, requireAuth, async (req, res) => {
  const { fullName, phone, address } = req.body || {};
  const cleanName = fullName !== undefined ? String(fullName).trim() : req.user.full_name;
  const cleanPhone = phone !== undefined ? String(phone).replace(/[\s.-]/g, "").trim() : req.user.phone || "";
  const cleanAddress = address !== undefined ? String(address).trim() : req.user.address || "";

  if (cleanName.length < 2) {
    return res.status(400).json({ status: "error", field: "name", message: "Họ và tên phải có tối thiểu 2 ký tự." });
  }
  if (cleanPhone && !isValidVietnamesePhone(cleanPhone)) {
    return res.status(400).json({ status: "error", field: "phone", message: "Số điện thoại chưa hợp lệ." });
  }

  try {
    const updatedUser = await db.withTransaction(async (conn) => {
      await conn.query(
        "UPDATE users SET full_name = ?, phone = ?, address = ?, updated_at = NOW() WHERE id = ?",
        [cleanName, cleanPhone || null, cleanAddress, req.user.id]
      );

      if (cleanAddress) {
        const [addrRows] = await conn.query(
          "SELECT id FROM user_addresses WHERE user_id = ? AND is_default = 1 LIMIT 1",
          [req.user.id]
        );
        if (addrRows.length > 0) {
          await conn.query(
            "UPDATE user_addresses SET receiver_name = ?, receiver_phone = ?, street_address = ? WHERE id = ?",
            [cleanName, cleanPhone || "Chưa cập nhật", cleanAddress, addrRows[0].id]
          );
        } else {
          await conn.query(
            "INSERT INTO user_addresses (user_id, receiver_name, receiver_phone, street_address, ward, district, city, is_default) VALUES (?, ?, ?, ?, '', '', '', 1)",
            [req.user.id, cleanName, cleanPhone || "Chưa cập nhật", cleanAddress]
          );
        }
      }

      const [rows] = await conn.query("SELECT * FROM users WHERE id = ? LIMIT 1", [req.user.id]);
      return rows[0];
    });

    res.json({ status: "ok", user: mapUserRow(updatedUser) });
  } catch (err) {
    sendServerError(res, "PUT /api/auth/profile", err);
  }
});

app.get("/api/users", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    const rows = await db.query(
      `SELECT id, full_name, email, phone, address, avatar_url, role, status,
              is_email_verified, email_verified_at, last_login_at, login_count, created_at, updated_at
       FROM users
       ORDER BY created_at DESC, id ASC`
    );
    res.json({ status: "ok", users: rows.map(mapUserRow) });
  } catch (err) {
    sendServerError(res, "GET /api/users", err);
  }
});

app.delete("/api/users/:id", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  const targetId = Number(req.params.id);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    return res.status(400).json({ status: "error", message: "Mã người dùng không hợp lệ." });
  }
  if (targetId === Number(req.user.id)) {
    return res.status(400).json({ status: "error", message: "Không thể tự xóa tài khoản Quản trị viên đang đăng nhập." });
  }

  try {
    const rows = await db.query("SELECT id, role FROM users WHERE id = ? LIMIT 1", [targetId]);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy người dùng này." });
    }
    if (rows[0].role === "admin") {
      return res.status(400).json({ status: "error", message: "Không thể xóa tài khoản Quản trị viên (Admin)." });
    }

    await db.query("DELETE FROM users WHERE id = ?", [targetId]);
    res.json({ status: "ok", message: "Đã xóa dữ liệu người dùng thành công." });
  } catch (err) {
    sendServerError(res, "DELETE /api/users/:id", err);
  }
});

// -----------------------------------------------------------------------------
// 6. CATEGORIES & PRODUCTS & VARIANTS ENDPOINTS
// -----------------------------------------------------------------------------
app.get("/api/categories", async (req, res) => {
  try {
    await ensureCmsReady();
    const rows = await db.query("SELECT id, name, slug, description, image_url FROM categories ORDER BY id ASC");
    res.json({
      status: "ok",
      categories: rows.map((c) => ({
        id: String(c.id),
        name: c.name,
        slug: c.slug,
        description: c.description || "",
        imageUrl: c.image_url || ""
      }))
    });
  } catch (err) {
    sendServerError(res, "GET /api/categories", err);
  }
});

app.put("/api/categories/:slug/image", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const slug = String(req.params.slug || "").trim();
    const imageUrl = String((req.body && req.body.imageUrl) || "").trim();
    if (!slug) {
      return res.status(400).json({ status: "error", message: "Thiếu mã danh mục." });
    }
    if (!imageUrl) {
      return res.status(400).json({ status: "error", message: "Vui lòng chọn hoặc nhập ảnh cho Bộ sưu tập." });
    }

    const existing = await db.query("SELECT id, name, slug FROM categories WHERE slug = ? LIMIT 1", [slug]);
    if (!existing.length) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy danh mục Bộ sưu tập." });
    }

    await db.query("UPDATE categories SET image_url = ? WHERE slug = ?", [imageUrl, slug]);
    const [updated] = await db.query("SELECT id, name, slug, description, image_url FROM categories WHERE slug = ? LIMIT 1", [slug]);
    res.json({
      status: "ok",
      category: {
        id: String(updated.id),
        name: updated.name,
        slug: updated.slug,
        description: updated.description || "",
        imageUrl: updated.image_url || ""
      }
    });
  } catch (err) {
    sendServerError(res, "PUT /api/categories/:slug/image", err);
  }
});

app.get("/api/products", async (req, res) => {
  try {
    const result = await fetchAllProductsWithVariants();
    res.json({ status: "ok", products: result });
  } catch (err) {
    sendServerError(res, "GET /api/products", err);
  }
});

app.get("/api/products/:identifier", async (req, res) => {
  const { identifier } = req.params;
  try {
    const isId = /^\d+$/.test(identifier);
    const sql = isId
      ? "SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ?"
      : "SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.slug = ?";

    const rows = await db.query(sql, [identifier]);
    if (rows.length === 0) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy sản phẩm!" });
    }

    const variants = await db.query("SELECT * FROM product_variants WHERE product_id = ? ORDER BY id ASC", [rows[0].id]);
    res.json({ status: "ok", product: mapProductRow(rows[0], variants) });
  } catch (err) {
    sendServerError(res, "GET /api/products/:identifier", err);
  }
});

async function resolveCategoryId(conn, categorySlug, categoryName) {
  const slug = String(categorySlug || "ao-thun").trim().toLowerCase();
  const [rows] = await conn.query("SELECT id FROM categories WHERE slug = ? LIMIT 1", [slug]);
  if (rows && rows.length > 0) return rows[0].id;
  const [inserted] = await conn.query(
    "INSERT INTO categories (name, slug) VALUES (?, ?)",
    [categoryName || slug, slug]
  );
  return inserted.insertId;
}

function validateProductPayload(body) {
  const name = String(body.name || "").trim();
  if (!name) return { error: "Tên sản phẩm không được để trống." };

  const price = Number(body.price);
  if (isNaN(price) || price < 0) return { error: "Giá bán phải là số nguyên không âm." };

  let originalPrice = null;
  if (body.originalPrice !== null && body.originalPrice !== "" && body.originalPrice !== undefined) {
    originalPrice = Number(body.originalPrice);
    if (isNaN(originalPrice) || originalPrice < price) {
      return { error: "Giá gốc (nếu có) không được thấp hơn giá bán." };
    }
  }

  const variants = Array.isArray(body.variants) ? body.variants : [];
  if (variants.length === 0) {
    return { error: "Sản phẩm phải có ít nhất một biến thể (size, màu, tồn kho)." };
  }

  const pairSet = new Set();
  for (const v of variants) {
    if (!v.size || !v.colorName) {
      return { error: "Biến thể phải có đầy đủ Size và Màu sắc." };
    }
    const key = `${String(v.size).trim().toLowerCase()}__${String(v.colorName).trim().toLowerCase()}`;
    if (pairSet.has(key)) {
      return { error: `Trùng lặp biến thể cùng Size (${v.size}) và Màu (${v.colorName})!` };
    }
    pairSet.add(key);

    const stock = Number(v.stock);
    if (isNaN(stock) || stock < 0 || !Number.isInteger(stock)) {
      return { error: "Tồn kho biến thể phải là số nguyên không âm." };
    }
  }

  return { name, price, originalPrice, variants };
}

async function generateUniqueProductSlug(conn, name, excludeId = null) {
  const baseSlug = slugifyVietnamese(name);
  let candidate = baseSlug;
  let suffix = 1;
  while (true) {
    const [rows] = excludeId
      ? await conn.query("SELECT id FROM products WHERE slug = ? AND id <> ? LIMIT 1", [candidate, excludeId])
      : await conn.query("SELECT id FROM products WHERE slug = ? LIMIT 1", [candidate]);
    if (rows.length === 0) return candidate;
    suffix++;
    candidate = `${baseSlug}-${suffix}`;
  }
}

function buildAutoSku(productId, size, colorName, idx) {
  const sPart = slugifyVietnamese(size).toUpperCase().slice(0, 6) || "SIZE";
  const cPart = slugifyVietnamese(colorName).toUpperCase().slice(0, 6) || "CLR";
  const rand = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `HK-${productId}-${sPart}-${cPart}-${idx + 1}-${rand}`;
}

app.post("/api/products", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  const validated = validateProductPayload(req.body || {});
  if (validated.error) {
    return res.status(400).json({ status: "error", message: validated.error });
  }

  const body = req.body || {};
  const images = Array.isArray(body.images) && body.images.length > 0 ? body.images : ["assets/images/error-404.svg"];
  const thumb = images[0];

  try {
    const product = await db.withTransaction(async (conn) => {
      const catId = await resolveCategoryId(conn, body.category, body.categoryName);
      const slug = await generateUniqueProductSlug(conn, validated.name);

      const [ins] = await conn.query(
        `INSERT INTO products (category_id, name, slug, badge, description, base_price, original_price, material, fit, thumbnail_url, images_json, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          catId,
          validated.name,
          slug,
          body.badge || null,
          String(body.description || ""),
          validated.price,
          validated.originalPrice,
          String(body.material || "100% Cotton định lượng cao"),
          String(body.fit || "Boxy Oversize"),
          thumb,
          JSON.stringify(images),
          body.status === "archived" ? 0 : 1
        ]
      );
      const newProductId = ins.insertId;

      for (let i = 0; i < validated.variants.length; i++) {
        const v = validated.variants[i];
        const rawSku = String(v.sku || "").trim().toUpperCase();
        const sku = rawSku || buildAutoSku(newProductId, v.size, v.colorName, i);

        const [dupSku] = await conn.query("SELECT id FROM product_variants WHERE sku = ? LIMIT 1", [sku]);
        if (dupSku.length > 0) {
          const err = new Error(`Mã SKU "${sku}" đã được sử dụng ở sản phẩm khác.`);
          err.statusCode = 409;
          throw err;
        }

        await conn.query(
          `INSERT INTO product_variants (product_id, sku, size, color, color_code, price, stock_quantity, image_url)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newProductId,
            sku,
            String(v.size).trim(),
            String(v.colorName).trim(),
            String(v.colorCode || "#111111").trim(),
            validated.price,
            Number(v.stock),
            thumb
          ]
        );
      }

      const [pRows] = await conn.query(
        "SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ? LIMIT 1",
        [newProductId]
      );
      const [vRows] = await conn.query("SELECT * FROM product_variants WHERE product_id = ? ORDER BY id ASC", [newProductId]);
      return mapProductRow(pRows[0], vRows);
    });

    res.status(201).json({ status: "ok", product, message: "Đã thêm sản phẩm mới vào MySQL!" });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ status: "error", message: err.message });
    }
    sendServerError(res, "POST /api/products", err);
  }
});

app.put("/api/products/:id", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ status: "error", message: "Mã sản phẩm không hợp lệ." });
  }

  const validated = validateProductPayload(req.body || {});
  if (validated.error) {
    return res.status(400).json({ status: "error", message: validated.error });
  }

  const body = req.body || {};
  const images = Array.isArray(body.images) && body.images.length > 0 ? body.images : ["assets/images/error-404.svg"];
  const thumb = images[0];

  try {
    const product = await db.withTransaction(async (conn) => {
      const [existRows] = await conn.query("SELECT id FROM products WHERE id = ? LIMIT 1", [productId]);
      if (existRows.length === 0) {
        const err = new Error("Không tìm thấy sản phẩm cần cập nhật.");
        err.statusCode = 404;
        throw err;
      }

      const catId = await resolveCategoryId(conn, body.category, body.categoryName);
      const slug = await generateUniqueProductSlug(conn, validated.name, productId);

      await conn.query(
        `UPDATE products
         SET category_id = ?, name = ?, slug = ?, badge = ?, description = ?, base_price = ?, original_price = ?,
             material = ?, fit = ?, thumbnail_url = ?, images_json = ?, is_active = ?, updated_at = NOW()
         WHERE id = ?`,
        [
          catId,
          validated.name,
          slug,
          body.badge || null,
          String(body.description || ""),
          validated.price,
          validated.originalPrice,
          String(body.material || "100% Cotton định lượng cao"),
          String(body.fit || "Boxy Oversize"),
          thumb,
          JSON.stringify(images),
          body.status === "archived" ? 0 : 1,
          productId
        ]
      );

      const [existingVariants] = await conn.query("SELECT id FROM product_variants WHERE product_id = ?", [productId]);
      const existingVarIds = new Set(existingVariants.map((v) => String(v.id)));
      const keptVarIds = new Set();

      for (let i = 0; i < validated.variants.length; i++) {
        const v = validated.variants[i];
        const rawVarId = v.id !== undefined && v.id !== null ? String(v.id) : "";
        const isExistingVar = /^\d+$/.test(rawVarId) && existingVarIds.has(rawVarId);
        const rawSku = String(v.sku || "").trim().toUpperCase();
        const sku = rawSku || buildAutoSku(productId, v.size, v.colorName, i);

        const [dupSku] = isExistingVar
          ? await conn.query("SELECT id FROM product_variants WHERE sku = ? AND id <> ? LIMIT 1", [sku, Number(rawVarId)])
          : await conn.query("SELECT id FROM product_variants WHERE sku = ? LIMIT 1", [sku]);

        if (dupSku.length > 0) {
          const err = new Error(`Mã SKU "${sku}" đã được sử dụng ở sản phẩm khác.`);
          err.statusCode = 409;
          throw err;
        }

        if (isExistingVar) {
          await conn.query(
            `UPDATE product_variants
             SET sku = ?, size = ?, color = ?, color_code = ?, price = ?, stock_quantity = ?, image_url = ?, updated_at = NOW()
             WHERE id = ? AND product_id = ?`,
            [
              sku,
              String(v.size).trim(),
              String(v.colorName).trim(),
              String(v.colorCode || "#111111").trim(),
              validated.price,
              Number(v.stock),
              thumb,
              Number(rawVarId),
              productId
            ]
          );
          keptVarIds.add(Number(rawVarId));
        } else {
          const [insVar] = await conn.query(
            `INSERT INTO product_variants (product_id, sku, size, color, color_code, price, stock_quantity, image_url)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              productId,
              sku,
              String(v.size).trim(),
              String(v.colorName).trim(),
              String(v.colorCode || "#111111").trim(),
              validated.price,
              Number(v.stock),
              thumb
            ]
          );
          keptVarIds.add(insVar.insertId);
        }
      }

      // Xóa các biến thể cũ không còn trong danh sách
      for (const oldVar of existingVariants) {
        if (!keptVarIds.has(Number(oldVar.id))) {
          await conn.query("DELETE FROM product_variants WHERE id = ? AND product_id = ?", [oldVar.id, productId]);
        }
      }

      const [pRows] = await conn.query(
        "SELECT p.*, c.name AS category_name, c.slug AS category_slug FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ? LIMIT 1",
        [productId]
      );
      const [vRows] = await conn.query("SELECT * FROM product_variants WHERE product_id = ? ORDER BY id ASC", [productId]);
      return mapProductRow(pRows[0], vRows);
    });

    res.json({ status: "ok", product, message: "Đã cập nhật sản phẩm trong MySQL!" });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ status: "error", message: err.message });
    }
    sendServerError(res, "PUT /api/products/:id", err);
  }
});

app.delete("/api/products/:id", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ status: "error", message: "Mã sản phẩm không hợp lệ." });
  }

  try {
    const rows = await db.query("SELECT id FROM products WHERE id = ? LIMIT 1", [productId]);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy sản phẩm." });
    }
    await db.query("DELETE FROM products WHERE id = ?", [productId]);
    res.json({ status: "ok", message: "Đã xóa sản phẩm khỏi cơ sở dữ liệu MySQL." });
  } catch (err) {
    sendServerError(res, "DELETE /api/products/:id", err);
  }
});

// -----------------------------------------------------------------------------
// 7. CART ENDPOINTS (ĐỒNG BỘ GIỎ HÀNG VỚI BẢNG cart_items)
// -----------------------------------------------------------------------------
app.get("/api/cart", attachOptionalAuth, requireAuth, async (req, res) => {
  try {
    const items = await fetchUserCartRaw(req.user.id);
    res.json({ status: "ok", items });
  } catch (err) {
    sendServerError(res, "GET /api/cart", err);
  }
});

app.post("/api/cart/items", attachOptionalAuth, requireAuth, async (req, res) => {
  const variantId = Number(req.body && req.body.variantId);
  const qty = parseInt(req.body && req.body.quantity, 10) || 1;
  if (!Number.isInteger(variantId) || variantId <= 0 || qty <= 0) {
    return res.status(400).json({ status: "error", message: "Dữ liệu biến thể hoặc số lượng không hợp lệ." });
  }

  try {
    const variants = await db.query(
      `SELECT pv.*, p.is_active FROM product_variants pv
       INNER JOIN products p ON pv.product_id = p.id
       WHERE pv.id = ? LIMIT 1`,
      [variantId]
    );
    if (!variants || variants.length === 0 || !variants[0].is_active) {
      return res.status(404).json({ status: "error", message: "Sản phẩm hoặc biến thể không tồn tại." });
    }

    const stock = Number(variants[0].stock_quantity) || 0;
    if (stock <= 0) {
      return res.status(400).json({ status: "error", message: "Biến thể này hiện đã hết hàng." });
    }

    const existing = await db.query(
      "SELECT id, quantity FROM cart_items WHERE user_id = ? AND variant_id = ? LIMIT 1",
      [req.user.id, variantId]
    );
    const currentQty = existing.length > 0 ? Number(existing[0].quantity) : 0;
    const nextQty = currentQty + qty;
    if (nextQty > stock) {
      return res.status(400).json({
        status: "error",
        message: `Số lượng tối đa có thể thêm là ${stock} (Hiện đã có ${currentQty} trong giỏ).`
      });
    }

    await db.query(
      `INSERT INTO cart_items (user_id, variant_id, quantity)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE quantity = ?, updated_at = NOW()`,
      [req.user.id, variantId, nextQty, nextQty]
    );

    const items = await fetchUserCartRaw(req.user.id);
    res.json({ status: "ok", items });
  } catch (err) {
    sendServerError(res, "POST /api/cart/items", err);
  }
});

app.put("/api/cart/items/:variantId", attachOptionalAuth, requireAuth, async (req, res) => {
  const variantId = Number(req.params.variantId);
  const qty = parseInt(req.body && req.body.quantity, 10);
  if (!Number.isInteger(variantId) || variantId <= 0 || isNaN(qty)) {
    return res.status(400).json({ status: "error", message: "Dữ liệu cập nhật giỏ hàng không hợp lệ." });
  }

  try {
    if (qty <= 0) {
      await db.query("DELETE FROM cart_items WHERE user_id = ? AND variant_id = ?", [req.user.id, variantId]);
      const items = await fetchUserCartRaw(req.user.id);
      return res.json({ status: "ok", items });
    }

    const variants = await db.query("SELECT stock_quantity FROM product_variants WHERE id = ? LIMIT 1", [variantId]);
    if (!variants || variants.length === 0) {
      return res.status(404).json({ status: "error", message: "Biến thể không tồn tại." });
    }

    const stock = Number(variants[0].stock_quantity) || 0;
    const adjusted = qty > stock;
    const finalQty = Math.min(qty, stock);

    if (finalQty <= 0) {
      await db.query("DELETE FROM cart_items WHERE user_id = ? AND variant_id = ?", [req.user.id, variantId]);
    } else {
      await db.query(
        `INSERT INTO cart_items (user_id, variant_id, quantity)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE quantity = ?, updated_at = NOW()`,
        [req.user.id, variantId, finalQty, finalQty]
      );
    }

    const items = await fetchUserCartRaw(req.user.id);
    res.json({
      status: "ok",
      adjusted,
      items,
      message: adjusted ? `Số lượng đã điều chỉnh về mức tồn kho tối đa (${stock}).` : "Đã cập nhật số lượng."
    });
  } catch (err) {
    sendServerError(res, "PUT /api/cart/items/:variantId", err);
  }
});

app.delete("/api/cart/items/:variantId", attachOptionalAuth, requireAuth, async (req, res) => {
  const variantId = Number(req.params.variantId);
  if (!Number.isInteger(variantId) || variantId <= 0) {
    return res.status(400).json({ status: "error", message: "Mã biến thể không hợp lệ." });
  }
  try {
    await db.query("DELETE FROM cart_items WHERE user_id = ? AND variant_id = ?", [req.user.id, variantId]);
    const items = await fetchUserCartRaw(req.user.id);
    res.json({ status: "ok", items });
  } catch (err) {
    sendServerError(res, "DELETE /api/cart/items/:variantId", err);
  }
});

app.delete("/api/cart", attachOptionalAuth, requireAuth, async (req, res) => {
  try {
    await db.query("DELETE FROM cart_items WHERE user_id = ?", [req.user.id]);
    res.json({ status: "ok", items: [] });
  } catch (err) {
    sendServerError(res, "DELETE /api/cart", err);
  }
});

app.post("/api/cart/merge", attachOptionalAuth, requireAuth, async (req, res) => {
  const guestItems = Array.isArray(req.body && req.body.items) ? req.body.items : [];
  if (guestItems.length === 0) {
    const items = await fetchUserCartRaw(req.user.id);
    return res.json({ status: "ok", items, adjustedCount: 0 });
  }

  try {
    let adjustedCount = 0;
    await db.withTransaction(async (conn) => {
      for (const g of guestItems) {
        const vid = Number(g.variantId);
        const qty = parseInt(g.quantity, 10) || 0;
        if (!Number.isInteger(vid) || vid <= 0 || qty <= 0) continue;

        const [vRows] = await conn.query(
          `SELECT pv.stock_quantity, p.is_active FROM product_variants pv
           INNER JOIN products p ON pv.product_id = p.id
           WHERE pv.id = ? LIMIT 1`,
          [vid]
        );
        if (!vRows || vRows.length === 0 || !vRows[0].is_active) continue;

        const stock = Number(vRows[0].stock_quantity) || 0;
        if (stock <= 0) continue;

        const [cRows] = await conn.query(
          "SELECT quantity FROM cart_items WHERE user_id = ? AND variant_id = ? LIMIT 1",
          [req.user.id, vid]
        );
        const currentQty = cRows.length > 0 ? Number(cRows[0].quantity) : 0;
        let nextQty = currentQty + qty;
        if (nextQty > stock) {
          nextQty = stock;
          adjustedCount++;
        }

        await conn.query(
          `INSERT INTO cart_items (user_id, variant_id, quantity)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE quantity = ?, updated_at = NOW()`,
          [req.user.id, vid, nextQty, nextQty]
        );
      }
    });

    const items = await fetchUserCartRaw(req.user.id);
    res.json({ status: "ok", items, adjustedCount });
  } catch (err) {
    sendServerError(res, "POST /api/cart/merge", err);
  }
});

// -----------------------------------------------------------------------------
// 8. ORDERS & INVENTORY TRANSACTIONS ENDPOINTS
// -----------------------------------------------------------------------------
app.get("/api/orders", attachOptionalAuth, requireAuth, async (req, res) => {
  try {
    const orders = await fetchOrdersForUser(req.user);
    res.json({ status: "ok", orders });
  } catch (err) {
    sendServerError(res, "GET /api/orders", err);
  }
});

app.get("/api/orders/:id", attachOptionalAuth, requireAuth, async (req, res) => {
  try {
    const found = await fetchOrderByIdentifier(req.params.id);
    if (!found) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy đơn hàng." });
    }
    const isAdmin = req.user.role === "admin";
    if (!isAdmin && Number(found.row.user_id) !== Number(req.user.id)) {
      return res.status(403).json({ status: "error", message: "Bạn không có quyền truy cập vào đơn hàng này!" });
    }
    res.json({ status: "ok", order: found.dto });
  } catch (err) {
    sendServerError(res, "GET /api/orders/:id", err);
  }
});

app.post("/api/orders", attachOptionalAuth, requireAuth, async (req, res) => {
  const {
    customerInfo = {},
    paymentMethod = "cod",
    paymentProvider = null,
    paymentRef = null,
    voucherCode: rawVoucherCode = null,
    idempotencyKey: bodyIdemKey = null,
    items: bodyItems
  } = req.body || {};

  const fullName = String(customerInfo.fullName || "").trim();
  const email = String(customerInfo.email || req.user.email || "").trim();
  const phone = String(customerInfo.phone || "").replace(/[\s.-]/g, "").trim();
  const address = String(customerInfo.address || "").trim();
  const note = String(customerInfo.note || "").trim();
  const cleanVoucherCode = rawVoucherCode ? String(rawVoucherCode).trim().toUpperCase() : null;
  const rawIdemKey = req.headers["idempotency-key"] || bodyIdemKey || null;
  const idempotencyKey = rawIdemKey ? String(rawIdemKey).trim().slice(0, 128) : null;

  if (fullName.length < 2 || !phone || address.length < 6) {
    return res.status(400).json({ status: "error", message: "Thông tin người nhận (họ tên, số điện thoại, địa chỉ) chưa hợp lệ." });
  }

  const allowedMethods = new Set(["cod", "banking", "bank_transfer", "gateway", "vnpay", "momo"]);
  const safeMethod = allowedMethods.has(paymentMethod) ? paymentMethod : "cod";
  // BẢO MẬT: Không bao giờ tin tưởng paymentStatus='paid' gửi từ phía trình duyệt.
  // Đơn mới luôn khởi tạo với trạng thái 'pending' và chỉ chuyển sang 'paid' qua IPN ký số hợp lệ hoặc Admin xác nhận.
  const safePayStatus = "pending";

  try {
    const result = await db.withTransaction(async (conn) => {
      // 1. Chống tạo đơn hàng trùng lặp bằng Idempotency-Key
      if (idempotencyKey) {
        const [dupOrders] = await conn.query(
          `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
           FROM orders o LEFT JOIN users u ON o.user_id = u.id
           WHERE o.idempotency_key = ? LIMIT 1`,
          [idempotencyKey]
        );
        if (dupOrders && dupOrders.length > 0) {
          const existingOrder = dupOrders[0];
          if (Number(existingOrder.user_id) !== Number(req.user.id)) {
            const err = new Error("Khóa chống trùng lặp (Idempotency-Key) không hợp lệ.");
            err.statusCode = 409;
            throw err;
          }
          const [dupItems] = await conn.query("SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC", [
            existingOrder.id
          ]);
          return { order: mapOrderRow(existingOrder, dupItems), deduplicated: true };
        }
      }

      // 2. Lấy danh sách biến thể từ cart_items trong MySQL (hoặc fallback bodyItems)
      const [cartRows] = await conn.query("SELECT variant_id, quantity FROM cart_items WHERE user_id = ?", [req.user.id]);
      let requestedItems = cartRows.map((c) => ({ variantId: Number(c.variant_id), quantity: Number(c.quantity) }));
      if (requestedItems.length === 0 && Array.isArray(bodyItems) && bodyItems.length > 0) {
        requestedItems = bodyItems
          .map((it) => ({ variantId: Number(it.variantId), quantity: parseInt(it.quantity, 10) }))
          .filter((it) => Number.isInteger(it.variantId) && it.variantId > 0 && it.quantity > 0);
      }

      if (requestedItems.length === 0) {
        const err = new Error("Giỏ hàng của bạn đang trống.");
        err.statusCode = 400;
        throw err;
      }

      // 3. Khóa tồn kho biến thể (SELECT ... FOR UPDATE) & kiểm tra Flash Sale theo khung giờ
      const preparedItems = [];
      for (const reqItem of requestedItems) {
        const [vRows] = await conn.query(
          `SELECT pv.*, p.id AS prod_id, p.name AS prod_name, p.base_price, p.thumbnail_url, p.images_json, p.is_active
           FROM product_variants pv
           INNER JOIN products p ON pv.product_id = p.id
           WHERE pv.id = ? FOR UPDATE`,
          [reqItem.variantId]
        );

        if (!vRows || vRows.length === 0 || !vRows[0].is_active) {
          const err = new Error("Một sản phẩm trong giỏ hàng không còn tồn tại hoặc đã ngừng kinh doanh.");
          err.statusCode = 400;
          throw err;
        }

        const v = vRows[0];
        const currentStock = Number(v.stock_quantity) || 0;
        if (currentStock < reqItem.quantity) {
          const err = new Error(
            `Biến thể "${v.prod_name}" (${v.size} - ${v.color}) chỉ còn ${currentStock} cái trong kho (Bạn đặt ${reqItem.quantity}).`
          );
          err.statusCode = 400;
          throw err;
        }

        // Kiểm tra & khóa hạn mức Flash Sale (nếu sản phẩm đang trong khung giờ Flash Sale)
        let unitPrice = Number(v.base_price) || Number(v.price) || 0;
        try {
          const [fsRows] = await conn.query(
            `SELECT * FROM flash_sales
             WHERE product_id = ? AND is_active = 1 AND starts_at <= NOW() AND ends_at >= NOW()
             ORDER BY id ASC LIMIT 1 FOR UPDATE`,
            [v.prod_id]
          );
          if (fsRows && fsRows.length > 0) {
            const fs = fsRows[0];
            const remainingFlash = Math.max(0, Number(fs.flash_stock_limit || 0) - Number(fs.flash_sold_count || 0));
            if (remainingFlash > 0) {
              if (reqItem.quantity > remainingFlash) {
                const err = new Error(
                  `Sản phẩm Flash Sale "${v.prod_name}" chỉ còn ${remainingFlash} suất giá ưu đãi (Bạn đặt ${reqItem.quantity}).`
                );
                err.statusCode = 400;
                throw err;
              }
              unitPrice = Math.min(unitPrice, Number(fs.sale_price) || unitPrice);
              await conn.query(
                "UPDATE flash_sales SET flash_sold_count = flash_sold_count + ?, updated_at = NOW() WHERE id = ?",
                [reqItem.quantity, fs.id]
              );
            }
          }
        } catch (fsErr) {
          if (fsErr && fsErr.statusCode) throw fsErr;
        }

        // Trừ tồn kho chính xác trong transaction
        await conn.query("UPDATE product_variants SET stock_quantity = stock_quantity - ?, updated_at = NOW() WHERE id = ?", [
          reqItem.quantity,
          v.id
        ]);

        const lineTotal = unitPrice * reqItem.quantity;
        const imgs = parseImagesJson(v.images_json, v.thumbnail_url);

        preparedItems.push({
          productId: v.prod_id,
          variantId: v.id,
          name: v.prod_name,
          sku: v.sku || "",
          size: v.size,
          colorName: v.color,
          image: v.image_url || imgs[0],
          unitPrice,
          quantity: reqItem.quantity,
          lineTotal
        });
      }

      const subtotal = preparedItems.reduce((s, it) => s + it.lineTotal, 0);
      const shippingFee = subtotal >= 500000 || subtotal === 0 ? 0 : 30000;

      // 4. Xác thực & khóa lượt dùng Voucher phía server (SELECT ... FOR UPDATE)
      let appliedVoucherCode = null;
      let discountAmount = 0;
      if (cleanVoucherCode) {
        const [vchRows] = await conn.query("SELECT * FROM vouchers WHERE code = ? LIMIT 1 FOR UPDATE", [
          cleanVoucherCode
        ]);
        const evalRes = evaluateVoucher(vchRows && vchRows[0], subtotal, shippingFee);
        if (!evalRes.valid) {
          const err = new Error(evalRes.message);
          err.statusCode = 400;
          throw err;
        }
        appliedVoucherCode = evalRes.code;
        discountAmount = evalRes.discountAmount;
        await conn.query("UPDATE vouchers SET used_count = used_count + 1, updated_at = NOW() WHERE id = ?", [
          vchRows[0].id
        ]);
      }

      const totalAmount = Math.max(0, subtotal + shippingFee - discountAmount);

      const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      const randPart = crypto.randomInt(100000, 999999);
      const orderCode = `ORD-${datePart}-${randPart}`;
      const snapshotAddress = `Người nhận: ${fullName} | SĐT: ${phone} | Địa chỉ: ${address}`;

      const [orderIns] = await conn.query(
        `INSERT INTO orders (
          order_code, user_id, customer_name, customer_email, customer_phone, customer_address,
          shipping_address_snapshot, subtotal, shipping_fee, voucher_code, discount_amount, total_amount,
          idempotency_key, payment_method, payment_provider, payment_ref, payment_status, order_status, note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
        [
          orderCode,
          req.user.id,
          fullName,
          email,
          phone,
          address,
          snapshotAddress,
          subtotal,
          shippingFee,
          appliedVoucherCode,
          discountAmount,
          totalAmount,
          idempotencyKey,
          safeMethod,
          paymentProvider || null,
          paymentRef || null,
          safePayStatus,
          note
        ]
      );
      const newOrderId = orderIns.insertId;

      for (const it of preparedItems) {
        const variantInfoSnapshot = `SKU: ${it.sku || "N/A"} | Size: ${it.size} | Màu: ${it.colorName}`;
        await conn.query(
          `INSERT INTO order_items (
            order_id, product_id, variant_id, product_name_snapshot, variant_info_snapshot,
            sku_snapshot, size_snapshot, color_name_snapshot, image_snapshot, quantity, unit_price, line_total
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newOrderId,
            it.productId,
            it.variantId,
            it.name,
            variantInfoSnapshot,
            it.sku,
            it.size,
            it.colorName,
            it.image,
            it.quantity,
            it.unitPrice,
            it.lineTotal
          ]
        );
      }

      // Xóa giỏ hàng của user sau khi tạo đơn thành công
      await conn.query("DELETE FROM cart_items WHERE user_id = ?", [req.user.id]);

      const [oRows] = await conn.query(
        `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
         FROM orders o LEFT JOIN users u ON o.user_id = u.id WHERE o.id = ? LIMIT 1`,
        [newOrderId]
      );
      const [iRows] = await conn.query("SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC", [newOrderId]);
      return { order: mapOrderRow(oRows[0], iRows), deduplicated: false };
    });

    if (result.deduplicated) {
      return res.status(200).json({
        status: "ok",
        deduplicated: true,
        order: result.order,
        message: "Yêu cầu đặt hàng trùng lặp đã được nhận diện — trả về đơn hàng đã tạo trước đó."
      });
    }

    res.status(201).json({ status: "ok", order: result.order, message: "Đặt hàng thành công!" });
  } catch (err) {
    // Xử lý race-condition khi 2 yêu cầu cùng Idempotency-Key chạm UNIQUE INDEX cùng một thời điểm
    if (err && err.code === "ER_DUP_ENTRY" && idempotencyKey) {
      try {
        const dupRows = await db.query(
          `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
           FROM orders o LEFT JOIN users u ON o.user_id = u.id
           WHERE o.idempotency_key = ? AND o.user_id = ? LIMIT 1`,
          [idempotencyKey, req.user.id]
        );
        if (dupRows && dupRows.length > 0) {
          const iRows = await db.query("SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC", [dupRows[0].id]);
          return res.status(200).json({
            status: "ok",
            deduplicated: true,
            order: mapOrderRow(dupRows[0], iRows),
            message: "Yêu cầu đặt hàng trùng lặp đã được nhận diện — trả về đơn hàng đã tạo trước đó."
          });
        }
      } catch (lookupErr) {}
    }
    if (err.statusCode) {
      return res.status(err.statusCode).json({ status: "error", message: err.message });
    }
    sendServerError(res, "POST /api/orders", err);
  }
});

app.post("/api/orders/:id/cancel", attachOptionalAuth, requireAuth, async (req, res) => {
  const reason = String((req.body && req.body.reason) || "Khách hàng yêu cầu hủy").trim();
  const isAdmin = req.user.role === "admin";

  try {
    const updatedOrder = await db.withTransaction(async (conn) => {
      const isNumeric = /^\d+$/.test(String(req.params.id));
      const [oRows] = isNumeric
        ? await conn.query("SELECT * FROM orders WHERE id = ? OR order_code = ? FOR UPDATE", [Number(req.params.id), req.params.id])
        : await conn.query("SELECT * FROM orders WHERE order_code = ? FOR UPDATE", [req.params.id]);

      if (!oRows || oRows.length === 0) {
        const err = new Error("Không tìm thấy đơn hàng.");
        err.statusCode = 404;
        throw err;
      }

      const order = oRows[0];
      const curStatus = normalizeOrderStatus(order.order_status);

      if (!isAdmin) {
        if (Number(order.user_id) !== Number(req.user.id)) {
          const err = new Error("Bạn không có quyền thao tác trên đơn hàng này.");
          err.statusCode = 403;
          throw err;
        }
        if (curStatus !== "pending") {
          const err = new Error("Chỉ có thể hủy đơn hàng khi đơn đang ở trạng thái 'Chờ xác nhận'.");
          err.statusCode = 400;
          throw err;
        }
      } else {
        if (curStatus !== "pending" && curStatus !== "confirmed") {
          const err = new Error("Không thể hủy đơn hàng đang giao hoặc đã giao thành công.");
          err.statusCode = 400;
          throw err;
        }
      }

      const [items] = await conn.query("SELECT * FROM order_items WHERE order_id = ?", [order.id]);

      // Hoàn kho đúng 1 lần duy nhất (kèm hoàn suất Flash Sale nếu đang áp dụng)
      if (!order.restocked) {
        for (const it of items) {
          if (it.variant_id) {
            await conn.query("UPDATE product_variants SET stock_quantity = stock_quantity + ?, updated_at = NOW() WHERE id = ?", [
              Number(it.quantity) || 0,
              it.variant_id
            ]);
          }
          if (it.product_id) {
            try {
              await conn.query(
                `UPDATE flash_sales
                 SET flash_sold_count = GREATEST(0, flash_sold_count - ?), updated_at = NOW()
                 WHERE product_id = ? AND is_active = 1 AND starts_at <= NOW() AND ends_at >= NOW()`,
                [Number(it.quantity) || 0, it.product_id]
              );
            } catch (fsRestockErr) {}
          }
        }
      }

      const nextPayStatus = normalizePaymentStatus(order.payment_status) === "paid" ? "refund_pending" : order.payment_status;

      await conn.query(
        `UPDATE orders
         SET order_status = 'cancelled', payment_status = ?, restocked = 1, cancel_reason = ?, updated_at = NOW()
         WHERE id = ?`,
        [nextPayStatus, reason, order.id]
      );

      const [refreshed] = await conn.query(
        `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
         FROM orders o LEFT JOIN users u ON o.user_id = u.id WHERE o.id = ? LIMIT 1`,
        [order.id]
      );
      return mapOrderRow(refreshed[0], items);
    });

    res.json({ status: "ok", order: updatedOrder, message: "Đã hủy đơn hàng và hoàn lại tồn kho thành công." });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ status: "error", message: err.message });
    }
    sendServerError(res, "POST /api/orders/:id/cancel", err);
  }
});

app.put("/api/orders/:id/status", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  const { orderStatus, order_status, paymentStatus, payment_status, shippingCarrier, trackingCode, tracking_code } = req.body || {};
  const nextStatus = orderStatus || order_status;
  const nextPay = paymentStatus || payment_status;
  const nextTracking = trackingCode !== undefined ? trackingCode : tracking_code;

  try {
    const found = await fetchOrderByIdentifier(req.params.id);
    if (!found) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy đơn hàng." });
    }

    const order = found.row;
    const currentStatus = normalizeOrderStatus(order.order_status);

    if (nextStatus) {
      if (currentStatus === "cancelled") {
        return res.status(400).json({ status: "error", message: "Đơn hàng đã hủy, không thể thay đổi trạng thái." });
      }
      if (currentStatus === "delivered" && nextStatus !== "delivered") {
        return res.status(400).json({ status: "error", message: "Đơn hàng đã giao thành công, không thể đổi về trạng thái trước đó." });
      }
      const validTransitions = {
        pending: ["confirmed", "cancelled"],
        confirmed: ["shipping", "cancelled"],
        shipping: ["delivered"],
        delivered: ["delivered"]
      };
      const allowed = validTransitions[currentStatus] || [];
      if (!allowed.includes(nextStatus)) {
        return res.status(400).json({ status: "error", message: `Không thể chuyển trạng thái từ "${currentStatus}" sang "${nextStatus}".` });
      }
    }

    const updates = [];
    const params = [];

    if (nextStatus) {
      updates.push("order_status = ?");
      params.push(nextStatus);
    }
    if (nextPay) {
      updates.push("payment_status = ?");
      params.push(nextPay);
    }
    if (shippingCarrier && String(shippingCarrier).trim()) {
      const cleanCarrier = String(shippingCarrier).trim();
      updates.push("shipping_carrier = ?", "shipping_carrier_name = ?");
      params.push(cleanCarrier, SHIPPING_CARRIERS[cleanCarrier] || cleanCarrier);
    }
    if (nextTracking !== undefined && String(nextTracking).trim()) {
      updates.push("tracking_code = ?", "tracking_updated_at = NOW()");
      params.push(String(nextTracking).trim().toUpperCase());
      if (!shippingCarrier && !order.shipping_carrier) {
        updates.push("shipping_carrier = ?", "shipping_carrier_name = ?");
        params.push("spx", SHIPPING_CARRIERS.spx);
      }
    }

    if (updates.length === 0) {
      return res.status(400).json({ status: "error", message: "Không có trường nào cần cập nhật!" });
    }

    params.push(order.id);
    await db.query(`UPDATE orders SET ${updates.join(", ")}, updated_at = NOW() WHERE id = ?`, params);

    const updated = await fetchOrderByIdentifier(order.id);
    res.json({
      status: "ok",
      order: updated.dto,
      message:
        nextStatus === "shipping"
          ? "Đã chuyển sang Đang giao hàng!"
          : nextStatus === "delivered"
          ? "Đã xác nhận Giao thành công!"
          : "Đã cập nhật trạng thái đơn hàng."
    });
  } catch (err) {
    sendServerError(res, "PUT /api/orders/:id/status", err);
  }
});

app.put("/api/orders/:id/tracking", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  const { shippingCarrier = "spx", trackingCode = "" } = req.body || {};
  const cleanCode = String(trackingCode || "").trim().toUpperCase();
  if (!cleanCode) {
    return res.status(400).json({ status: "error", message: "Vui lòng nhập mã vận đơn giao hàng hợp lệ." });
  }

  try {
    const found = await fetchOrderByIdentifier(req.params.id);
    if (!found) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy đơn hàng." });
    }
    if (normalizeOrderStatus(found.row.order_status) === "cancelled") {
      return res.status(400).json({ status: "error", message: "Đơn hàng đã hủy, không thể cập nhật mã vận đơn." });
    }

    const cleanCarrier = String(shippingCarrier || "spx").trim();
    const carrierName = SHIPPING_CARRIERS[cleanCarrier] || cleanCarrier;

    await db.query(
      "UPDATE orders SET shipping_carrier = ?, shipping_carrier_name = ?, tracking_code = ?, tracking_updated_at = NOW(), updated_at = NOW() WHERE id = ?",
      [cleanCarrier, carrierName, cleanCode, found.row.id]
    );

    const updated = await fetchOrderByIdentifier(found.row.id);
    res.json({
      status: "ok",
      order: updated.dto,
      message: `Đã lưu mã vận đơn ${cleanCode} (${carrierName}) thành công!`
    });
  } catch (err) {
    sendServerError(res, "PUT /api/orders/:id/tracking", err);
  }
});

app.put("/api/orders/:id/payment", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  const { paymentStatus } = req.body || {};
  const allowed = new Set(["pending", "unpaid", "paid", "refund_pending", "refunded"]);
  if (!allowed.has(paymentStatus)) {
    return res.status(400).json({ status: "error", message: "Trạng thái thanh toán không hợp lệ." });
  }

  try {
    const found = await fetchOrderByIdentifier(req.params.id);
    if (!found) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy đơn hàng." });
    }
    await db.query("UPDATE orders SET payment_status = ?, updated_at = NOW() WHERE id = ?", [paymentStatus, found.row.id]);
    const updated = await fetchOrderByIdentifier(found.row.id);
    res.json({ status: "ok", order: updated.dto, message: "Đã cập nhật trạng thái thanh toán." });
  } catch (err) {
    sendServerError(res, "PUT /api/orders/:id/payment", err);
  }
});

// -----------------------------------------------------------------------------
// 9. PRODUCT REVIEWS & WISHLISTS ENDPOINTS
// -----------------------------------------------------------------------------
app.get("/api/products/:id/reviews", async (req, res) => {
  const productId = Number(req.params.id);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ status: "error", message: "Mã sản phẩm không hợp lệ." });
  }
  try {
    const rows = await db.query(
      "SELECT * FROM product_reviews WHERE product_id = ? ORDER BY created_at DESC, id DESC",
      [productId]
    );
    res.json({ status: "ok", reviews: rows.map(mapReviewRow) });
  } catch (err) {
    sendServerError(res, "GET /api/products/:id/reviews", err);
  }
});

app.post("/api/products/:id/reviews", attachOptionalAuth, requireAuth, async (req, res) => {
  const productId = Number(req.params.id);
  const { author, rating, fitSpec, fitFeel, comment } = req.body || {};
  const cleanAuthor = String(author || (req.user && req.user.full_name) || "").trim();
  const cleanComment = String(comment || "").trim();
  const safeRating = Math.max(1, Math.min(5, parseInt(rating, 10) || 5));

  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ status: "error", message: "Mã sản phẩm không hợp lệ." });
  }
  if (!cleanAuthor || cleanComment.length < 6) {
    return res.status(400).json({ status: "error", message: "Vui lòng nhập tên hiển thị và nội dung nhận xét (tối thiểu 6 ký tự)." });
  }

  try {
    const review = await db.withTransaction(async (conn) => {
      const [pRows] = await conn.query("SELECT id FROM products WHERE id = ? LIMIT 1", [productId]);
      if (pRows.length === 0) {
        const err = new Error("Sản phẩm không tồn tại.");
        err.statusCode = 404;
        throw err;
      }

      // Chỉ khách hàng đã đặt và NHẬN HÀNG THÀNH CÔNG (order_status = 'delivered') sản phẩm này mới được đánh giá
      const [deliveredOrders] = await conn.query(
        `SELECT COUNT(DISTINCT o.id) AS delivered_cnt
         FROM orders o
         INNER JOIN order_items oi ON oi.order_id = o.id
         WHERE o.user_id = ? AND o.order_status = 'delivered' AND oi.product_id = ?`,
        [req.user.id, productId]
      );
      const deliveredCount = Number((deliveredOrders[0] && deliveredOrders[0].delivered_cnt) || 0);
      if (deliveredCount <= 0) {
        const err = new Error(
          "Chỉ khách hàng đã đặt mua và nhận hàng thành công (Đơn hàng Đã giao) mới có thể đánh giá sản phẩm này."
        );
        err.statusCode = 403;
        throw err;
      }

      // Kiểm tra mỗi đơn hàng đã giao chỉ đánh giá 1 lần cho sản phẩm đó
      const [existingRevs] = await conn.query(
        "SELECT COUNT(*) AS rev_cnt FROM product_reviews WHERE user_id = ? AND product_id = ?",
        [req.user.id, productId]
      );
      const existingRevCount = Number((existingRevs[0] && existingRevs[0].rev_cnt) || 0);
      if (existingRevCount >= deliveredCount) {
        const err = new Error("Bạn đã gửi đánh giá cho sản phẩm này trong đơn hàng đã nhận.");
        err.statusCode = 409;
        throw err;
      }

      const [ins] = await conn.query(
        `INSERT INTO product_reviews (product_id, user_id, author_name, rating, fit_spec, fit_feel, comment)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          productId,
          req.user.id,
          cleanAuthor,
          safeRating,
          String(fitSpec || "").trim(),
          String(fitFeel || "Chuẩn form Oversize").trim(),
          cleanComment
        ]
      );

      const [agg] = await conn.query(
        "SELECT AVG(rating) AS avg_rating, COUNT(*) AS cnt FROM product_reviews WHERE product_id = ?",
        [productId]
      );
      await conn.query("UPDATE products SET rating = ?, review_count = ? WHERE id = ?", [
        Number(agg[0].avg_rating || 5).toFixed(1),
        Number(agg[0].cnt || 0),
        productId
      ]);

      const [rRows] = await conn.query("SELECT * FROM product_reviews WHERE id = ? LIMIT 1", [ins.insertId]);
      return mapReviewRow(rRows[0]);
    });

    res.status(201).json({ status: "ok", review, message: "Cảm ơn bạn đã chia sẻ đánh giá!" });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ status: "error", message: err.message });
    }
    sendServerError(res, "POST /api/products/:id/reviews", err);
  }
});

app.get("/api/wishlist", attachOptionalAuth, requireAuth, async (req, res) => {
  try {
    const wishlist = await fetchUserWishlistIds(req.user.id);
    res.json({ status: "ok", wishlist });
  } catch (err) {
    sendServerError(res, "GET /api/wishlist", err);
  }
});

app.post("/api/wishlist/toggle", attachOptionalAuth, requireAuth, async (req, res) => {
  const productId = Number(req.body && req.body.productId);
  if (!Number.isInteger(productId) || productId <= 0) {
    return res.status(400).json({ status: "error", message: "Mã sản phẩm không hợp lệ." });
  }

  try {
    const existing = await db.query(
      "SELECT id FROM wishlists WHERE user_id = ? AND product_id = ? LIMIT 1",
      [req.user.id, productId]
    );

    let added = false;
    if (existing.length > 0) {
      await db.query("DELETE FROM wishlists WHERE id = ?", [existing[0].id]);
    } else {
      const pCheck = await db.query("SELECT id FROM products WHERE id = ? LIMIT 1", [productId]);
      if (pCheck.length === 0) {
        return res.status(404).json({ status: "error", message: "Sản phẩm không tồn tại." });
      }
      await db.query("INSERT INTO wishlists (user_id, product_id) VALUES (?, ?)", [req.user.id, productId]);
      added = true;
    }

    const wishlist = await fetchUserWishlistIds(req.user.id);
    res.json({ status: "ok", added, wishlist });
  } catch (err) {
    sendServerError(res, "POST /api/wishlist/toggle", err);
  }
});

// -----------------------------------------------------------------------------
// 9.5. CMS QUẢN LÝ BANNER & LOOKBOOK (cms_banners)
// -----------------------------------------------------------------------------
let cmsInitDone = false;
async function ensureCmsReady() {
  if (cmsInitDone) return;
  try {
    await db.ensureCmsTables();
    cmsInitDone = true;
  } catch (err) {
    console.error("[CMS] ensureCmsTables warning:", err.message);
  }
}

function mapBannerRow(r) {
  return {
    id: String(r.id),
    position: r.position || "hero_banner",
    title: r.title || "",
    subtitle: r.subtitle || "",
    imageUrl: r.image_url || "",
    linkUrl: r.link_url || "products.html",
    ctaText: r.cta_text || "",
    isActive: Boolean(Number(r.is_active)),
    sortOrder: Number(r.sort_order || 0),
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

const VALID_BANNER_POSITIONS = new Set(["hero_banner", "lookbook", "promo_bar"]);

app.get("/api/cms/banners", attachOptionalAuth, async (req, res) => {
  try {
    await ensureCmsReady();
    const includeAll = req.query.all === "1" && req.user && req.user.role === "admin";
    const rows = await db.query(
      includeAll
        ? "SELECT * FROM cms_banners ORDER BY position ASC, sort_order ASC, id DESC"
        : "SELECT * FROM cms_banners WHERE is_active = 1 ORDER BY position ASC, sort_order ASC, id DESC"
    );
    res.json({ status: "ok", banners: rows.map(mapBannerRow) });
  } catch (err) {
    sendServerError(res, "GET /api/cms/banners", err);
  }
});

app.post("/api/cms/banners", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const body = req.body || {};
    const position = VALID_BANNER_POSITIONS.has(body.position) ? body.position : "hero_banner";
    const title = String(body.title || "").trim();
    const subtitle = String(body.subtitle || "").trim();
    const imageUrl = String(body.imageUrl || body.image_url || "").trim();
    const linkUrl = String(body.linkUrl || body.link_url || "products.html").trim() || "products.html";
    const ctaText = String(body.ctaText || body.cta_text || "").trim();
    const isActive = body.isActive === false || body.isActive === 0 ? 0 : 1;
    const sortOrder = Number.isFinite(Number(body.sortOrder)) ? parseInt(body.sortOrder, 10) : 0;

    if (!title) {
      return res.status(400).json({ status: "error", message: "Vui lòng nhập tiêu đề Banner." });
    }
    if (!imageUrl && position !== "promo_bar") {
      return res.status(400).json({ status: "error", message: "Vui lòng nhập đường dẫn ảnh Banner." });
    }

    const result = await db.query(
      `INSERT INTO cms_banners (position, title, subtitle, image_url, link_url, cta_text, is_active, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [position, title, subtitle, imageUrl, linkUrl, ctaText, isActive, sortOrder]
    );
    const [created] = await db.query("SELECT * FROM cms_banners WHERE id = ?", [result.insertId]);
    res.status(201).json({ status: "ok", banner: mapBannerRow(created) });
  } catch (err) {
    sendServerError(res, "POST /api/cms/banners", err);
  }
});

app.put("/api/cms/banners/:id", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ status: "error", message: "ID Banner không hợp lệ." });

    const existingRows = await db.query("SELECT * FROM cms_banners WHERE id = ?", [id]);
    if (!existingRows.length) return res.status(404).json({ status: "error", message: "Không tìm thấy Banner." });
    const cur = existingRows[0];

    const body = req.body || {};
    const position = body.position && VALID_BANNER_POSITIONS.has(body.position) ? body.position : cur.position;
    const title = body.title !== undefined ? String(body.title).trim() : cur.title;
    const subtitle = body.subtitle !== undefined ? String(body.subtitle).trim() : cur.subtitle;
    const imageUrl = body.imageUrl !== undefined ? String(body.imageUrl).trim() : cur.image_url;
    const linkUrl = body.linkUrl !== undefined ? String(body.linkUrl).trim() || "products.html" : cur.link_url;
    const ctaText = body.ctaText !== undefined ? String(body.ctaText).trim() : cur.cta_text;
    const isActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : cur.is_active;
    const sortOrder = body.sortOrder !== undefined ? parseInt(body.sortOrder, 10) || 0 : cur.sort_order;

    await db.query(
      `UPDATE cms_banners
       SET position = ?, title = ?, subtitle = ?, image_url = ?, link_url = ?, cta_text = ?, is_active = ?, sort_order = ?
       WHERE id = ?`,
      [position, title, subtitle, imageUrl, linkUrl, ctaText, isActive, sortOrder, id]
    );
    const [updated] = await db.query("SELECT * FROM cms_banners WHERE id = ?", [id]);
    res.json({ status: "ok", banner: mapBannerRow(updated) });
  } catch (err) {
    sendServerError(res, "PUT /api/cms/banners/:id", err);
  }
});

app.delete("/api/cms/banners/:id", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ status: "error", message: "ID Banner không hợp lệ." });
    await db.query("DELETE FROM cms_banners WHERE id = ?", [id]);
    res.json({ status: "ok", deletedId: String(id) });
  } catch (err) {
    sendServerError(res, "DELETE /api/cms/banners/:id", err);
  }
});

// -----------------------------------------------------------------------------
// 10. CỔNG THANH TOÁN VNPAY / MOMO (TẠO GIAO DỊCH, XÁC THỰC CHỮ KÝ, IPN & HOÀN TIỀN)
// -----------------------------------------------------------------------------
async function processVnpayIpn(params) {
  if (!verifyVnpaySignature(params)) {
    return { httpStatus: 200, body: { RspCode: "97", Message: "Invalid Checksum" } };
  }

  const txnRef = String(params.vnp_TxnRef || "").trim();
  const vnpAmount = Number(params.vnp_Amount);
  const rspCode = String(params.vnp_ResponseCode || "");
  const transStatus = String(params.vnp_TransactionStatus || rspCode);
  const gatewayTransId = String(params.vnp_TransactionNo || `VNP${Date.now()}`);

  if (!txnRef) {
    return { httpStatus: 200, body: { RspCode: "01", Message: "Order not found" } };
  }

  return db.withTransaction(async (conn) => {
    const [txRows] = await conn.query(
      "SELECT * FROM payment_transactions WHERE txn_ref = ? AND provider = 'vnpay' FOR UPDATE",
      [txnRef]
    );
    if (!txRows || txRows.length === 0) {
      return { httpStatus: 200, body: { RspCode: "01", Message: "Order not found" } };
    }

    const tx = txRows[0];
    const [oRows] = await conn.query("SELECT * FROM orders WHERE id = ? FOR UPDATE", [tx.order_id]);
    if (!oRows || oRows.length === 0) {
      return { httpStatus: 200, body: { RspCode: "01", Message: "Order not found" } };
    }
    const order = oRows[0];

    // Kiểm tra khớp chính xác số tiền (VNPay gửi đơn vị * 100)
    const expectedVnpAmount = Math.round(Number(tx.amount) * 100);
    if (!Number.isFinite(vnpAmount) || vnpAmount !== expectedVnpAmount) {
      return { httpStatus: 200, body: { RspCode: "04", Message: "Invalid amount" } };
    }

    // Chống xử lý giao dịch trùng lặp (Idempotency)
    if (tx.status === "paid" || normalizePaymentStatus(order.payment_status) === "paid") {
      return { httpStatus: 200, body: { RspCode: "02", Message: "Order already confirmed" } };
    }

    const isSuccess = rspCode === "00" && transStatus === "00";
    const nextTxStatus = isSuccess ? "paid" : "failed";

    await conn.query(
      `UPDATE payment_transactions
       SET status = ?, gateway_trans_id = ?, ipn_payload_json = ?, updated_at = NOW()
       WHERE id = ?`,
      [nextTxStatus, gatewayTransId, JSON.stringify(params), tx.id]
    );

    if (isSuccess) {
      await conn.query(
        `UPDATE orders
         SET payment_status = 'paid', payment_provider = 'vnpay', payment_ref = ?, updated_at = NOW()
         WHERE id = ?`,
        [txnRef, order.id]
      );
    }

    return {
      httpStatus: 200,
      body: { RspCode: "00", Message: "Confirm Success", paid: isSuccess, orderCode: order.order_code, txnRef }
    };
  });
}

async function processMomoIpn(body) {
  if (!verifyMomoIpnSignature(body)) {
    return { httpStatus: 400, body: { resultCode: 97, message: "Invalid signature" } };
  }

  const txnRef = String(body.orderId || "").trim();
  const amount = Number(body.amount);
  const resultCode = Number(body.resultCode);
  const gatewayTransId = String(body.transId || `MOMO${Date.now()}`);

  if (!txnRef) {
    return { httpStatus: 404, body: { resultCode: 1, message: "Transaction not found" } };
  }

  return db.withTransaction(async (conn) => {
    const [txRows] = await conn.query(
      "SELECT * FROM payment_transactions WHERE txn_ref = ? AND provider = 'momo' FOR UPDATE",
      [txnRef]
    );
    if (!txRows || txRows.length === 0) {
      return { httpStatus: 404, body: { resultCode: 1, message: "Transaction not found" } };
    }

    const tx = txRows[0];
    const [oRows] = await conn.query("SELECT * FROM orders WHERE id = ? FOR UPDATE", [tx.order_id]);
    if (!oRows || oRows.length === 0) {
      return { httpStatus: 404, body: { resultCode: 1, message: "Order not found" } };
    }
    const order = oRows[0];

    if (!Number.isFinite(amount) || amount !== Math.round(Number(tx.amount))) {
      return { httpStatus: 400, body: { resultCode: 4, message: "Invalid amount" } };
    }

    // Chống xử lý trùng lặp (Idempotency)
    if (tx.status === "paid" || normalizePaymentStatus(order.payment_status) === "paid") {
      return {
        httpStatus: 200,
        body: { resultCode: 0, alreadyProcessed: true, message: "Order already confirmed" }
      };
    }

    const isSuccess = resultCode === 0;
    const nextTxStatus = isSuccess ? "paid" : "failed";

    await conn.query(
      `UPDATE payment_transactions
       SET status = ?, gateway_trans_id = ?, ipn_payload_json = ?, updated_at = NOW()
       WHERE id = ?`,
      [nextTxStatus, gatewayTransId, JSON.stringify(body), tx.id]
    );

    if (isSuccess) {
      await conn.query(
        `UPDATE orders
         SET payment_status = 'paid', payment_provider = 'momo', payment_ref = ?, updated_at = NOW()
         WHERE id = ?`,
        [txnRef, order.id]
      );
    }

    return {
      httpStatus: 200,
      body: { resultCode: 0, message: "Confirm Success", paid: isSuccess, orderCode: order.order_code, txnRef }
    };
  });
}

// Tạo phiên giao dịch cổng thanh toán thực tế / Sandbox ký HMAC cho đơn hàng
app.post("/api/payments/create", attachOptionalAuth, requireAuth, async (req, res) => {
  const { orderId, provider = "vnpay" } = req.body || {};
  const safeProvider = provider === "momo" ? "momo" : "vnpay";

  if (!orderId) {
    return res.status(400).json({ status: "error", message: "Thiếu mã đơn hàng để khởi tạo thanh toán." });
  }

  try {
    await ensureCmsReady();
    const found = await fetchOrderByIdentifier(orderId);
    if (!found) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy đơn hàng." });
    }

    const order = found.row;
    const isAdmin = req.user.role === "admin";
    if (!isAdmin && Number(order.user_id) !== Number(req.user.id)) {
      return res.status(403).json({ status: "error", message: "Bạn không có quyền thanh toán đơn hàng này." });
    }
    if (normalizeOrderStatus(order.order_status) === "cancelled") {
      return res.status(400).json({ status: "error", message: "Đơn hàng đã hủy, không thể tạo giao dịch thanh toán." });
    }
    if (normalizePaymentStatus(order.payment_status) === "paid") {
      return res.status(409).json({ status: "error", message: "Đơn hàng này đã được thanh toán trước đó." });
    }

    const amount = Math.round(Number(order.total_amount) || 0);
    if (amount <= 0) {
      return res.status(400).json({ status: "error", message: "Số tiền thanh toán không hợp lệ." });
    }

    const randSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
    const txnRef = `HK${safeProvider.toUpperCase()}${order.id}${Date.now().toString().slice(-6)}${randSuffix}`;
    const orderInfo = `Thanh toan don hang ${order.order_code} tai HK Store`;
    let payUrl = "";
    let signature = "";
    let mode = "sandbox";

    if (safeProvider === "vnpay") {
      const hasLiveKeys = Boolean(VNPAY_CONFIG.tmnCode && VNPAY_CONFIG.hashSecret);
      mode = hasLiveKeys ? "live" : "sandbox";
      const clientIp = String(req.headers["x-forwarded-for"] || req.ip || "127.0.0.1").split(",")[0].trim();
      const vnpParams = {
        vnp_Version: "2.1.0",
        vnp_Command: "pay",
        vnp_TmnCode: VNPAY_CONFIG.tmnCode || "HKSTORE_SANDBOX",
        vnp_Locale: "vn",
        vnp_CurrCode: "VND",
        vnp_TxnRef: txnRef,
        vnp_OrderInfo: orderInfo,
        vnp_OrderType: "fashion",
        vnp_Amount: amount * 100,
        vnp_ReturnUrl: `${PUBLIC_API_BASE_URL}/api/payments/vnpay/return`,
        vnp_IpAddr: clientIp === "::1" ? "127.0.0.1" : clientIp,
        vnp_CreateDate: formatVnpayDate(new Date())
      };
      signature = signVnpayParams(vnpParams);
      const signedQuery = `${buildVnpaySignData(vnpParams)}&vnp_SecureHash=${signature}`;
      payUrl = `${VNPAY_CONFIG.url}?${signedQuery}`;
    } else {
      const hasLiveKeys = Boolean(MOMO_CONFIG.partnerCode && MOMO_CONFIG.accessKey && MOMO_CONFIG.secretKey);
      mode = hasLiveKeys ? "live" : "sandbox";
      const momoPayload = {
        partnerCode: MOMO_CONFIG.partnerCode || "MOMO_HKSTORE_SANDBOX",
        accessKey: MOMO_CONFIG.accessKey || "MOMO_SANDBOX_ACCESS",
        requestId: txnRef,
        amount,
        orderId: txnRef,
        orderInfo,
        redirectUrl: `${PUBLIC_API_BASE_URL}/api/payments/momo/return`,
        ipnUrl: `${PUBLIC_API_BASE_URL}/api/payments/momo/ipn`,
        extraData: Buffer.from(JSON.stringify({ orderCode: order.order_code })).toString("base64"),
        requestType: "captureWallet",
        lang: "vi"
      };
      signature = signMomoCreatePayload(momoPayload);
      momoPayload.signature = signature;

      if (hasLiveKeys) {
        const momoRes = await fetch(MOMO_CONFIG.endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(momoPayload)
        });
        const momoData = await momoRes.json().catch(() => ({}));
        if (!momoRes.ok || Number(momoData.resultCode) !== 0 || !momoData.payUrl) {
          return res.status(502).json({
            status: "error",
            message: momoData.message || "Không thể khởi tạo giao dịch từ cổng MoMo."
          });
        }
        payUrl = momoData.payUrl;
      } else {
        payUrl = `${MOMO_CONFIG.endpoint}?orderId=${encodeURIComponent(txnRef)}&amount=${amount}&signature=${signature}`;
      }
    }

    await db.query(
      `INSERT INTO payment_transactions (order_id, order_code, provider, txn_ref, amount, currency, status, mode, signature, pay_url)
       VALUES (?, ?, ?, ?, ?, 'VND', 'initiated', ?, ?, ?)`,
      [order.id, order.order_code, safeProvider, txnRef, amount, mode, signature, payUrl]
    );

    await db.query(
      "UPDATE orders SET payment_method = 'gateway', payment_provider = ?, payment_ref = ?, updated_at = NOW() WHERE id = ?",
      [safeProvider, txnRef, order.id]
    );

    res.status(201).json({
      status: "ok",
      transaction: {
        txnRef,
        orderId: order.order_code,
        provider: safeProvider,
        amount,
        currency: "VND",
        mode,
        signatureAlgorithm: safeProvider === "vnpay" ? "HMAC-SHA512" : "HMAC-SHA256",
        signaturePreview: `${signature.slice(0, 12)}...${signature.slice(-8)}`,
        payUrl,
        expiresInSeconds: 60
      },
      message: `Đã khởi tạo giao dịch ${safeProvider.toUpperCase()} ký số thành công.`
    });
  } catch (err) {
    sendServerError(res, "POST /api/payments/create", err);
  }
});

// VNPay IPN Webhook (GET & POST theo chuẩn VNPay v2.1.0)
app.get("/api/payments/vnpay/ipn", async (req, res) => {
  try {
    const out = await processVnpayIpn(req.query || {});
    return res.status(out.httpStatus).json(out.body);
  } catch (err) {
    return res.status(200).json({ RspCode: "99", Message: "Unknown error" });
  }
});

app.post("/api/payments/vnpay/ipn", async (req, res) => {
  try {
    const payload = Object.keys(req.body || {}).length > 0 ? req.body : req.query || {};
    const out = await processVnpayIpn(payload);
    return res.status(out.httpStatus).json(out.body);
  } catch (err) {
    return res.status(200).json({ RspCode: "99", Message: "Unknown error" });
  }
});

// MoMo IPN Webhook (POST theo chuẩn MoMo v2)
app.post("/api/payments/momo/ipn", async (req, res) => {
  try {
    const out = await processMomoIpn(req.body || {});
    return res.status(out.httpStatus).json(out.body);
  } catch (err) {
    return res.status(500).json({ resultCode: 99, message: "Internal error" });
  }
});

// VNPay & MoMo Return URLs (sau khi người dùng thanh toán xong ở cổng thật)
app.get("/api/payments/vnpay/return", async (req, res) => {
  try {
    const out = await processVnpayIpn(req.query || {});
    const orderCode = (out.body && out.body.orderCode) || "";
    const ok = out.body && (out.body.RspCode === "00" || out.body.RspCode === "02");
    return res.redirect(
      `${FRONTEND_BASE_URL}/order-success.html?orderId=${encodeURIComponent(orderCode)}&gateway=vnpay&status=${ok ? "paid" : "failed"}`
    );
  } catch (err) {
    return res.redirect(`${FRONTEND_BASE_URL}/account.html`);
  }
});

app.get("/api/payments/momo/return", async (req, res) => {
  const orderCode = String((req.query && req.query.orderId) || "");
  const ok = String((req.query && req.query.resultCode) || "") === "0";
  return res.redirect(
    `${FRONTEND_BASE_URL}/order-success.html?orderId=${encodeURIComponent(orderCode)}&gateway=momo&status=${ok ? "paid" : "failed"}`
  );
});

// Sandbox Signed IPN Trigger: Ký payload chuẩn VNPay/MoMo trên server và chạy qua chính hàm xác thực IPN
app.post("/api/payments/sandbox/confirm", attachOptionalAuth, requireAuth, async (req, res) => {
  const { txnRef, outcome = "success" } = req.body || {};
  const cleanRef = String(txnRef || "").trim();
  if (!cleanRef) {
    return res.status(400).json({ status: "error", message: "Thiếu mã giao dịch (txnRef)." });
  }

  try {
    const txRows = await db.query("SELECT * FROM payment_transactions WHERE txn_ref = ? LIMIT 1", [cleanRef]);
    if (!txRows || txRows.length === 0) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy phiên giao dịch thanh toán." });
    }
    const tx = txRows[0];
    if (tx.mode === "live") {
      return res.status(403).json({
        status: "error",
        message: "Giao dịch đang chạy chế độ Live/Merchant thật — chỉ chấp nhận IPN trực tiếp từ cổng thanh toán."
      });
    }

    const found = await fetchOrderByIdentifier(tx.order_id);
    if (!found) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy đơn hàng tương ứng." });
    }
    if (req.user.role !== "admin" && Number(found.row.user_id) !== Number(req.user.id)) {
      return res.status(403).json({ status: "error", message: "Bạn không có quyền xác nhận giao dịch này." });
    }

    const isSuccess = outcome === "success";
    let ipnResult;

    if (tx.provider === "vnpay") {
      const vnpPayload = {
        vnp_TmnCode: VNPAY_CONFIG.tmnCode || "HKSTORE_SANDBOX",
        vnp_Amount: Math.round(Number(tx.amount) * 100),
        vnp_BankCode: "NCB",
        vnp_OrderInfo: `Thanh toan don hang ${tx.order_code} tai HK Store`,
        vnp_PayDate: formatVnpayDate(new Date()),
        vnp_ResponseCode: isSuccess ? "00" : "24",
        vnp_TransactionStatus: isSuccess ? "00" : "02",
        vnp_TransactionNo: String(crypto.randomInt(10000000, 99999999)),
        vnp_TxnRef: tx.txn_ref
      };
      vnpPayload.vnp_SecureHash = signVnpayParams(vnpPayload);
      ipnResult = await processVnpayIpn(vnpPayload);
    } else {
      const momoPayload = {
        partnerCode: MOMO_CONFIG.partnerCode || "MOMO_HKSTORE_SANDBOX",
        orderId: tx.txn_ref,
        requestId: tx.txn_ref,
        amount: Math.round(Number(tx.amount)),
        orderInfo: `Thanh toan don hang ${tx.order_code} tai HK Store`,
        orderType: "momo_wallet",
        transId: crypto.randomInt(1000000000, 9999999999),
        resultCode: isSuccess ? 0 : 1006,
        message: isSuccess ? "Successful." : "Transaction declined by user.",
        payType: "qr",
        responseTime: Date.now(),
        extraData: ""
      };
      momoPayload.signature = signMomoIpnPayload(momoPayload);
      ipnResult = await processMomoIpn(momoPayload);
    }

    const updatedOrder = await fetchOrderByIdentifier(tx.order_id);
    return res.status(ipnResult.httpStatus).json({
      status: isSuccess ? "ok" : "error",
      ipn: ipnResult.body,
      order: updatedOrder ? updatedOrder.dto : found.dto,
      message: isSuccess
        ? `Xác thực chữ ký IPN ${tx.provider.toUpperCase()} thành công — Đơn hàng đã thanh toán!`
        : `Giao dịch ${tx.provider.toUpperCase()} không thành công (IPN đã ghi nhận thất bại).`
    });
  } catch (err) {
    sendServerError(res, "POST /api/payments/sandbox/confirm", err);
  }
});

// Hoàn tiền qua cổng thanh toán (chỉ Admin, chống hoàn tiền trùng lặp bằng SELECT ... FOR UPDATE)
app.post("/api/payments/refund", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  const { orderId, reason = "Admin xác nhận hoàn tiền đơn hàng" } = req.body || {};
  if (!orderId) {
    return res.status(400).json({ status: "error", message: "Thiếu mã đơn hàng cần hoàn tiền." });
  }

  try {
    const out = await db.withTransaction(async (conn) => {
      const isNumeric = /^\d+$/.test(String(orderId));
      const [oRows] = isNumeric
        ? await conn.query("SELECT * FROM orders WHERE id = ? OR order_code = ? FOR UPDATE", [Number(orderId), orderId])
        : await conn.query("SELECT * FROM orders WHERE order_code = ? FOR UPDATE", [orderId]);

      if (!oRows || oRows.length === 0) {
        const err = new Error("Không tìm thấy đơn hàng.");
        err.statusCode = 404;
        throw err;
      }

      const order = oRows[0];
      const payStatus = normalizePaymentStatus(order.payment_status);
      if (payStatus === "refunded") {
        const err = new Error("Đơn hàng này đã được hoàn tiền trước đó (chống hoàn tiền trùng lặp).");
        err.statusCode = 409;
        throw err;
      }
      if (payStatus !== "paid" && payStatus !== "refund_pending") {
        const err = new Error("Chỉ có thể hoàn tiền cho đơn hàng đã thanh toán hoặc đang chờ hoàn tiền.");
        err.statusCode = 400;
        throw err;
      }

      const [txRows] = await conn.query(
        "SELECT * FROM payment_transactions WHERE order_id = ? AND status IN ('paid', 'refund_pending') ORDER BY id DESC LIMIT 1 FOR UPDATE",
        [order.id]
      );

      const provider = (txRows && txRows[0] && txRows[0].provider) || order.payment_provider || "vnpay";
      const refundRef = `REF-${String(provider).toUpperCase()}-${order.id}-${Date.now()}`;
      const refundSignature = crypto
        .createHmac("sha512", getVnpaySigningSecret())
        .update(`${refundRef}|${order.order_code}|${order.total_amount}|${reason}`)
        .digest("hex");

      if (txRows && txRows.length > 0) {
        await conn.query(
          `UPDATE payment_transactions
           SET status = 'refunded', refund_ref = ?, refund_reason = ?, refunded_at = NOW(), updated_at = NOW()
           WHERE id = ?`,
          [refundRef, String(reason).slice(0, 255), txRows[0].id]
        );
      }

      await conn.query("UPDATE orders SET payment_status = 'refunded', updated_at = NOW() WHERE id = ?", [order.id]);

      const [refreshed] = await conn.query(
        `SELECT o.*, u.full_name AS user_full_name, u.email AS user_email, u.phone AS user_phone
         FROM orders o LEFT JOIN users u ON o.user_id = u.id WHERE o.id = ? LIMIT 1`,
        [order.id]
      );
      const [items] = await conn.query("SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC", [order.id]);
      return {
        refundRef,
        provider,
        refundSignature: `${refundSignature.slice(0, 16)}...`,
        order: mapOrderRow(refreshed[0], items)
      };
    });

    res.json({
      status: "ok",
      ...out,
      message: `Đã hoàn tiền qua cổng ${String(out.provider).toUpperCase()} thành công (Mã hoàn: ${out.refundRef})!`
    });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ status: "error", message: err.message });
    }
    sendServerError(res, "POST /api/payments/refund", err);
  }
});

app.get("/api/payments/order/:id", attachOptionalAuth, requireAuth, async (req, res) => {
  try {
    const found = await fetchOrderByIdentifier(req.params.id);
    if (!found) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy đơn hàng." });
    }
    if (req.user.role !== "admin" && Number(found.row.user_id) !== Number(req.user.id)) {
      return res.status(403).json({ status: "error", message: "Bạn không có quyền xem giao dịch đơn hàng này." });
    }
    const rows = await db.query("SELECT * FROM payment_transactions WHERE order_id = ? ORDER BY id DESC", [found.row.id]);
    res.json({ status: "ok", transactions: rows });
  } catch (err) {
    sendServerError(res, "GET /api/payments/order/:id", err);
  }
});

// -----------------------------------------------------------------------------
// 11. VOUCHER GIẢM GIÁ & FLASH SALE THEO KHUNG GIỜ
// -----------------------------------------------------------------------------
app.get("/api/vouchers", async (req, res) => {
  try {
    await ensureCmsReady();
    const rows = await db.query(
      `SELECT id, code, title, discount_type, discount_value, max_discount, min_order_amount, usage_limit, used_count, starts_at, ends_at
       FROM vouchers
       WHERE is_active = 1 AND (starts_at IS NULL OR starts_at <= NOW()) AND (ends_at IS NULL OR ends_at >= NOW()) AND used_count < usage_limit
       ORDER BY min_order_amount ASC`
    );
    res.json({
      status: "ok",
      vouchers: rows.map((v) => ({
        id: String(v.id),
        code: v.code,
        title: v.title,
        discountType: v.discount_type,
        discountValue: Number(v.discount_value),
        maxDiscount: v.max_discount !== null ? Number(v.max_discount) : null,
        minOrderAmount: Number(v.min_order_amount),
        remaining: Math.max(0, Number(v.usage_limit) - Number(v.used_count)),
        endsAt: normalizeDateToIso(v.ends_at)
      }))
    });
  } catch (err) {
    sendServerError(res, "GET /api/vouchers", err);
  }
});

app.post("/api/vouchers/validate", async (req, res) => {
  const { code = "", subtotal = 0 } = req.body || {};
  const cleanCode = String(code || "").trim().toUpperCase();
  const numSubtotal = Number(subtotal) || 0;
  if (!cleanCode) {
    return res.status(400).json({ status: "error", message: "Vui lòng nhập mã giảm giá." });
  }

  try {
    await ensureCmsReady();
    const rows = await db.query("SELECT * FROM vouchers WHERE code = ? LIMIT 1", [cleanCode]);
    const shippingFee = numSubtotal >= 500000 || numSubtotal === 0 ? 0 : 30000;
    const evalRes = evaluateVoucher(rows && rows[0], numSubtotal, shippingFee);
    if (!evalRes.valid) {
      return res.status(400).json({ status: "error", message: evalRes.message });
    }
    res.json({
      status: "ok",
      voucher: evalRes,
      finalTotal: Math.max(0, numSubtotal + shippingFee - evalRes.discountAmount),
      message: `Áp dụng mã ${evalRes.code} thành công (-${evalRes.discountAmount.toLocaleString("vi-VN")}₫)!`
    });
  } catch (err) {
    sendServerError(res, "POST /api/vouchers/validate", err);
  }
});

function mapFlashSaleRow(fs) {
  const imgs = parseImagesJson(fs.images_json, fs.thumbnail_url);
  const limit = Number(fs.flash_stock_limit) || 0;
  const sold = Number(fs.flash_sold_count) || 0;
  return {
    id: String(fs.id),
    productId: String(fs.product_id),
    productName: fs.product_name || "",
    image: imgs[0],
    title: fs.title || "FLASH SALE",
    originalPrice: Number(fs.base_price) || 0,
    salePrice: Number(fs.sale_price) || 0,
    flashStockLimit: limit,
    flashSoldCount: sold,
    remaining: Math.max(0, limit - sold),
    isActive: Boolean(fs.is_active),
    startsAt: normalizeDateToIso(fs.starts_at),
    endsAt: normalizeDateToIso(fs.ends_at)
  };
}

function mapVoucherRow(v) {
  const limit = Number(v.usage_limit) || 0;
  const used = Number(v.used_count) || 0;
  return {
    id: String(v.id),
    code: v.code,
    title: v.title || "",
    discountType: v.discount_type || "percent",
    discountValue: Number(v.discount_value) || 0,
    maxDiscount: v.max_discount !== null && v.max_discount !== undefined ? Number(v.max_discount) : null,
    minOrderAmount: Number(v.min_order_amount) || 0,
    usageLimit: limit,
    usedCount: used,
    remaining: Math.max(0, limit - used),
    isActive: Boolean(v.is_active),
    startsAt: normalizeDateToIso(v.starts_at),
    endsAt: normalizeDateToIso(v.ends_at)
  };
}

function toMysqlDateTime(raw) {
  if (!raw) return null;
  const d = new Date(raw);
  if (isNaN(d.getTime())) return null;
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

app.get("/api/flash-sales/active", async (req, res) => {
  try {
    await ensureCmsReady();
    const rows = await db.query(
      `SELECT fs.*, p.name AS product_name, p.base_price, p.thumbnail_url, p.images_json
       FROM flash_sales fs
       INNER JOIN products p ON p.id = fs.product_id AND p.is_active = 1
       WHERE fs.is_active = 1 AND fs.starts_at <= NOW() AND fs.ends_at >= NOW()
       ORDER BY fs.ends_at ASC, fs.id ASC`
    );
    res.json({
      status: "ok",
      flashSales: rows.map(mapFlashSaleRow)
    });
  } catch (err) {
    sendServerError(res, "GET /api/flash-sales/active", err);
  }
});

// --- ADMIN CRUD: FLASH SALE THEO ĐỢT SỰ KIỆN ---
app.get("/api/admin/flash-sales", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const rows = await db.query(
      `SELECT fs.*, p.name AS product_name, p.base_price, p.thumbnail_url, p.images_json
       FROM flash_sales fs
       LEFT JOIN products p ON p.id = fs.product_id
       ORDER BY fs.is_active DESC, fs.ends_at DESC, fs.id DESC`
    );
    res.json({ status: "ok", flashSales: rows.map(mapFlashSaleRow) });
  } catch (err) {
    sendServerError(res, "GET /api/admin/flash-sales", err);
  }
});

app.post("/api/admin/flash-sales", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const {
      productId,
      title = "FLASH SALE SỰ KIỆN",
      salePrice,
      flashStockLimit = 10,
      startsAt,
      endsAt,
      isActive = true
    } = req.body || {};

    const pid = Number(productId);
    const numSalePrice = Number(salePrice);
    const numLimit = parseInt(flashStockLimit, 10);
    const startSql = toMysqlDateTime(startsAt) || toMysqlDateTime(new Date());
    const endSql = toMysqlDateTime(endsAt);

    if (!Number.isInteger(pid) || pid <= 0) {
      return res.status(400).json({ status: "error", message: "Vui lòng chọn sản phẩm hợp lệ cho Flash Sale." });
    }
    const pRows = await db.query("SELECT id, name, base_price FROM products WHERE id = ? LIMIT 1", [pid]);
    if (!pRows || pRows.length === 0) {
      return res.status(404).json({ status: "error", message: "Sản phẩm không tồn tại." });
    }
    const basePrice = Number(pRows[0].base_price) || 0;
    if (!Number.isFinite(numSalePrice) || numSalePrice <= 0 || numSalePrice >= basePrice) {
      return res.status(400).json({
        status: "error",
        message: `Giá Flash Sale phải lớn hơn 0 và thấp hơn giá gốc (${basePrice.toLocaleString("vi-VN")}₫).`
      });
    }
    if (!Number.isInteger(numLimit) || numLimit <= 0) {
      return res.status(400).json({ status: "error", message: "Số suất Flash Sale phải là số nguyên dương." });
    }
    if (!endSql || new Date(endsAt).getTime() <= new Date(startsAt || Date.now()).getTime()) {
      return res.status(400).json({ status: "error", message: "Thời gian kết thúc Flash Sale phải sau thời gian bắt đầu." });
    }

    const ins = await db.query(
      `INSERT INTO flash_sales (product_id, title, sale_price, flash_stock_limit, flash_sold_count, starts_at, ends_at, is_active)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
      [pid, String(title || "FLASH SALE SỰ KIỆN").trim().slice(0, 150), numSalePrice, numLimit, startSql, endSql, isActive ? 1 : 0]
    );
    const [created] = await db.query(
      `SELECT fs.*, p.name AS product_name, p.base_price, p.thumbnail_url, p.images_json
       FROM flash_sales fs LEFT JOIN products p ON p.id = fs.product_id WHERE fs.id = ? LIMIT 1`,
      [ins.insertId]
    );
    res.status(201).json({ status: "ok", flashSale: mapFlashSaleRow(created), message: "Đã tạo chương trình Flash Sale thành công!" });
  } catch (err) {
    sendServerError(res, "POST /api/admin/flash-sales", err);
  }
});

app.put("/api/admin/flash-sales/:id", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ status: "error", message: "ID Flash Sale không hợp lệ." });

    const existingRows = await db.query("SELECT * FROM flash_sales WHERE id = ? LIMIT 1", [id]);
    if (!existingRows || existingRows.length === 0) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy chương trình Flash Sale." });
    }
    const ex = existingRows[0];
    const body = req.body || {};

    const pid = body.productId !== undefined ? Number(body.productId) : Number(ex.product_id);
    const pRows = await db.query("SELECT id, base_price FROM products WHERE id = ? LIMIT 1", [pid]);
    if (!pRows || pRows.length === 0) {
      return res.status(404).json({ status: "error", message: "Sản phẩm không tồn tại." });
    }
    const basePrice = Number(pRows[0].base_price) || 0;
    const numSalePrice = body.salePrice !== undefined ? Number(body.salePrice) : Number(ex.sale_price);
    const numLimit = body.flashStockLimit !== undefined ? parseInt(body.flashStockLimit, 10) : Number(ex.flash_stock_limit);
    const numSold = body.flashSoldCount !== undefined ? Math.max(0, parseInt(body.flashSoldCount, 10) || 0) : Number(ex.flash_sold_count);
    const nextTitle = body.title !== undefined ? String(body.title).trim().slice(0, 150) : ex.title;
    const startSql = body.startsAt !== undefined ? toMysqlDateTime(body.startsAt) : toMysqlDateTime(ex.starts_at);
    const endSql = body.endsAt !== undefined ? toMysqlDateTime(body.endsAt) : toMysqlDateTime(ex.ends_at);
    const nextActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : ex.is_active;

    if (!Number.isFinite(numSalePrice) || numSalePrice <= 0 || numSalePrice >= basePrice) {
      return res.status(400).json({
        status: "error",
        message: `Giá Flash Sale phải lớn hơn 0 và thấp hơn giá gốc (${basePrice.toLocaleString("vi-VN")}₫).`
      });
    }
    if (!Number.isInteger(numLimit) || numLimit <= 0) {
      return res.status(400).json({ status: "error", message: "Số suất Flash Sale phải là số nguyên dương." });
    }
    if (!startSql || !endSql) {
      return res.status(400).json({ status: "error", message: "Thời gian bắt đầu / kết thúc không hợp lệ." });
    }

    await db.query(
      `UPDATE flash_sales
       SET product_id = ?, title = ?, sale_price = ?, flash_stock_limit = ?, flash_sold_count = ?, starts_at = ?, ends_at = ?, is_active = ?, updated_at = NOW()
       WHERE id = ?`,
      [pid, nextTitle, numSalePrice, numLimit, numSold, startSql, endSql, nextActive, id]
    );
    const [updated] = await db.query(
      `SELECT fs.*, p.name AS product_name, p.base_price, p.thumbnail_url, p.images_json
       FROM flash_sales fs LEFT JOIN products p ON p.id = fs.product_id WHERE fs.id = ? LIMIT 1`,
      [id]
    );
    res.json({ status: "ok", flashSale: mapFlashSaleRow(updated), message: "Đã cập nhật chương trình Flash Sale!" });
  } catch (err) {
    sendServerError(res, "PUT /api/admin/flash-sales/:id", err);
  }
});

app.delete("/api/admin/flash-sales/:id", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ status: "error", message: "ID Flash Sale không hợp lệ." });
    await db.query("DELETE FROM flash_sales WHERE id = ?", [id]);
    res.json({ status: "ok", deletedId: String(id), message: "Đã xóa chương trình Flash Sale!" });
  } catch (err) {
    sendServerError(res, "DELETE /api/admin/flash-sales/:id", err);
  }
});

// --- ADMIN CRUD: MÃ GIẢM GIÁ (VOUCHER) ---
app.get("/api/admin/vouchers", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const rows = await db.query("SELECT * FROM vouchers ORDER BY is_active DESC, id DESC");
    res.json({ status: "ok", vouchers: rows.map(mapVoucherRow) });
  } catch (err) {
    sendServerError(res, "GET /api/admin/vouchers", err);
  }
});

app.post("/api/admin/vouchers", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const {
      code,
      title = "",
      discountType = "percent",
      discountValue = 0,
      maxDiscount = null,
      minOrderAmount = 0,
      usageLimit = 100,
      startsAt = null,
      endsAt = null,
      isActive = true
    } = req.body || {};

    const cleanCode = String(code || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "");
    if (cleanCode.length < 3) {
      return res.status(400).json({ status: "error", message: "Mã Voucher phải có tối thiểu 3 ký tự (chữ in hoa, số, - hoặc _)." });
    }
    const allowedTypes = new Set(["percent", "fixed", "freeship"]);
    const safeType = allowedTypes.has(discountType) ? discountType : "percent";
    const numVal = Number(discountValue);
    if (!Number.isFinite(numVal) || numVal <= 0 || (safeType === "percent" && numVal > 90)) {
      return res.status(400).json({
        status: "error",
        message: safeType === "percent" ? "Phần trăm giảm giá phải từ 1% đến 90%." : "Giá trị giảm giá phải lớn hơn 0."
      });
    }
    const numMax = maxDiscount !== null && maxDiscount !== "" && maxDiscount !== undefined ? Number(maxDiscount) : null;
    const numMin = Math.max(0, Number(minOrderAmount) || 0);
    const numLimit = Math.max(1, parseInt(usageLimit, 10) || 100);
    const startSql = toMysqlDateTime(startsAt);
    const endSql = toMysqlDateTime(endsAt);

    const dup = await db.query("SELECT id FROM vouchers WHERE code = ? LIMIT 1", [cleanCode]);
    if (dup && dup.length > 0) {
      return res.status(409).json({ status: "error", message: `Mã Voucher "${cleanCode}" đã tồn tại.` });
    }

    const cleanTitle =
      String(title || "").trim() ||
      (safeType === "percent"
        ? `Giảm ${numVal}%${numMax ? ` (tối đa ${numMax.toLocaleString("vi-VN")}₫)` : ""}`
        : safeType === "freeship"
        ? "Miễn phí vận chuyển"
        : `Giảm ${numVal.toLocaleString("vi-VN")}₫`);

    const ins = await db.query(
      `INSERT INTO vouchers (code, title, discount_type, discount_value, max_discount, min_order_amount, usage_limit, used_count, starts_at, ends_at, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      [cleanCode, cleanTitle.slice(0, 150), safeType, numVal, numMax, numMin, numLimit, startSql, endSql, isActive ? 1 : 0]
    );
    const [created] = await db.query("SELECT * FROM vouchers WHERE id = ? LIMIT 1", [ins.insertId]);
    res.status(201).json({ status: "ok", voucher: mapVoucherRow(created), message: `Đã tạo mã Voucher ${cleanCode} thành công!` });
  } catch (err) {
    sendServerError(res, "POST /api/admin/vouchers", err);
  }
});

app.put("/api/admin/vouchers/:id", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ status: "error", message: "ID Voucher không hợp lệ." });

    const rows = await db.query("SELECT * FROM vouchers WHERE id = ? LIMIT 1", [id]);
    if (!rows || rows.length === 0) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy mã Voucher." });
    }
    const ex = rows[0];
    const body = req.body || {};

    const cleanCode =
      body.code !== undefined
        ? String(body.code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "")
        : ex.code;
    if (cleanCode.length < 3) {
      return res.status(400).json({ status: "error", message: "Mã Voucher phải có tối thiểu 3 ký tự." });
    }
    const dup = await db.query("SELECT id FROM vouchers WHERE code = ? AND id <> ? LIMIT 1", [cleanCode, id]);
    if (dup && dup.length > 0) {
      return res.status(409).json({ status: "error", message: `Mã Voucher "${cleanCode}" đã tồn tại.` });
    }

    const allowedTypes = new Set(["percent", "fixed", "freeship"]);
    const safeType = body.discountType !== undefined && allowedTypes.has(body.discountType) ? body.discountType : ex.discount_type;
    const numVal = body.discountValue !== undefined ? Number(body.discountValue) : Number(ex.discount_value);
    if (!Number.isFinite(numVal) || numVal <= 0 || (safeType === "percent" && numVal > 90)) {
      return res.status(400).json({ status: "error", message: "Giá trị giảm giá không hợp lệ." });
    }
    const numMax =
      body.maxDiscount !== undefined
        ? body.maxDiscount === "" || body.maxDiscount === null
          ? null
          : Number(body.maxDiscount)
        : ex.max_discount;
    const numMin = body.minOrderAmount !== undefined ? Math.max(0, Number(body.minOrderAmount) || 0) : Number(ex.min_order_amount);
    const numLimit = body.usageLimit !== undefined ? Math.max(1, parseInt(body.usageLimit, 10) || 1) : Number(ex.usage_limit);
    const startSql = body.startsAt !== undefined ? toMysqlDateTime(body.startsAt) : toMysqlDateTime(ex.starts_at);
    const endSql = body.endsAt !== undefined ? toMysqlDateTime(body.endsAt) : toMysqlDateTime(ex.ends_at);
    const nextActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : ex.is_active;
    const nextTitle = body.title !== undefined ? String(body.title).trim().slice(0, 150) : ex.title;

    await db.query(
      `UPDATE vouchers
       SET code = ?, title = ?, discount_type = ?, discount_value = ?, max_discount = ?, min_order_amount = ?, usage_limit = ?, starts_at = ?, ends_at = ?, is_active = ?, updated_at = NOW()
       WHERE id = ?`,
      [cleanCode, nextTitle, safeType, numVal, numMax, numMin, numLimit, startSql, endSql, nextActive, id]
    );
    const [updated] = await db.query("SELECT * FROM vouchers WHERE id = ? LIMIT 1", [id]);
    res.json({ status: "ok", voucher: mapVoucherRow(updated), message: "Đã cập nhật mã Voucher!" });
  } catch (err) {
    sendServerError(res, "PUT /api/admin/vouchers/:id", err);
  }
});

app.delete("/api/admin/vouchers/:id", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ status: "error", message: "ID Voucher không hợp lệ." });
    await db.query("DELETE FROM vouchers WHERE id = ?", [id]);
    res.json({ status: "ok", deletedId: String(id), message: "Đã xóa mã Voucher!" });
  } catch (err) {
    sendServerError(res, "DELETE /api/admin/vouchers/:id", err);
  }
});

// --- HOME SHOWCASES: QUẢN LÝ MỤC 'SẢN PHẨM MỚI VỀ' & 'SẢN PHẨM BÁN CHẠY NHẤT' ---
function mapHomeShowcaseRow(r) {
  const imgs = parseImagesJson(r.images_json, r.thumbnail_url);
  return {
    id: String(r.id),
    section: r.section === "best_sellers" ? "best_sellers" : "new_arrivals",
    productId: String(r.product_id),
    productName: r.product_name || "",
    image: imgs[0],
    price: Number(r.base_price) || 0,
    originalPrice: r.original_price !== null && r.original_price !== undefined ? Number(r.original_price) : null,
    badge: r.badge || null,
    sortOrder: Number(r.sort_order) || 0,
    isActive: Boolean(r.is_active),
    createdAt: normalizeDateToIso(r.created_at)
  };
}

app.get("/api/home-showcases", async (req, res) => {
  try {
    await ensureCmsReady();
    const rows = await db.query(
      `SELECT hs.*, p.name AS product_name, p.base_price, p.original_price, p.badge, p.thumbnail_url, p.images_json
       FROM home_showcases hs
       INNER JOIN products p ON p.id = hs.product_id AND p.is_active = 1
       WHERE hs.is_active = 1
       ORDER BY hs.sort_order ASC, hs.id ASC`
    );
    const grouped = { new_arrivals: [], best_sellers: [] };
    rows.forEach((r) => {
      const m = mapHomeShowcaseRow(r);
      if (m.section === "new_arrivals") grouped.new_arrivals.push(m);
      else if (m.section === "best_sellers") grouped.best_sellers.push(m);
    });
    res.json({ status: "ok", homeShowcases: grouped });
  } catch (err) {
    sendServerError(res, "GET /api/home-showcases", err);
  }
});

app.get("/api/admin/home-showcases", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const rows = await db.query(
      `SELECT hs.*, p.name AS product_name, p.base_price, p.original_price, p.badge, p.thumbnail_url, p.images_json
       FROM home_showcases hs
       LEFT JOIN products p ON p.id = hs.product_id
       ORDER BY hs.section ASC, hs.sort_order ASC, hs.id ASC`
    );
    res.json({ status: "ok", items: rows.map(mapHomeShowcaseRow) });
  } catch (err) {
    sendServerError(res, "GET /api/admin/home-showcases", err);
  }
});

app.post("/api/admin/home-showcases", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const { section, productId, sortOrder = 0, isActive = true } = req.body || {};
    if (section !== "new_arrivals" && section !== "best_sellers") {
      return res.status(400).json({ status: "error", message: "Mục trưng bày không hợp lệ (new_arrivals hoặc best_sellers)." });
    }
    const pid = Number(productId);
    if (!Number.isInteger(pid) || pid <= 0) {
      return res.status(400).json({ status: "error", message: "Vui lòng chọn sản phẩm hợp lệ." });
    }
    const pRows = await db.query("SELECT id FROM products WHERE id = ? LIMIT 1", [pid]);
    if (!pRows || pRows.length === 0) {
      return res.status(404).json({ status: "error", message: "Sản phẩm không tồn tại." });
    }
    const dup = await db.query("SELECT id FROM home_showcases WHERE section = ? AND product_id = ? LIMIT 1", [section, pid]);
    if (dup && dup.length > 0) {
      return res.status(409).json({
        status: "error",
        message: "Sản phẩm này đã có sẵn trong mục trưng bày được chọn."
      });
    }

    const numOrder = parseInt(sortOrder, 10) || 0;
    const ins = await db.query(
      "INSERT INTO home_showcases (section, product_id, sort_order, is_active) VALUES (?, ?, ?, ?)",
      [section, pid, numOrder, isActive ? 1 : 0]
    );
    const [created] = await db.query(
      `SELECT hs.*, p.name AS product_name, p.base_price, p.original_price, p.badge, p.thumbnail_url, p.images_json
       FROM home_showcases hs LEFT JOIN products p ON p.id = hs.product_id WHERE hs.id = ? LIMIT 1`,
      [ins.insertId]
    );
    res.status(201).json({
      status: "ok",
      item: mapHomeShowcaseRow(created),
      message: "Đã thêm sản phẩm vào mục trưng bày Trang chủ!"
    });
  } catch (err) {
    sendServerError(res, "POST /api/admin/home-showcases", err);
  }
});

app.put("/api/admin/home-showcases/:id", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ status: "error", message: "ID mục trưng bày không hợp lệ." });

    const exRows = await db.query("SELECT * FROM home_showcases WHERE id = ? LIMIT 1", [id]);
    if (!exRows || exRows.length === 0) {
      return res.status(404).json({ status: "error", message: "Không tìm thấy bản ghi trưng bày." });
    }
    const ex = exRows[0];
    const body = req.body || {};

    const nextSection =
      body.section === "new_arrivals" || body.section === "best_sellers" ? body.section : ex.section;
    const nextPid = body.productId !== undefined ? Number(body.productId) : Number(ex.product_id);
    if (!Number.isInteger(nextPid) || nextPid <= 0) {
      return res.status(400).json({ status: "error", message: "Sản phẩm không hợp lệ." });
    }
    const dup = await db.query(
      "SELECT id FROM home_showcases WHERE section = ? AND product_id = ? AND id <> ? LIMIT 1",
      [nextSection, nextPid, id]
    );
    if (dup && dup.length > 0) {
      return res.status(409).json({ status: "error", message: "Sản phẩm này đã tồn tại trong mục trưng bày này." });
    }

    const nextOrder = body.sortOrder !== undefined ? parseInt(body.sortOrder, 10) || 0 : Number(ex.sort_order);
    const nextActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : ex.is_active;

    await db.query(
      "UPDATE home_showcases SET section = ?, product_id = ?, sort_order = ?, is_active = ?, updated_at = NOW() WHERE id = ?",
      [nextSection, nextPid, nextOrder, nextActive, id]
    );
    const [updated] = await db.query(
      `SELECT hs.*, p.name AS product_name, p.base_price, p.original_price, p.badge, p.thumbnail_url, p.images_json
       FROM home_showcases hs LEFT JOIN products p ON p.id = hs.product_id WHERE hs.id = ? LIMIT 1`,
      [id]
    );
    res.json({ status: "ok", item: mapHomeShowcaseRow(updated), message: "Đã cập nhật sản phẩm trưng bày Trang chủ!" });
  } catch (err) {
    sendServerError(res, "PUT /api/admin/home-showcases/:id", err);
  }
});

app.delete("/api/admin/home-showcases/:id", attachOptionalAuth, requireAuth, requireAdmin, async (req, res) => {
  try {
    await ensureCmsReady();
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(400).json({ status: "error", message: "ID mục trưng bày không hợp lệ." });
    await db.query("DELETE FROM home_showcases WHERE id = ?", [id]);
    res.json({ status: "ok", deletedId: String(id), message: "Đã gỡ sản phẩm khỏi mục trưng bày Trang chủ!" });
  } catch (err) {
    sendServerError(res, "DELETE /api/admin/home-showcases/:id", err);
  }
});

// -----------------------------------------------------------------------------
// 12. DATABASE RESET & SETUP EXECUTION (DÀNH CHO ADMIN / KHỞI TẠO BAN ĐẦU)
// -----------------------------------------------------------------------------
app.post("/api/admin/run-database-setup", attachOptionalAuth, async (req, res) => {
  try {
    let allowSetup = Boolean(req.user && req.user.role === "admin");
    if (!allowSetup && process.env.NODE_ENV !== "production") {
      // Cho phép khởi tạo lần đầu nếu bảng users chưa tồn tại
      try {
        const uRows = await db.query("SELECT COUNT(*) AS cnt FROM users");
        if (!uRows || Number(uRows[0].cnt) === 0) allowSetup = true;
      } catch (e) {
        allowSetup = true;
      }
    }

    if (!allowSetup) {
      return res.status(403).json({ status: "error", message: "Chỉ Quản trị viên (Admin) mới được phép nạp lại CSDL." });
    }

    const result = await db.runSetupScript();
    const stats = await db.getTableStats();
    res.json({ status: "ok", ...result, stats });
  } catch (err) {
    sendServerError(res, "POST /api/admin/run-database-setup", err);
  }
});

// Khởi động server (chỉ chạy khi gọi trực tiếp bằng node server/index.js)
function startServer() {
  return app.listen(PORT, () => {
    console.log(`=====================================================`);
    console.log(`🚀 HK Store MySQL Backend API running at http://localhost:${PORT}`);
    console.log(`📡 MySQL Health Check Endpoint: http://localhost:${PORT}/api/health`);
    console.log(`🗄️ MySQL Database Target: ${db.dbConfig.database} (${db.dbConfig.host}:${db.dbConfig.port})`);
    console.log(`=====================================================`);
    ensureCmsReady();
  });
}

if (require.main === module) {
  startServer();
}

module.exports = {
  app,
  startServer,
  hashPasswordScrypt,
  verifyPasswordScrypt,
  signToken,
  verifyToken,
  generateNumericOtp,
  hashOtp,
  verifyOtpHash,
  checkRateLimit,
  clearRateLimit,
  resetAllRateLimits,
  resetOtpStores,
  mailTransport,
  signVnpayParams,
  verifyVnpaySignature,
  signMomoCreatePayload,
  signMomoIpnPayload,
  verifyMomoIpnSignature,
  evaluateVoucher
};
