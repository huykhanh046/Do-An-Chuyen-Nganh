/**
 * HK STORE - AUTHENTICATION & USERS SERVICE (Business Logic Layer)
 * Xử lý đăng nhập, OTP đăng ký phía server, OTP quên mật khẩu phía server, hồ sơ & phân quyền.
 */
const { OTP_TTL_MS, MAX_OTP_ATTEMPTS } = require("../config/env");
const { AppError } = require("../utils/errors");
const {
  hashPasswordScrypt,
  verifyPasswordScrypt,
  signToken,
  generateNumericOtp,
  hashOtp,
  verifyOtpHash
} = require("../utils/security");
const { checkRateLimit, clearRateLimit } = require("../utils/rateLimiter");
const { mapUserRow, isValidVietnamesePhone } = require("../utils/mappers");
const userRepo = require("../repositories/userRepository");
const mailService = require("./mailService");

// Lưu trữ mã OTP băm trên phía server (không bao giờ trả mã OTP về client)
const registerOtpStore = new Map();
const passwordResetStore = new Map();

function resetOtpStores() {
  registerOtpStore.clear();
  passwordResetStore.clear();
}

async function login({ email, password, ip = "" }) {
  if (!email || !password) {
    throw new AppError(400, "Vui lòng nhập đầy đủ Email và Mật khẩu!");
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const rlKey = `login:${ip}:${normalizedEmail}`;
  if (!checkRateLimit(rlKey, 10, 15 * 60 * 1000)) {
    throw new AppError(429, "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.", {
      rateLimited: true
    });
  }

  const user = await userRepo.findByEmail(normalizedEmail);
  if (!user) {
    throw new AppError(401, "Email hoặc mật khẩu không chính xác!");
  }
  if (user.status === "banned") {
    throw new AppError(403, "Tài khoản này đã bị tạm khóa.");
  }
  if (!verifyPasswordScrypt(password, user.password_hash)) {
    throw new AppError(401, "Email hoặc mật khẩu không chính xác!");
  }

  clearRateLimit(rlKey);
  const refreshed = (await userRepo.recordLogin(user.id)) || user;
  return {
    message: "Đăng nhập thành công!",
    user: mapUserRow(refreshed),
    token: signToken(refreshed)
  };
}

/**
 * Yêu cầu gửi mã OTP 6 chữ số từ server về Gmail trước khi đăng ký tài khoản
 */
async function requestRegisterOtp({ fullName, email, ip = "" }) {
  const cleanName = String(fullName || "").trim();
  const normalizedEmail = String(email || "").trim().toLowerCase();

  if (cleanName.length < 2) {
    throw new AppError(400, "Vui lòng nhập họ và tên (tối thiểu 2 ký tự).", { field: "name" });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new AppError(400, "Định dạng email chưa hợp lệ.", { field: "email" });
  }

  const rlKey = `reg_otp:${ip}:${normalizedEmail}`;
  if (!checkRateLimit(rlKey, 5, 15 * 60 * 1000)) {
    throw new AppError(429, "Bạn đã yêu cầu gửi mã OTP quá nhiều lần. Vui lòng đợi 15 phút.");
  }

  const existing = await userRepo.findByEmail(normalizedEmail);
  if (existing) {
    throw new AppError(409, "Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác.", {
      field: "email"
    });
  }

  const otpCode = generateNumericOtp();
  registerOtpStore.set(normalizedEmail, {
    codeHash: hashOtp(otpCode, normalizedEmail, "register"),
    expiresAt: Date.now() + OTP_TTL_MS,
    attempts: 0
  });

  const sent = await mailService.sendRegisterOtpEmail({
    email: normalizedEmail,
    fullName: cleanName,
    otpCode,
    expiresInMinutes: 5
  });

  if (!sent) {
    registerOtpStore.delete(normalizedEmail);
    throw new AppError(502, "Không thể gửi mã OTP về Gmail lúc này. Vui lòng thử lại sau.");
  }

  return {
    expiresInMinutes: 5,
    message: `Mã OTP 6 chữ số đã được gửi tới Gmail ${normalizedEmail}. Vui lòng kiểm tra hộp thư (kể cả Thư rác/Spam).`
  };
}

/**
 * Đăng ký tài khoản mới — BẮT BUỘC xác thực mã OTP hợp lệ đã được server cấp
 */
async function register({ fullName, email, password, phone, address, otp, ip = "" }) {
  const rlKey = `register:${ip}`;
  if (!checkRateLimit(rlKey, 10, 15 * 60 * 1000)) {
    throw new AppError(429, "Hệ thống ghi nhận quá nhiều yêu cầu đăng ký. Vui lòng thử lại sau ít phút.");
  }

  const cleanName = String(fullName || "").trim();
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const cleanPhone = String(phone || "").replace(/[\s.-]/g, "").trim();
  const cleanAddress = String(address || "").trim();
  const cleanOtp = String(otp || "").trim();

  if (cleanName.length < 2) {
    throw new AppError(400, "Vui lòng nhập họ và tên (tối thiểu 2 ký tự).", { field: "name" });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new AppError(400, "Định dạng email chưa hợp lệ.", { field: "email" });
  }
  if (!password || String(password).length < 8) {
    throw new AppError(400, "Mật khẩu phải có tối thiểu 8 ký tự.", { field: "password" });
  }
  if (cleanPhone && !isValidVietnamesePhone(cleanPhone)) {
    throw new AppError(400, "Số điện thoại chưa hợp lệ.", { field: "phone" });
  }
  if (!/^\d{6}$/.test(cleanOtp)) {
    throw new AppError(400, "Vui lòng nhập mã xác thực OTP gồm 6 chữ số đã gửi về Gmail.", { field: "otp" });
  }

  // Kiểm tra OTP phía server
  const entry = registerOtpStore.get(normalizedEmail);
  if (!entry) {
    throw new AppError(400, "Chưa có mã OTP hợp lệ cho email này. Vui lòng yêu cầu gửi mã OTP mới.", {
      field: "otp"
    });
  }
  if (Date.now() > entry.expiresAt) {
    registerOtpStore.delete(normalizedEmail);
    throw new AppError(400, "Mã OTP đã hết hiệu lực (quá 5 phút). Vui lòng bấm 'Gửi lại mã'.", {
      field: "otp",
      expired: true
    });
  }
  if (entry.attempts >= MAX_OTP_ATTEMPTS) {
    registerOtpStore.delete(normalizedEmail);
    throw new AppError(400, "Bạn đã nhập sai mã OTP quá 5 lần. Vui lòng yêu cầu mã mới.", { field: "otp" });
  }
  if (!verifyOtpHash(cleanOtp, normalizedEmail, entry.codeHash, "register")) {
    entry.attempts += 1;
    const remaining = MAX_OTP_ATTEMPTS - entry.attempts;
    throw new AppError(
      400,
      remaining > 0
        ? `Mã OTP không chính xác. Bạn còn ${remaining} lần thử.`
        : "Bạn đã nhập sai mã OTP quá 5 lần. Vui lòng yêu cầu mã mới.",
      { field: "otp" }
    );
  }

  const existing = await userRepo.findByEmail(normalizedEmail);
  if (existing) {
    throw new AppError(409, "Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác.", {
      field: "email"
    });
  }

  const passwordHash = hashPasswordScrypt(password);
  const createdUser = await userRepo.createWithDefaultAddress({
    fullName: cleanName,
    email: normalizedEmail,
    passwordHash,
    phone: cleanPhone,
    address: cleanAddress,
    isEmailVerified: true
  });

  registerOtpStore.delete(normalizedEmail);

  return {
    message: "Đăng ký tài khoản thành công!",
    user: mapUserRow(createdUser),
    token: signToken(createdUser)
  };
}

async function requestPasswordReset({ email, ip = "" }) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new AppError(400, "Vui lòng nhập địa chỉ Gmail hợp lệ.");
  }

  const rlKey = `forgot_req:${ip}:${normalizedEmail}`;
  if (!checkRateLimit(rlKey, 5, 15 * 60 * 1000)) {
    throw new AppError(429, "Bạn đã yêu cầu gửi mã xác minh quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.");
  }

  const user = await userRepo.findByEmail(normalizedEmail);
  if (!user) {
    throw new AppError(404, "Email này chưa được đăng ký tài khoản tại HK Store.");
  }
  if (user.status === "banned") {
    throw new AppError(403, "Tài khoản này đang bị tạm khóa.");
  }

  const otpCode = generateNumericOtp();
  passwordResetStore.set(normalizedEmail, {
    codeHash: hashOtp(otpCode, normalizedEmail, "reset"),
    expiresAt: Date.now() + OTP_TTL_MS,
    attempts: 0
  });

  const sent = await mailService.sendResetPasswordOtpEmail({
    email: normalizedEmail,
    fullName: user.full_name,
    otpCode,
    expiresInMinutes: 5
  });

  if (!sent) {
    passwordResetStore.delete(normalizedEmail);
    throw new AppError(502, "Không thể gửi email xác minh lúc này. Vui lòng thử lại sau.");
  }

  return {
    expiresInMinutes: 5,
    message: `Mã xác minh 6 chữ số đã được gửi về Gmail ${normalizedEmail}. Vui lòng kiểm tra hộp thư (kể cả mục Thư rác/Spam).`
  };
}

