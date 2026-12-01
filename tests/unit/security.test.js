const fs = require("fs");
const path = require("path");
const {
  hashPasswordScrypt,
  verifyPasswordScrypt,
  signToken,
  verifyToken,
  generateNumericOtp,
  hashOtp,
  verifyOtpHash,
  checkRateLimit,
  clearRateLimit,
  resetAllRateLimits
} = require("../../server/index");

describe("Security utilities (scrypt, HMAC token, server OTP, rate limiter)", () => {
  afterEach(() => {
    resetAllRateLimits();
  });

  test("hashes and verifies passwords with unique random salts (scrypt)", () => {
    const hash1 = hashPasswordScrypt("Streetwear@2026");
    const hash2 = hashPasswordScrypt("Streetwear@2026");

    expect(hash1).toMatch(/^scrypt\$[a-f0-9]+\$[a-f0-9]+$/);
    expect(hash1).not.toBe(hash2);
    expect(verifyPasswordScrypt("Streetwear@2026", hash1)).toBe(true);
    expect(verifyPasswordScrypt("WrongPassword!", hash1)).toBe(false);
    expect(verifyPasswordScrypt("Streetwear@2026", "invalid-format")).toBe(false);
  });

  test("signs, verifies, and rejects tampered HMAC session tokens", () => {
    const user = { id: 42, email: "admin@hkstore.vn", role: "admin" };
    const token = signToken(user);
    const decoded = verifyToken(token);

    expect(decoded).toBeTruthy();
    expect(decoded.id).toBe(42);
    expect(decoded.email).toBe("admin@hkstore.vn");
    expect(decoded.role).toBe("admin");

    // Tamper payload -> signature mismatch must fail
    const [payloadPart, sigPart] = token.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({ id: 1, email: "evil@hkstore.vn", role: "admin", exp: Date.now() + 60000 })
    ).toString("base64url");
    expect(verifyToken(`${tamperedPayload}.${sigPart}`)).toBeNull();
    expect(verifyToken(`${payloadPart}.invalid-sig`)).toBeNull();
    expect(verifyToken("not-a-valid-token")).toBeNull();
  });

  test("generates 6-digit OTPs and enforces purpose-scoped HMAC verification", () => {
    const otp = generateNumericOtp();
    expect(otp).toMatch(/^\d{6}$/);

    const regHash = hashOtp(otp, "user@hkstore.vn", "register");
    expect(verifyOtpHash(otp, "user@hkstore.vn", regHash, "register")).toBe(true);
    expect(verifyOtpHash("000000", "user@hkstore.vn", regHash, "register")).toBe(false);
    // Cross-purpose replay must fail
    expect(verifyOtpHash(otp, "user@hkstore.vn", regHash, "reset")).toBe(false);
    // Cross-email replay must fail
    expect(verifyOtpHash(otp, "other@hkstore.vn", regHash, "register")).toBe(false);
  });

  test("enforces rate limit window and supports clearing keys", () => {
    const key = "login:127.0.0.1:test@hkstore.vn";
    expect(checkRateLimit(key, 3, 60000)).toBe(true);
    expect(checkRateLimit(key, 3, 60000)).toBe(true);
    expect(checkRateLimit(key, 3, 60000)).toBe(true);
    expect(checkRateLimit(key, 3, 60000)).toBe(false);

    clearRateLimit(key);
    expect(checkRateLimit(key, 3, 60000)).toBe(true);
  });

  test("server/index.js does not contain legacy hardcoded SESSION_SECRET fallback", () => {
    const serverSource = fs.readFileSync(path.resolve(__dirname, "../../server/index.js"), "utf8");
    expect(serverSource).not.toContain("hk_store_secure_session_key_2026");
    expect(serverSource).not.toContain("hk-store-streetwear-secret-2026");
    expect(serverSource).toContain("crypto.randomBytes(32)");
  });
});
