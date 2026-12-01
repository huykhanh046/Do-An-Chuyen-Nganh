# 09. Kết quả Thực thi Kiểm thử Thực tế (Live Test Results) — HK Store

- **Commit kiểm thử:** `350b8a5`
- **Thời điểm chạy thực tế:** `2026-12-02` (GMT+7, Windows host)
- **Tổng kết toàn bộ 2 bộ kiểm thử:** **5 / 5 Test Suites PASS — 25 / 25 Test Cases PASS (0 failed, 0 skipped)**

| Hạng mục chạy | Lệnh thực thi | Môi trường CSDL | Suites | Tests | Thời gian | Kết quả |
|---|---|---|---|---|---|---|
| Bộ Unit & Integration Tests | `npm test -- --verbose` | Mock MySQL DB (trong bộ nhớ Jest) | 4 / 4 | 23 / 23 | `3.893 s` | **PASS** |
| Bộ Đồng thời & Idempotency MySQL thật | `npm run test:concurrency -- --verbose` | **XAMPP MySQL InnoDB thật (`127.0.0.1:3306`)** | 1 / 1 | 2 / 2 | `1.448 s` | **PASS** |
| **Tổng cộng** | — | — | **5 / 5** | **25 / 25** | **`5.341 s`** | **PASS** |

---

## 1. Nhật ký Thực tế — Bộ Kiểm thử Unit & Integration (`npm test -- --verbose`)

```text
> hk-store-backend@1.0.0 test
> jest --runInBand --testPathIgnorePatterns=tests/concurrency --verbose

PASS tests/integration/auth-rbac.test.js
  Auth, Server-side OTP & RBAC Integration Tests
    POST /api/auth/login
      √ logs in valid customer and returns signed token without password_hash (262 ms)
      √ rejects wrong password with 401 and blocks banned accounts with 403 (183 ms)
      √ rate-limits repeated failed login attempts with 429 (607 ms)
    Server-side Registration OTP Flow
      √ requires server-issued OTP, never leaks OTP in response, rejects forged OTP, and registers on valid OTP (191 ms)
    Server-side Password Reset OTP Flow
      √ issues server OTP and updates password hash securely (230 ms)
    RBAC & Security Middleware
      √ blocks unauthenticated (401) and non-admin (403) access to Admin endpoints, allows Admin (200) (147 ms)
      √ blocks static access to sensitive directories and dotfiles with 403 (137 ms)

PASS tests/unit/security.test.js
  Security utilities (scrypt, HMAC token, server OTP, rate limiter)
    √ hashes and verifies passwords with unique random salts (scrypt) (176 ms)
    √ signs, verifies, and rejects tampered HMAC session tokens (1 ms)
    √ generates 6-digit OTPs and enforces purpose-scoped HMAC verification
    √ enforces rate limit window and supports clearing keys
    √ server/index.js does not contain legacy hardcoded SESSION_SECRET fallback (1 ms)

PASS tests/integration/payments-promos.test.js
  VNPay/MoMo Signed Gateway, IPN Idempotency, Refund, Order Idempotency, Voucher & Flash Sale Tests
    √ VNPay flow: creates HMAC-SHA512 txn, rejects bad checksum/amount, confirms valid IPN once (idempotent), and refunds once via Admin (44 ms)
    √ MoMo flow: creates HMAC-SHA256 txn, validates IPN signature, amount & duplicate delivery (14 ms)
    √ Idempotency-Key deduplicates repeated POST /api/orders without double-deducting stock (6 ms)
    √ Voucher validation & Flash Sale stock cap enforcement in POST /api/orders (27 ms)
    √ Admin CRUD APIs for Flash Sale & custom Voucher enforce RBAC and business validation (28 ms)

PASS tests/integration/orders-inventory.test.js
  Orders, Atomic Inventory & Verified Reviews Integration Tests
    √ POST /api/orders deducts stock atomically and calculates shipping fee accurately (12 ms)
    √ POST /api/orders rejects insufficient stock (400) and rolls back without changing stock (4 ms)
    √ POST /api/orders/:id/cancel restocks inventory once, blocks IDOR, and marks paid orders refund_pending (13 ms)
    √ Order status transitions enforce valid state machine and unlock Verified-Purchase Reviews only when delivered (23 ms)
    √ PUT /api/orders/:id/payment enforces Admin RBAC, validates status, and calculates 30k shipping under 500k (10 ms)
    √ POST /api/products validates negative price, duplicate variants, and integer stock (5 ms)

Test Suites: 4 passed, 4 total
Tests:       23 passed, 23 total
Snapshots:   0 total
Time:        3.893 s, estimated 4 s
Ran all test suites.
```