async function resetPassword({ email, otp, newPassword, ip = "" }) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const cleanOtp = String(otp || "").trim();
  const cleanPass = String(newPassword || "");

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new AppError(400, "Email không hợp lệ.");
  }
  if (!/^\d{6}$/.test(cleanOtp)) {
    throw new AppError(400, "Vui lòng nhập đầy đủ mã xác minh gồm 6 chữ số.");
  }
  if (cleanPass.length < 8) {
    throw new AppError(400, "Mật khẩu mới phải có tối thiểu 8 ký tự.");
  }

  const rlKey = `forgot_reset:${ip}:${normalizedEmail}`;
  if (!checkRateLimit(rlKey, 10, 15 * 60 * 1000)) {
    throw new AppError(429, "Bạn đã thử xác minh quá nhiều lần. Vui lòng đợi ít phút.");
  }

  const entry = passwordResetStore.get(normalizedEmail);
  if (!entry) {
    throw new AppError(400, "Chưa có yêu cầu đặt lại mật khẩu hoặc mã đã được sử dụng. Vui lòng yêu cầu gửi lại mã mới.");
  }
  if (Date.now() > entry.expiresAt) {
    passwordResetStore.delete(normalizedEmail);
    throw new AppError(400, "Mã xác minh đã hết hiệu lực (quá 5 phút). Vui lòng bấm 'Gửi lại mã'.", { expired: true });
  }
  if (entry.attempts >= MAX_OTP_ATTEMPTS) {
    passwordResetStore.delete(normalizedEmail);
    throw new AppError(400, "Bạn đã nhập sai mã quá 5 lần. Vui lòng yêu cầu gửi lại mã xác minh mới.");
  }
  if (!verifyOtpHash(cleanOtp, normalizedEmail, entry.codeHash, "reset")) {
    entry.attempts += 1;
    const remaining = MAX_OTP_ATTEMPTS - entry.attempts;
    throw new AppError(
      400,
      remaining > 0
        ? `Mã xác minh không chính xác. Bạn còn ${remaining} lần thử.`
        : "Bạn đã nhập sai mã quá 5 lần. Vui lòng bấm 'Gửi lại mã' mới."
    );
  }

  const newHash = hashPasswordScrypt(cleanPass);
  const result = await userRepo.updatePasswordByEmail(normalizedEmail, newHash);
  if (!result || result.affectedRows === 0) {
    throw new AppError(404, "Không tìm thấy tài khoản tương ứng.");
  }

  passwordResetStore.delete(normalizedEmail);
  clearRateLimit(`login:${ip}:${normalizedEmail}`);

  return {
    message: "Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới ngay bây giờ."
  };
}

