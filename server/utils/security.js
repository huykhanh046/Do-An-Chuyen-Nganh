/**
 * HK STORE - CRYPTO & SECURITY UTILITIES
 * Scrypt password hashing, HMAC-SHA256 tokens, và SHA-256 OTP verification.
 */
const crypto = require("crypto");
const { SESSION_SECRET, TOKEN_TTL_MS } = require("../config/env");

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

function signToken(user, customTtlMs = TOKEN_TTL_MS) {
  const payload = {
    id: Number(user.id),
    email: user.email,
    role: user.role,
    exp: Date.now() + customTtlMs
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

module.exports = {
  hashPasswordScrypt,
  verifyPasswordScrypt,
  signToken,
  verifyToken,
  generateNumericOtp,
  hashOtp,
  verifyOtpHash
};