---

## 2. Nhật ký Thực tế — Bộ Kiểm thử Đồng thời Flash Sale trên MySQL Thật (`npm run test:concurrency -- --verbose`)

- **Cơ sở dữ liệu thực thi:** MySQL InnoDB cục bộ (XAMPP `mysqld.exe`, `127.0.0.1:3306`, DB `hk_store`).
- **Dọn dẹp sau kiểm thử:** Bộ test tự tạo và dọn sạch bản ghi kiểm thử; tiến trình `mysqld.exe` được tắt an toàn bằng `mysqladmin shutdown`.

```text
XAMPP MySQL started successfully.

> hk-store-backend@1.0.0 test:concurrency
> jest --runInBand tests/concurrency --verbose

PASS tests/concurrency/flash-sale-mysql.test.js
  Real MySQL Flash Sale Concurrency & Idempotency Tests
    √ 2 concurrent customers buying the last 1 Flash Sale item: exactly 1 succeeds (201), 1 fails (400), final stock = 0 (never negative) (52 ms)
    √ 2 concurrent identical requests with the SAME Idempotency-Key create ONLY 1 order and deduct stock once (28 ms)

Test Suites: 1 passed, 1 total
Tests:       2 passed, 2 total
Snapshots:   0 total
Time:        1.448 s, estimated 2 s
Ran all test suites matching tests/concurrency.
XAMPP MySQL shut down cleanly.
```

---

## 3. Ghi chú Trung thực về Phạm vi Kiểm thử

1. **Phân biệt Mock DB và Real MySQL:**
   - 23 test trong `npm test` chạy với lớp giả lập `server/db.js` để thực thi nhanh và không cần dịch vụ MySQL khi chạy CI/local.
   - 2 test trong `npm run test:concurrency` chạy trực tiếp trên **MySQL InnoDB thật** để xác minh khóa hàng `SELECT ... FOR UPDATE`, tranh chấp giao dịch đồng thời và ràng buộc `UNIQUE KEY uq_orders_idempotency_key` (`ER_DUP_ENTRY`).
2. **Phạm vi kiểm thử thanh toán VNPay / MoMo:**
   - Bộ test xác minh đầy đủ chữ ký `HMAC-SHA512` (VNPay) và `HMAC-SHA256` (MoMo), phát hiện giả mạo chữ ký (`97`), sai số tiền (`04`/`4`), chống xử lý IPN lặp (`02`/`alreadyProcessed`), và chống hoàn tiền trùng (`409`).
   - Do không nạp tài khoản Merchant thật có thu tiền ngân hàng trong môi trường đồ án, bước gọi trực tiếp mạng ngoài tới máy chủ VNPay/MoMo Live và API hoàn tiền ngân hàng thật nằm ngoài phạm vi test tự động hiện tại (được ghi nhận rõ tại [system-architecture.md](../07-architecture/system-architecture.md) và `security/AUDIT_SUMMARY.md`).
3. **Kiểm thử E2E giao diện trình duyệt:** Chưa thiết lập Playwright/Cypress E2E tự động cho trình duyệt trong `package.json`; hiện kiểm thử giao diện được thực hiện thủ công trên môi trường Vercel kết hợp bộ kiểm thử API Jest + Supertest.