async function updateProfile(currentUser, { fullName, phone, address }) {
  const cleanName = fullName !== undefined ? String(fullName).trim() : currentUser.full_name;
  const cleanPhone = phone !== undefined ? String(phone).replace(/[\s.-]/g, "").trim() : currentUser.phone || "";
  const cleanAddress = address !== undefined ? String(address).trim() : currentUser.address || "";

  if (cleanName.length < 2) {
    throw new AppError(400, "Họ và tên phải có tối thiểu 2 ký tự.", { field: "name" });
  }
  if (cleanPhone && !isValidVietnamesePhone(cleanPhone)) {
    throw new AppError(400, "Số điện thoại chưa hợp lệ.", { field: "phone" });
  }

  const updated = await userRepo.updateProfileWithAddress(currentUser.id, {
    fullName: cleanName,
    phone: cleanPhone,
    address: cleanAddress
  });
  return mapUserRow(updated);
}

async function listUsers() {
  const rows = await userRepo.findAll();
  return rows.map(mapUserRow);
}

async function deleteUser(actingUser, rawTargetId) {
  const targetId = Number(rawTargetId);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    throw new AppError(400, "Mã người dùng không hợp lệ.");
  }
  if (targetId === Number(actingUser.id)) {
    throw new AppError(400, "Không thể tự xóa tài khoản Quản trị viên đang đăng nhập.");
  }
  const target = await userRepo.findById(targetId);
  if (!target) {
    throw new AppError(404, "Không tìm thấy người dùng này.");
  }
  if (target.role === "admin") {
    throw new AppError(400, "Không thể xóa tài khoản Quản trị viên (Admin).");
  }
  await userRepo.deleteById(targetId);
  return { message: "Đã xóa dữ liệu người dùng thành công." };
}

module.exports = {
  login,
  requestRegisterOtp,
  register,
  requestPasswordReset,
  resetPassword,
  updateProfile,
  listUsers,
  deleteUser,
  resetOtpStores,
  _stores: { registerOtpStore, passwordResetStore }
};
