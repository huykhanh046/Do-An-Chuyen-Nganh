window.HKStore = window.HKStore || {};

(function (HK) {
  "use strict";

  const Storage = HK.Storage;

  const RATE_LIMIT_LOGIN_KEY = "hkstore_v1_rate_limit_login";
  const RATE_LIMIT_REG_KEY = "hkstore_v1_rate_limit_reg";
  const MAX_FAILED_ATTEMPTS = 5;
  const LOCKOUT_MS = 15 * 60 * 1000;

  function sha256Sync(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    let result = "";
    const words = [];
    const asciiBitLength = ascii.length * 8;
    let hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += "\x80";
    while ((ascii.length % 64) - 56) ascii += "\x00";
    for (let i = 0; i < ascii.length; i++) {
      const j = ascii.charCodeAt(i);
      words[i >> 2] |= j << ((3 - (i % 4)) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;
    for (let j = 0; j < words.length; ) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15];
        const w2 = w[i - 2];
        const s0 = rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3);
        const s1 = rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10);
        const ch = (hash[4] & hash[5]) ^ (~hash[4] & hash[6]);
        const maj = (hash[0] & hash[1]) ^ (hash[0] & hash[2]) ^ (hash[1] & hash[2]);
        const temp1 =
          (hash[7] +
            (rightRotate(hash[4], 6) ^ rightRotate(hash[4], 11) ^ rightRotate(hash[4], 25)) +
            ch +
            k[i] +
            (w[i] = i < 16 ? w[i] : (w[i - 16] + s0 + w[i - 7] + s1) | 0)) |
          0;
        const temp2 = ((rightRotate(hash[0], 2) ^ rightRotate(hash[0], 13) ^ rightRotate(hash[0], 22)) + maj) | 0;
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j >= 0; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? "0" : "") + b.toString(16);
      }
    }
    return result;
  }

  function generateSalt() {
    return Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
  }

  function hashPassword(password, salt) {
    return sha256Sync(password + ":" + salt);
  }

  function getLoginRateLimit(email) {
    const data = Storage.get(RATE_LIMIT_LOGIN_KEY, {});
    const entry = data[email];
    if (!entry) return { count: 0, lockedUntil: 0 };
    if (entry.lockedUntil && Date.now() > entry.lockedUntil) {
      delete data[email];
      Storage.set(RATE_LIMIT_LOGIN_KEY, data);
      return { count: 0, lockedUntil: 0 };
    }
    return entry;
  }

  function recordFailedLogin(email) {
    const data = Storage.get(RATE_LIMIT_LOGIN_KEY, {});
    const entry = data[email] || { count: 0, lockedUntil: 0 };
    entry.count = (entry.count || 0) + 1;
    if (entry.count >= MAX_FAILED_ATTEMPTS) {
      entry.lockedUntil = Date.now() + LOCKOUT_MS;
    }
    data[email] = entry;
    Storage.set(RATE_LIMIT_LOGIN_KEY, data);
    return entry;
  }

  function clearLoginRateLimit(email) {
    const data = Storage.get(RATE_LIMIT_LOGIN_KEY, {});
    if (data[email]) {
      delete data[email];
      Storage.set(RATE_LIMIT_LOGIN_KEY, data);
    }
  }

  const RATE_LIMIT_OTP_KEY = "hkstore_v1_rate_limit_otp";
  const PENDING_OTP_KEY = "hkstore_v1_pending_otp";
  const OTP_EXPIRY_MS = 2 * 60 * 1000;
  const MAX_OTP_ATTEMPTS = 5;

  function checkOtpRateLimit(email) {
    const data = Storage.get(RATE_LIMIT_OTP_KEY, {});
    const now = Date.now();
    const entry = data[email] || [];
    const recent = entry.filter((ts) => now - ts < 10 * 60 * 1000);
    if (recent.length >= 5) {
      return false;
    }
    recent.push(now);
    data[email] = recent;
    Storage.set(RATE_LIMIT_OTP_KEY, data);
    return true;
  }

  function checkRegistrationRateLimit() {
    const data = Storage.get(RATE_LIMIT_REG_KEY, []);
    const now = Date.now();
    const recent = data.filter((ts) => now - ts < 10 * 60 * 1000);
    if (recent.length >= 5) {
      return false;
    }
    recent.push(now);
    Storage.set(RATE_LIMIT_REG_KEY, recent);
    return true;
  }

  const Auth = {
    hashPassword: function (password, salt) {
      const s = salt || generateSalt();
      return {
        salt: s,
        hash: hashPassword(password, s),
        combined: s + "$" + hashPassword(password, s)
      };
    },

    normalizePhone: function (rawPhone) {
      return String(rawPhone || "").replace(/[\s.-]/g, "").trim();
    },

    isValidPhone: function (rawPhone) {
      const cleaned = Auth.normalizePhone(rawPhone);
      return /^(0|\+84)[0-9]{9,10}$/.test(cleaned);
    },

    getSafeReturnUrl: function (fallbackUrl = "index.html") {
      try {
        const params = new URLSearchParams(window.location.search);
        const raw = (params.get("returnUrl") || "").trim();
        if (raw && /^[a-z0-9_-]+\.html(\?[a-z0-9_=&%-]*)?$/i.test(raw) && !/^login\.html/i.test(raw) && !/^register\.html/i.test(raw)) {
          return raw;
        }
      } catch (e) {}
      return fallbackUrl;
    },

    getCurrentUser: function () {
      return Storage.get(Storage.KEYS.SESSION, null);
    },

    isLoggedIn: function () {
      return !!Auth.getCurrentUser();
    },

    isAdmin: function () {
      const user = Auth.getCurrentUser();
      return user && user.role === "admin";
    },

    login: function (email, password) {
      if (!email || !password) {
        return { success: false, message: "Vui lòng nhập đầy đủ email và mật khẩu." };
      }

      const normalizedEmail = email.trim().toLowerCase();

      const rateLimit = getLoginRateLimit(normalizedEmail);
      if (rateLimit.lockedUntil && Date.now() < rateLimit.lockedUntil) {
        const minutesLeft = Math.ceil((rateLimit.lockedUntil - Date.now()) / 60000);
        return {
          success: false,
          status: 429,
          rateLimited: true,
          message: `Bạn đã nhập sai quá ${MAX_FAILED_ATTEMPTS} lần. Vì lý do bảo mật, tài khoản tạm khóa trong ${minutesLeft} phút.`
        };
      }

      const users = Storage.get(Storage.KEYS.USERS, []);
      const userIndex = users.findIndex((u) => u.email.trim().toLowerCase() === normalizedEmail);

      let passwordValid = false;
      let matchedUser = null;

      if (userIndex !== -1) {
        matchedUser = users[userIndex];
        if (matchedUser.passwordHash) {
          const parts = matchedUser.passwordHash.split("$");
          const salt = parts[0];
          const storedHash = parts[1];
          if (hashPassword(password, salt) === storedHash) {
            passwordValid = true;
          }
        } else if (matchedUser.password && matchedUser.password === password) {
          passwordValid = true;
          const salt = generateSalt();
          matchedUser.passwordHash = salt + "$" + hashPassword(password, salt);
          delete matchedUser.password;
          users[userIndex] = matchedUser;
          Storage.set(Storage.KEYS.USERS, users);
        }
      }

      if (!passwordValid || !matchedUser) {
        const failedAttempt = recordFailedLogin(normalizedEmail);
        if (failedAttempt.count >= MAX_FAILED_ATTEMPTS) {
          return {
            success: false,
            status: 429,
            rateLimited: true,
            message: `Bạn đã nhập sai mật khẩu ${MAX_FAILED_ATTEMPTS} lần. Hệ thống tạm khóa đăng nhập trong 15 phút để bảo vệ tài khoản.`
          };
        }
        const remaining = MAX_FAILED_ATTEMPTS - failedAttempt.count;
        return {
          success: false,
          status: 401,
          message: `Email hoặc mật khẩu không chính xác. Bạn còn ${remaining} lần thử trước khi bị khóa tạm thời.`
        };
      }

      clearLoginRateLimit(normalizedEmail);

      matchedUser.lastLoginAt = new Date().toISOString();
      matchedUser.loginCount = (Number(matchedUser.loginCount) || 0) + 1;
      users[userIndex] = matchedUser;
      Storage.set(Storage.KEYS.USERS, users);

      const sessionData = {
        id: matchedUser.id,
        fullName: matchedUser.fullName,
        email: matchedUser.email,
        phone: matchedUser.phone || "",
        address: matchedUser.address || "",
        role: matchedUser.role || "customer",
        loginAt: new Date().toISOString()
      };

      Storage.set(Storage.KEYS.SESSION, sessionData);

      if (HK.Cart && HK.Cart.mergeGuestCart) {
        HK.Cart.mergeGuestCart(matchedUser.id);
      }

      return { success: true, user: sessionData };
    },

    loginAsync: async function (email, password) {
      if (!email || !password) {
        return { success: false, message: "Vui lòng nhập đầy đủ email và mật khẩu." };
      }

      if (HK.MySQL) {
        const res = await HK.MySQL.login(email, password);
        if (!res.networkError) {
          if (res.ok && res.data && res.data.status === "ok" && res.data.user) {
            HK.MySQL.setToken(res.data.token);
            const sessionData = {
              id: String(res.data.user.id),
              fullName: res.data.user.fullName,
              email: res.data.user.email,
              phone: res.data.user.phone || "",
              address: res.data.user.address || "",
              role: res.data.user.role || "customer",
              loginAt: new Date().toISOString()
            };
            Storage.setRaw(Storage.KEYS.SESSION, sessionData);

            const guestItems = Storage.get(Storage.KEYS.GUEST_CART, []);
            if (Array.isArray(guestItems) && guestItems.length > 0) {
              await HK.MySQL.mergeGuestCart(guestItems);
              Storage.remove(Storage.KEYS.GUEST_CART);
            }

            await HK.MySQL.hydrate(true);
            return { success: true, user: Auth.getCurrentUser() || sessionData };
          }

          return {
            success: false,
            status: res.status,
            rateLimited: Boolean(res.data && res.data.rateLimited),
            message: (res.data && res.data.message) || "Email hoặc mật khẩu không chính xác."
          };
        }
      }

      return {
        success: false,
        networkError: true,
        message:
          "Không thể kết nối máy chủ Backend MySQL. Vui lòng thử lại sau giây lát (không đăng nhập cục bộ để đảm bảo nhất quán dữ liệu)."
      };
    },

    validateRegistrationInfo: function ({ fullName, email, password, confirmPassword, phone, address }) {
      if (!checkRegistrationRateLimit()) {
        return {
          success: false,
          status: 429,
          message: "Hệ thống đang ghi nhận quá nhiều lượt đăng ký. Vui lòng thử lại sau 10 phút."
        };
      }

      if (!fullName || fullName.trim().length < 2) {
        return { success: false, field: "name", message: "Vui lòng nhập họ và tên (tối thiểu 2 ký tự)." };
      }

      if (!email || !password) {
        return { success: false, field: !email ? "email" : "password", message: "Vui lòng nhập đầy đủ email và mật khẩu." };
      }

      const normalizedEmail = email.trim().toLowerCase();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(normalizedEmail)) {
        return { success: false, field: "email", message: "Định dạng email chưa hợp lệ (ví dụ: name@gmail.com)." };
      }

      if (password.length < 8) {
        return { success: false, field: "password", message: "Mật khẩu phải có tối thiểu 8 ký tự." };
      }

      if (confirmPassword !== undefined && password !== confirmPassword) {
        return { success: false, field: "confirmPassword", message: "Mật khẩu xác nhận không khớp." };
      }

      const cleanedPhone = Auth.normalizePhone(phone);
      if (cleanedPhone && !Auth.isValidPhone(cleanedPhone)) {
        return { success: false, field: "phone", message: "Số điện thoại chưa hợp lệ (gồm 10 chữ số, bắt đầu bằng 0 hoặc +84)." };
      }

      const users = Storage.get(Storage.KEYS.USERS, []);
      const exists = users.some((u) => u.email.trim().toLowerCase() === normalizedEmail);

      if (exists) {
        return { success: false, field: "email", message: "Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác." };
      }

      return { success: true };
    },

    generateOTP: function (email) {
      const normalizedEmail = email.trim().toLowerCase();
      if (!checkOtpRateLimit(normalizedEmail)) {
        return {
          success: false,
          status: 429,
          message: "Bạn đã yêu cầu gửi mã OTP quá nhiều lần. Vui lòng đợi 10 phút rồi thử lại."
        };
      }

      const code = String(Math.floor(100000 + Math.random() * 900000));
      const otpPayload = {
        email: normalizedEmail,
        codeHash: sha256Sync(code + ":" + normalizedEmail),
        expiresAt: Date.now() + OTP_EXPIRY_MS,
        attempts: 0
      };

      try {
        sessionStorage.setItem(PENDING_OTP_KEY, JSON.stringify(otpPayload));
      } catch (e) {
        Storage.set(PENDING_OTP_KEY, otpPayload);
      }

      return {
        success: true,
        otp: code,
        expiresInSeconds: Math.floor(OTP_EXPIRY_MS / 1000)
      };
    },

    getPendingOTP: function (email) {
      try {
        const raw = sessionStorage.getItem(PENDING_OTP_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (!email || parsed.email === email.trim().toLowerCase()) {
            return parsed;
          }
        }
      } catch (e) {}
      const fallback = Storage.get(PENDING_OTP_KEY, null);
      if (fallback && (!email || fallback.email === email.trim().toLowerCase())) {
        return fallback;
      }
      return null;
    },

    verifyOTP: function (email, inputCode) {
      const normalizedEmail = email.trim().toLowerCase();
      const pending = Auth.getPendingOTP(normalizedEmail);

      if (!pending || pending.email !== normalizedEmail) {
        return {
          success: false,
          message: "Không tìm thấy yêu cầu xác thực OTP. Vui lòng nhấn gửi lại mã mới."
        };
      }

      if (Date.now() > pending.expiresAt) {
        return {
          success: false,
          expired: true,
          message: "Mã OTP đã hết hiệu lực (quá 2 phút). Vui lòng nhấn 'Gửi lại mã OTP'."
        };
      }

      if (pending.attempts >= MAX_OTP_ATTEMPTS) {
        return {
          success: false,
          maxAttempts: true,
          message: "Bạn đã nhập sai mã OTP quá 5 lần. Vui lòng nhấn 'Gửi lại mã OTP' mới."
        };
      }

      const cleanCode = String(inputCode || "").trim();
      const inputHash = sha256Sync(cleanCode + ":" + normalizedEmail);
      if (inputHash !== pending.codeHash) {
        pending.attempts = (pending.attempts || 0) + 1;
        try {
          sessionStorage.setItem(PENDING_OTP_KEY, JSON.stringify(pending));
        } catch (e) {
          Storage.set(PENDING_OTP_KEY, pending);
        }
        const remaining = MAX_OTP_ATTEMPTS - pending.attempts;
        return {
          success: false,
          message: "Mã OTP không chính xác. Bạn còn " + remaining + " lần thử."
        };
      }

      try {
        sessionStorage.removeItem(PENDING_OTP_KEY);
      } catch (e) {}
      Storage.remove(PENDING_OTP_KEY);

      return { success: true };
    },

    registerVerifiedUser: function ({ fullName, email, password, phone, address }) {
      const validateRes = Auth.validateRegistrationInfo({ fullName, email, password, phone, address });
      if (!validateRes.success) {
        return validateRes;
      }

      const normalizedEmail = email.trim().toLowerCase();
      const cleanedPhone = Auth.normalizePhone(phone);
      const users = Storage.get(Storage.KEYS.USERS, []);

      const salt = generateSalt();
      const newUser = {
        id: Storage.generateId("USER"),
        fullName: fullName.trim(),
        email: normalizedEmail,
        passwordHash: salt + "$" + hashPassword(password, salt),
        phone: cleanedPhone,
        address: address ? address.trim() : "",
        role: "customer",
        isEmailVerified: true,
        emailVerifiedAt: new Date().toISOString(),
        createdAt: new Date().toISOString()
      };

      users.push(newUser);
      Storage.set(Storage.KEYS.USERS, users);

      return Auth.login(normalizedEmail, password);
    },

    requestRegisterOtpAsync: async function ({ fullName, email }) {
      if (!HK.MySQL || typeof HK.MySQL.requestRegisterOtp !== "function") {
        return {
          success: false,
          message: "Không thể kết nối máy chủ Backend MySQL để gửi mã xác thực OTP."
        };
      }

      const res = await HK.MySQL.requestRegisterOtp(
        String(fullName || "").trim(),
        String(email || "").trim().toLowerCase()
      );
      if (res.networkError) {
        return {
          success: false,
          networkError: true,
          message: "Không thể kết nối máy chủ Backend MySQL. Vui lòng thử lại sau giây lát."
        };
      }
      if (res.ok && res.data && res.data.status === "ok") {
        return {
          success: true,
          expiresInMinutes: res.data.expiresInMinutes || 5,
          message: res.data.message || "Đã gửi mã OTP về Gmail của bạn."
        };
      }
      return {
        success: false,
        status: res.status,
        field: res.data && res.data.field,
        message: (res.data && res.data.message) || "Không thể gửi mã OTP lúc này."
      };
    },

    registerVerifiedUserAsync: async function ({ fullName, email, password, phone, address, otp }) {
      const validateRes = Auth.validateRegistrationInfo({ fullName, email, password, phone, address });
      if (!validateRes.success) {
        return validateRes;
      }

      if (!HK.MySQL) {
        return {
          success: false,
          message: "Không thể kết nối máy chủ Backend MySQL để hoàn tất đăng ký."
        };
      }

      const res = await HK.MySQL.register({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        phone: Auth.normalizePhone(phone),
        address: address ? address.trim() : "",
        otp: String(otp || "").trim()
      });

      if (res.networkError) {
        return {
          success: false,
          networkError: true,
          message:
            "Không thể kết nối máy chủ Backend MySQL. Vui lòng thử lại sau giây lát (không lưu đăng ký cục bộ để đảm bảo nhất quán)."
        };
      }

      if (res.ok && res.data && res.data.status === "ok" && res.data.user) {
        HK.MySQL.setToken(res.data.token);
        const sessionData = {
          id: String(res.data.user.id),
          fullName: res.data.user.fullName,
          email: res.data.user.email,
          phone: res.data.user.phone || "",
          address: res.data.user.address || "",
          role: res.data.user.role || "customer",
          loginAt: new Date().toISOString()
        };
        Storage.setRaw(Storage.KEYS.SESSION, sessionData);

        const guestItems = Storage.get(Storage.KEYS.GUEST_CART, []);
        if (Array.isArray(guestItems) && guestItems.length > 0) {
          await HK.MySQL.mergeGuestCart(guestItems);
          Storage.remove(Storage.KEYS.GUEST_CART);
        }

        await HK.MySQL.hydrate(true);
        return { success: true, user: Auth.getCurrentUser() || sessionData };
      }

      return {
        success: false,
        status: res.status,
        field: res.data && res.data.field,
        expired: Boolean(res.data && res.data.expired),
        message: (res.data && res.data.message) || "Không thể đăng ký tài khoản trên MySQL."
      };
    },

    register: function ({ fullName, email, password, confirmPassword, phone, address }) {
      if (!checkRegistrationRateLimit()) {
        return {
          success: false,
          status: 429,
          message: "Hệ thống đang ghi nhận quá nhiều lượt đăng ký. Vui lòng thử lại sau 10 phút."
        };
      }

      if (!fullName || fullName.trim().length < 2) {
        return { success: false, field: "name", message: "Vui lòng nhập họ và tên (tối thiểu 2 ký tự)." };
      }

      if (!email || !password) {
        return { success: false, field: !email ? "email" : "password", message: "Vui lòng nhập đầy đủ email và mật khẩu." };
      }

      const normalizedEmail = email.trim().toLowerCase();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(normalizedEmail)) {
        return { success: false, field: "email", message: "Định dạng email chưa hợp lệ (ví dụ: ten@email.com)." };
      }

      if (password.length < 8) {
        return { success: false, field: "password", message: "Mật khẩu phải có tối thiểu 8 ký tự." };
      }

      if (confirmPassword !== undefined && password !== confirmPassword) {
        return { success: false, field: "confirmPassword", message: "Mật khẩu xác nhận không khớp." };
      }

      const cleanedPhone = Auth.normalizePhone(phone);
      if (cleanedPhone && !Auth.isValidPhone(cleanedPhone)) {
        return { success: false, field: "phone", message: "Số điện thoại chưa hợp lệ (gồm 10 chữ số, bắt đầu bằng 0 hoặc +84)." };
      }

      const users = Storage.get(Storage.KEYS.USERS, []);
      const exists = users.some((u) => u.email.trim().toLowerCase() === normalizedEmail);

      if (exists) {
        return { success: false, field: "email", message: "Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác." };
      }

      const salt = generateSalt();
      const newUser = {
        id: Storage.generateId("USER"),
        fullName: fullName.trim(),
        email: normalizedEmail,
        passwordHash: salt + "$" + hashPassword(password, salt),
        phone: cleanedPhone,
        address: address ? address.trim() : "",
        role: "customer",
        createdAt: new Date().toISOString()
      };

      users.push(newUser);
      Storage.set(Storage.KEYS.USERS, users);

      return Auth.login(normalizedEmail, password);
    },

    updateProfile: function ({ fullName, phone, address }) {
      const currentUser = Auth.getCurrentUser();
      if (!currentUser) {
        return { success: false, message: "Bạn chưa đăng nhập." };
      }

      const trimmedName = (fullName !== undefined ? fullName : currentUser.fullName).trim();
      if (trimmedName.length < 2) {
        return { success: false, field: "name", message: "Họ và tên phải có tối thiểu 2 ký tự." };
      }

      const cleanedPhone = phone !== undefined ? Auth.normalizePhone(phone) : currentUser.phone;
      if (cleanedPhone && !Auth.isValidPhone(cleanedPhone)) {
        return { success: false, field: "phone", message: "Số điện thoại chưa hợp lệ (gồm 10 chữ số, bắt đầu bằng 0 hoặc +84)." };
      }

      const users = Storage.get(Storage.KEYS.USERS, []);
      const userIndex = users.findIndex((u) => u.id === currentUser.id);

      if (userIndex === -1) {
        return { success: false, message: "Không tìm thấy thông tin tài khoản." };
      }

      users[userIndex].fullName = trimmedName;
      users[userIndex].phone = cleanedPhone;
      users[userIndex].address = (address !== undefined ? address : currentUser.address).trim();
      Storage.set(Storage.KEYS.USERS, users);

      currentUser.fullName = users[userIndex].fullName;
      currentUser.phone = users[userIndex].phone;
      currentUser.address = users[userIndex].address;
      Storage.set(Storage.KEYS.SESSION, currentUser);

      return { success: true, user: currentUser };
    },

    updateProfileAsync: async function ({ fullName, phone, address }) {
      const currentUser = Auth.getCurrentUser();
      if (!currentUser) {
        return { success: false, message: "Bạn chưa đăng nhập." };
      }

      if (!HK.MySQL) {
        return { success: false, message: "Không thể kết nối máy chủ Backend MySQL." };
      }

      const res = await HK.MySQL.updateProfile({ fullName, phone, address });
      if (res.networkError) {
        return {
          success: false,
          networkError: true,
          message: "Không thể kết nối máy chủ Backend MySQL. Vui lòng thử lại sau giây lát."
        };
      }
      if (res.ok && res.data && res.data.status === "ok" && res.data.user) {
        await HK.MySQL.hydrate(true);
        return { success: true, user: Auth.getCurrentUser() || res.data.user };
      }
      return {
        success: false,
        field: res.data && res.data.field,
        message: (res.data && res.data.message) || "Không thể cập nhật thông tin trên MySQL."
      };
    },

    logout: function (redirectUrl = "index.html") {
      Storage.remove(Storage.KEYS.SESSION);
      if (HK.MySQL && typeof HK.MySQL.setToken === "function") {
        HK.MySQL.setToken(null);
      }
      if (redirectUrl) {
        window.location.href = redirectUrl;
      }
    },

    requireAuth: function (returnUrl) {
      const user = Auth.getCurrentUser();
      if (!user) {
        const target = returnUrl || window.location.pathname.split("/").pop() + window.location.search;
        window.location.href = `login.html?returnUrl=${encodeURIComponent(target)}`;
        return false;
      }
      return true;
    },

    requireAdmin: function () {
      const user = Auth.getCurrentUser();
      if (!user) {
        window.location.href = "login.html?returnUrl=admin.html";
        return false;
      }
      if (user.role !== "admin") {
        window.location.href = "index.html";
        return false;
      }
      return true;
    },

    getAllUsers: function () {
      const users = Storage.get(Storage.KEYS.USERS, []);
      return users.slice().sort((a, b) => {
        const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tB - tA;
      });
    },

    getUserById: function (userId) {
      if (!userId) return null;
      const users = Storage.get(Storage.KEYS.USERS, []);
      return users.find((u) => u.id === userId) || null;
    },

    deleteUser: function (userId) {
      const currentUser = Auth.getCurrentUser();
      if (!currentUser || currentUser.role !== "admin") {
        return { success: false, message: "Bạn không có quyền thực hiện thao tác này." };
      }
      if (currentUser.id === userId) {
        return { success: false, message: "Không thể tự xóa tài khoản Quản trị viên đang đăng nhập." };
      }

      const users = Storage.get(Storage.KEYS.USERS, []);
      const idx = users.findIndex((u) => u.id === userId);
      if (idx === -1) {
        return { success: false, message: "Không tìm thấy người dùng này." };
      }
      if (users[idx].role === "admin") {
        return { success: false, message: "Không thể xóa tài khoản Quản trị viên (Admin)." };
      }

      users.splice(idx, 1);
      Storage.set(Storage.KEYS.USERS, users);
      return { success: true, message: "Đã xóa dữ liệu người dùng thành công." };
    },

    deleteUserAsync: async function (userId) {
      if (!HK.MySQL) {
        return { success: false, message: "Không thể kết nối máy chủ Backend MySQL." };
      }
      const res = await HK.MySQL.deleteUser(userId);
      if (res.networkError) {
        return {
          success: false,
          networkError: true,
          message: "Không thể kết nối máy chủ Backend MySQL. Vui lòng thử lại sau giây lát."
        };
      }
      if (res.ok && res.data && res.data.status === "ok") {
        await HK.MySQL.hydrate(true);
        return { success: true, message: res.data.message || "Đã xóa dữ liệu người dùng khỏi MySQL." };
      }
      return {
        success: false,
        message: (res.data && res.data.message) || "Không thể xóa người dùng trên MySQL."
      };
    },

    requestPasswordResetAsync: async function (email) {
      const normalizedEmail = String(email || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        return { success: false, message: "Vui lòng nhập địa chỉ Gmail hợp lệ." };
      }
      if (!HK.MySQL) {
        return { success: false, message: "Không thể kết nối máy chủ Backend MySQL." };
      }

      const res = await HK.MySQL.requestPasswordReset(normalizedEmail);
      if (res.networkError) {
        return {
          success: false,
          networkError: true,
          message: "Không thể kết nối máy chủ Backend MySQL. Vui lòng thử lại sau giây lát."
        };
      }
      if (res.ok && res.data && res.data.status === "ok") {
        return {
          success: true,
          viaBackend: true,
          expiresInMinutes: res.data.expiresInMinutes || 5,
          message: res.data.message || `Mã xác minh đã gửi tới ${normalizedEmail}.`
        };
      }
      return {
        success: false,
        message: (res.data && res.data.message) || "Không thể gửi mã xác minh lúc này."
      };
    },

    resetPasswordAsync: async function ({ email, otp, newPassword }) {
      const normalizedEmail = String(email || "").trim().toLowerCase();
      const cleanOtp = String(otp || "").trim();
      const cleanPass = String(newPassword || "");

      if (!/^\d{6}$/.test(cleanOtp)) {
        return { success: false, field: "otp", message: "Vui lòng nhập đầy đủ 6 chữ số mã xác minh." };
      }
      if (cleanPass.length < 8) {
        return { success: false, field: "password", message: "Mật khẩu mới phải có tối thiểu 8 ký tự." };
      }
      if (!HK.MySQL) {
        return { success: false, message: "Không thể kết nối máy chủ Backend MySQL." };
      }

      const res = await HK.MySQL.confirmPasswordReset({
        email: normalizedEmail,
        otp: cleanOtp,
        newPassword: cleanPass
      });
      if (res.networkError) {
        return {
          success: false,
          networkError: true,
          message: "Không thể kết nối máy chủ Backend MySQL. Vui lòng thử lại sau giây lát."
        };
      }
      if (res.ok && res.data && res.data.status === "ok") {
        clearLoginRateLimit(normalizedEmail);
        return {
          success: true,
          message: res.data.message || "Đặt lại mật khẩu thành công!"
        };
      }
      return {
        success: false,
        message: (res.data && res.data.message) || "Không thể đặt lại mật khẩu."
      };
    }
  };

  HK.Auth = Auth;
})(window.HKStore);
