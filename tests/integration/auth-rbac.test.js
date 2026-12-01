const request = require("supertest");

// Mock DB & MailService before loading Express app
jest.mock("../../server/db", () => ({
  query: jest.fn(),
  withTransaction: jest.fn(),
  testConnection: jest.fn(),
  ensureDatabaseSchema: jest.fn(),
  getConfigSummary: jest.fn(() => ({ host: "mock-db", port: 3306, database: "hk_store_test", user: "root" }))
}));

jest.mock("../../server/services/mailService", () => ({
  sendRegisterOtpEmail: jest.fn(),
  sendResetPasswordOtpEmail: jest.fn()
}));

const db = require("../../server/db");
const mailService = require("../../server/services/mailService");
const { app } = require("../../server/app");
const { hashPasswordScrypt, signToken } = require("../../server/utils/security");
const { resetAllRateLimits } = require("../../server/utils/rateLimiter");
const authService = require("../../server/services/authService");

describe("Auth, Server-side OTP & RBAC Integration Tests", () => {
  let mockUsers;

  beforeEach(() => {
    jest.clearAllMocks();
    resetAllRateLimits();
    authService.resetOtpStores();

    mockUsers = [
      {
        id: 1,
        full_name: "Quản trị viên",
        email: "admin@hkstore.vn",
        password_hash: hashPasswordScrypt("admin1234"),
        phone: "0901234567",
        address: "TP.HCM",
        role: "admin",
        status: "active",
        is_email_verified: 1,
        login_count: 1,
        created_at: new Date().toISOString()
      },
      {
        id: 2,
        full_name: "Khách Hàng 1",
        email: "khach1@hkstore.vn",
        password_hash: hashPasswordScrypt("khach1234"),
        phone: "0912345678",
        address: "Hà Nội",
        role: "customer",
        status: "active",
        is_email_verified: 1,
        login_count: 1,
        created_at: new Date().toISOString()
      },
      {
        id: 3,
        full_name: "Tài khoản bị khóa",
        email: "banned@hkstore.vn",
        password_hash: hashPasswordScrypt("banned1234"),
        phone: "",
        address: "",
        role: "customer",
        status: "banned",
        is_email_verified: 1,
        login_count: 0,
        created_at: new Date().toISOString()
      }
    ];

    db.query.mockImplementation(async (sql, params = []) => {
      const s = String(sql).replace(/\s+/g, " ").trim();

      if (/SELECT \* FROM users WHERE email = \? LIMIT 1/i.test(s)) {
        const email = String(params[0]).toLowerCase();
        return mockUsers.filter((u) => u.email.toLowerCase() === email);
      }
      if (/SELECT \* FROM users WHERE id = \? AND status = 'active' LIMIT 1/i.test(s)) {
        return mockUsers.filter((u) => Number(u.id) === Number(params[0]) && u.status === "active");
      }
      if (/SELECT \* FROM users WHERE id = \? LIMIT 1/i.test(s)) {
        return mockUsers.filter((u) => Number(u.id) === Number(params[0]));
      }
      if (/UPDATE users SET last_login_at = NOW\(\), login_count = login_count \+ 1/i.test(s)) {
        const u = mockUsers.find((x) => Number(x.id) === Number(params[0]));
        if (u) u.login_count += 1;
        return { affectedRows: u ? 1 : 0 };
      }
      if (/UPDATE users SET password_hash = \?, updated_at = NOW\(\) WHERE email = \?/i.test(s)) {
        const [newHash, email] = params;
        const u = mockUsers.find((x) => x.email.toLowerCase() === String(email).toLowerCase());
        if (!u) return { affectedRows: 0 };
        u.password_hash = newHash;
        return { affectedRows: 1 };
      }
      if (/FROM users ORDER BY created_at DESC/i.test(s)) {
        return mockUsers;
      }
      if (/DELETE FROM users WHERE id = \?/i.test(s)) {
        const before = mockUsers.length;
        mockUsers = mockUsers.filter((x) => Number(x.id) !== Number(params[0]));
        return { affectedRows: before - mockUsers.length };
      }
      return [];
    });

    db.withTransaction.mockImplementation(async (fn) => {
      const conn = {
        query: jest.fn(async (sql, params = []) => {
          const s = String(sql).replace(/\s+/g, " ").trim();
          if (/INSERT INTO users/i.test(s)) {
            const newId = mockUsers.length + 10;
            const newUser = {
              id: newId,
              full_name: params[0],
              email: params[1],
              password_hash: params[2],
              phone: params[3],
              address: params[4],
              role: "customer",
              status: "active",
              is_email_verified: params[5],
              login_count: 1,
              created_at: new Date().toISOString()
            };
            mockUsers.push(newUser);
            return [{ insertId: newId }];
          }
          if (/INSERT INTO user_addresses/i.test(s)) {
            return [{ insertId: 1 }];
          }
          if (/SELECT \* FROM users WHERE id = \? LIMIT 1/i.test(s)) {
            return [mockUsers.filter((u) => Number(u.id) === Number(params[0]))];
          }
          return [[]];
        })
      };
      return fn(conn);
    });
  });

  describe("POST /api/auth/login", () => {
    test("logs in valid customer and returns signed token without password_hash", async () => {
      const res = await request(app)
        .post("/api/auth/login")
        .send({ email: "khach1@hkstore.vn", password: "khach1234" });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe("ok");
      expect(res.body.token).toBeTruthy();
      expect(res.body.user.email).toBe("khach1@hkstore.vn");
      expect(res.body.user.password_hash).toBeUndefined();
      expect(res.body.user.password).toBeUndefined();
    });

    test("rejects wrong password with 401 and blocks banned accounts with 403", async () => {
      const wrong = await request(app)
        .post("/api/auth/login")
        .send({ email: "khach1@hkstore.vn", password: "wrong-password" });
      expect(wrong.status).toBe(401);

      const banned = await request(app)
        .post("/api/auth/login")
        .send({ email: "banned@hkstore.vn", password: "banned1234" });
      expect(banned.status).toBe(403);
    });

    test("rate-limits repeated failed login attempts with 429", async () => {
      for (let i = 0; i < 10; i++) {
        const res = await request(app)
          .post("/api/auth/login")
          .send({ email: "khach1@hkstore.vn", password: "badpassword" });
        expect(res.status).toBe(401);
      }

      const blocked = await request(app)
        .post("/api/auth/login")
        .send({ email: "khach1@hkstore.vn", password: "khach1234" });
      expect(blocked.status).toBe(429);
      expect(blocked.body.rateLimited).toBe(true);
    });
  });

  describe("Server-side Registration OTP Flow", () => {
    test("requires server-issued OTP, never leaks OTP in response, rejects forged OTP, and registers on valid OTP", async () => {
      let capturedOtp = null;
      mailService.sendRegisterOtpEmail.mockImplementation(async ({ otpCode }) => {
        capturedOtp = otpCode;
        return true;
      });

      // 1. Registering without requesting OTP must fail (400)
      const noOtpRes = await request(app).post("/api/auth/register").send({
        fullName: "Nguyễn Văn Mới",
        email: "newuser@hkstore.vn",
        password: "Password123!",
        phone: "0988777666",
        address: "123 Lê Lợi, Q1",
        otp: "123456"
      });
      expect(noOtpRes.status).toBe(400);

      // 2. Request OTP from backend
      const otpReqRes = await request(app).post("/api/auth/register/request-otp").send({
        fullName: "Nguyễn Văn Mới",
        email: "newuser@hkstore.vn"
      });
      expect(otpReqRes.status).toBe(200);
      expect(otpReqRes.body.status).toBe("ok");
      expect(otpReqRes.body.otp).toBeUndefined();
      expect(otpReqRes.body.code).toBeUndefined();
      expect(capturedOtp).toMatch(/^\d{6}$/);

      // 3. Wrong OTP must fail (400)
      const wrongOtp = capturedOtp === "111111" ? "222222" : "111111";
      const wrongOtpRes = await request(app).post("/api/auth/register").send({
        fullName: "Nguyễn Văn Mới",
        email: "newuser@hkstore.vn",
        password: "Password123!",
        phone: "0988777666",
        address: "123 Lê Lợi, Q1",
        otp: wrongOtp
      });
      expect(wrongOtpRes.status).toBe(400);

      // 4. Correct server-issued OTP succeeds (201)
      const okRes = await request(app).post("/api/auth/register").send({
        fullName: "Nguyễn Văn Mới",
        email: "newuser@hkstore.vn",
        password: "Password123!",
        phone: "0988777666",
        address: "123 Lê Lợi, Q1",
        otp: capturedOtp
      });
      expect(okRes.status).toBe(201);
      expect(okRes.body.status).toBe("ok");
      expect(okRes.body.user.email).toBe("newuser@hkstore.vn");
      expect(okRes.body.user.isEmailVerified).toBe(true);
      expect(okRes.body.token).toBeTruthy();

      // 5. Reusing consumed OTP must fail (400)
      const replayRes = await request(app).post("/api/auth/register").send({
        fullName: "Nguyễn Văn Mới",
        email: "newuser@hkstore.vn",
        password: "Password123!",
        otp: capturedOtp
      });
      expect(replayRes.status).toBe(400);
    });
  });

  describe("Server-side Password Reset OTP Flow", () => {
    test("issues server OTP and updates password hash securely", async () => {
      let resetOtp = null;
      mailService.sendResetPasswordOtpEmail.mockImplementation(async ({ otpCode }) => {
        resetOtp = otpCode;
        return true;
      });

      const reqRes = await request(app)
        .post("/api/auth/forgot-password/request")
        .send({ email: "khach1@hkstore.vn" });
      expect(reqRes.status).toBe(200);
      expect(resetOtp).toMatch(/^\d{6}$/);

      const resetRes = await request(app).post("/api/auth/forgot-password/reset").send({
        email: "khach1@hkstore.vn",
        otp: resetOtp,
        newPassword: "NewSecurePassword99"
      });
      expect(resetRes.status).toBe(200);

      // Login with new password must succeed
      const loginRes = await request(app)
        .post("/api/auth/login")
        .send({ email: "khach1@hkstore.vn", password: "NewSecurePassword99" });
      expect(loginRes.status).toBe(200);
    });
  });

  describe("RBAC & Security Middleware", () => {
    test("blocks unauthenticated (401) and non-admin (403) access to Admin endpoints, allows Admin (200)", async () => {
      const customerToken = signToken(mockUsers[1]);
      const adminToken = signToken(mockUsers[0]);

      const guestUsers = await request(app).get("/api/users");
      expect(guestUsers.status).toBe(401);

      const custUsers = await request(app)
        .get("/api/users")
        .set("Authorization", `Bearer ${customerToken}`);
      expect(custUsers.status).toBe(403);

      const custCreateProd = await request(app)
        .post("/api/products")
        .set("Authorization", `Bearer ${customerToken}`)
        .send({ name: "Hack Product", price: 1000 });
      expect(custCreateProd.status).toBe(403);

      const adminUsers = await request(app)
        .get("/api/users")
        .set("Authorization", `Bearer ${adminToken}`);
      expect(adminUsers.status).toBe(200);
      expect(adminUsers.body.users.length).toBe(3);
    });

    test("blocks static access to sensitive directories and dotfiles with 403", async () => {
      const envRes = await request(app).get("/.env");
      expect(envRes.status).toBe(403);

      const serverRes = await request(app).get("/server/index.js");
      expect(serverRes.status).toBe(403);

      const testRes = await request(app).get("/tests/unit/security.test.js");
      expect(testRes.status).toBe(403);
    });
  });
});
