# Security Audit Summary — HK Store

- **Last Updated:** 2026-12-01
- **Audited Repository:** `https://github.com/huykhanh046/Do-An-Chuyen-Nganh.git`
- **Audit Scope:** Express Backend (`server/index.js`, `server/db.js`), Frontend (`assets/js/`), MySQL/TiDB Data Access, Deployment Config (`vercel.json`, `_headers`), and Automated Security Tests (`tests/`).

> **Lưu ý quan trọng:** Báo cáo này phản ánh trung thực trạng thái bảo mật thực tế của mã nguồn hiện tại — phân tách rõ hạng mục **PASS** (đã khắc phục và kiểm chứng bằng test tự động) và **PARTIAL / KNOWN LIMITATION** (còn giới hạn kiến trúc trong phạm vi đồ án / demo). Không xem tài liệu này là chứng nhận hệ thống an toàn tuyệt đối trong môi trường thương mại thực tế.

---

## Results Matrix (Honest Assessment)

| # | Category | Status | Actual Posture & Evidence |
|---|----------|--------|---------------------------|
| 1 | **SECRETS_EXPOSURE** | **PARTIAL** | Đã gỡ bỏ hoàn toàn khóa bí mật mặc định (`hk_store_secure_session_key_2026`) trong `server/index.js` (sinh khóa ngẫu nhiên 256-bit nếu thiếu `SESSION_SECRET` + cảnh báo). Tuy nhiên, `GOOGLE_MAIL_SCRIPT_URL` vẫn còn URL mặc định phục vụ demo và quản trị viên cần cấu hình `SESSION_SECRET` cố định trên Render để không bị đăng xuất khi server khởi động lại. |
| 2 | **DATABASE_ACCESS** | **PASS** | Toàn bộ truy vấn đi qua Backend Node.js (`server/index.js`, `server/db.js`), dùng Prepared Statements (`mysql2` `?` placeholders), transaction + `SELECT ... FOR UPDATE` cho trừ/hoàn tồn kho. Không lộ kết nối DB ra trình duyệt. |
| 3 | **AUTH_MIDDLEWARE** | **PARTIAL** | Đã có middleware `requireAuth` & `requireAdmin` kiểm tra token HMAC-SHA256 + trạng thái `status = 'active'` từ MySQL; OTP đăng ký và OTP quên mật khẩu đều tạo & xác thực hoàn toàn phía server (`server/index.js`). **Giới hạn:** Token vẫn lưu ở `localStorage` để hỗ trợ cross-origin `*.vercel.app` ↔ `*.onrender.com`, chịu rủi ro nếu phát sinh XSS. |
| 4 | **ACCESS_CONTROL (RBAC & IDOR)** | **PASS** | Phân quyền Admin/Customer được cưỡng chế ở Backend (`401`/`403`) và kiểm chứng bởi `tests/integration/auth-rbac.test.js` & `tests/integration/orders-inventory.test.js` (chặn IDOR xem/hủy đơn người khác, chặn tự xác nhận thanh toán, chỉ khách đã nhận hàng `delivered` mới được đánh giá). |
| 5 | **FRONTEND_SECRETS** | **PASS** | Không chứa thông tin đăng nhập MySQL, `SESSION_SECRET`, hay khóa API bí mật phía trình duyệt. |
| 6 | **SSRF** | **PASS** | Backend không nhận URL tùy ý từ người dùng để fetch server-side; chỉ gọi tới `GOOGLE_MAIL_SCRIPT_URL` cố định phía server. |
| 7 | **CSRF** | **PASS** | API xác thực bằng header `Authorization: Bearer <token>` (không tự gửi qua cookie cross-site) kết hợp CORS allowlist nghiêm ngặt. |
| 8 | **SECURITY_HEADERS** | **PASS** | Đã cấu hình `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `HSTS` (qua HTTPS) tại `server/index.js`, `vercel.json`, và `_headers`. |
| 9 | **CORS** | **PASS** | Whitelist origin rõ ràng trong `server/index.js` (`ALLOWED_ORIGINS`), chặn origin lạ thay vì dùng wildcard `*`. |
| 10 | **RATE_LIMITING** | **PARTIAL** | Đã áp dụng rate-limit phía server cho login, register, request-otp, forgot-password (`server/index.js`, kiểm chứng `429` bằng Supertest). **Giới hạn:** Bộ đếm lưu trong RAM (`Map`), sẽ bị đặt lại khi server khởi động lại hoặc scale nhiều instance. |
| 11 | **SQL_INJECTION** | **PASS** | Toàn bộ truy vấn SQL trong `server/index.js` và `server/db.js` đều dùng parameterized queries (`?`). |
| 12 | **XSS** | **PARTIAL** | Đã sanitize dữ liệu động qua `Storage.escapeHTML()` trên các màn hình chính, nhưng ứng dụng vẫn render HTML bằng template strings (`innerHTML`) ở nhiều tệp Frontend nên vẫn cần rà soát kỹ mỗi khi thêm tính năng mới. |
| 13 | **PAYMENT_WEBHOOKS** | **PASS (Sandbox-Ready)** | Đã triển khai đầy đủ API tạo giao dịch ký số (`POST /api/payments/create`), xác thực chữ ký VNPay (HMAC-SHA512) & MoMo (HMAC-SHA256) qua `crypto.timingSafeEqual`, IPN Webhook (`/api/payments/vnpay/ipn`, `/api/payments/momo/ipn`), đối chiếu số tiền, chống xử lý IPN trùng lặp (`RspCode: "02"` / `alreadyProcessed`), khóa client không được tự gửi `paymentStatus: "paid"` trong `POST /api/orders`, và API hoàn tiền Admin chống hoàn trùng (`POST /api/payments/refund`). Khi chưa nạp khóa merchant thật (`VNPAY_TMN_CODE`/`MOMO_PARTNER_CODE`), hệ thống chạy chế độ Sandbox nội bộ dùng cùng pipeline xác thực IPN. |
| 14 | **FILE_UPLOADS** | **PARTIAL** | Ảnh sản phẩm, bộ sưu tập và banner CMS được nén client-side và lưu dạng DataURL base64 vào cột `MEDIUMTEXT` (giới hạn payload `15mb`). Chưa có kiểm tra magic-bytes phía server hay lưu trữ tách biệt trên Object Storage (S3/R2). |
| 15 | **ERROR_HANDLING** | **PASS** | `sendServerError()` chỉ trả mã lỗi & thông điệp an toàn, ẩn hoàn toàn stack trace và lỗi SQL gốc với lỗi 5xx. Chặn truy cập tĩnh tới `/.env`, `/server/`, `/tests/` (`403`). |
| 16 | **PASSWORD_HASHING** | **PASS** | Dùng `crypto.scryptSync` với random salt 16-byte + so sánh hằng thời gian `crypto.timingSafeEqual` (`server/index.js`), được kiểm chứng bằng `tests/unit/security.test.js`. |
| 17 | **DEPENDENCIES** | **PASS** | Giữ tập thư viện gọn nhẹ (`express`, `cors`, `dotenv`, `mysql2`), không chứa gói nhạy cảm dư thừa; bổ sung `jest` và `supertest` ở `devDependencies`. |

**Tổng kết thực tế:** `12/17 PASS` (bao gồm `PAYMENT_WEBHOOKS` chế độ Sandbox-Ready) · `5/17 PARTIAL (Known Limitations được ghi nhận rõ ràng)`.

---

## Security Improvements Completed (2026-12-01)

1. **Chuyển toàn bộ xác thực OTP đăng ký lên Backend (`POST /api/auth/register/request-otp` & `POST /api/auth/register`):**
   - Gỡ bỏ cơ chế tạo và kiểm tra OTP phía trình duyệt (`localStorage`).
   - Mã OTP 6 chữ số được sinh bằng `crypto.randomInt`, băm bằng HMAC-SHA256 kèm mục đích (`register` / `reset`) và email, thời hạn 5 phút, tối đa 5 lần thử sai, không bao giờ trả mã OTP trong JSON phản hồi.
2. **Loại bỏ khóa bí mật mặc định (Hardcoded Secret):**
   - Xóa chuỗi fallback `"hk_store_secure_session_key_2026"` khỏi mã nguồn (`server/index.js`).
   - Sinh khóa ngẫu nhiên 256-bit theo phiên nếu chưa thiết lập `SESSION_SECRET` và ghi cảnh báo rõ khi khởi động.
3. **Đảm bảo tính nhất quán dữ liệu ghi (Backend Consistency):**
   - `localStorage` chỉ còn dùng làm bộ nhớ đệm đọc (read cache).
   - Toàn bộ thao tác ghi quan trọng (đăng nhập, đăng ký/đặt lại mật khẩu OTP, tạo/hủy/cập nhật đơn hàng, quản lý sản phẩm & tồn kho, ảnh bộ sưu tập, CMS banner, đánh giá đã mua) đều bắt buộc nhận xác nhận thành công từ Backend MySQL — không ghi âm thầm vào `localStorage` khi mất kết nối.
4. **Bổ sung kiểm thử tự động & Kiểm thử đồng thời trên MySQL thật (`npm test` & `npm run test:concurrency`):**
   - `tests/unit/security.test.js`: Kiểm thử `scrypt`, ký/xác minh/chống giả mạo HMAC token, OTP HMAC phân tách mục đích, rate limiter và kiểm tra không còn secret mặc định.
   - `tests/integration/auth-rbac.test.js`: Kiểm thử đăng nhập, khóa tài khoản, rate limit 429, luồng OTP đăng ký/quên mật khẩu phía server, RBAC Admin/Customer và chặn truy cập tệp nhạy cảm (`/.env`, `/server/`, `/tests/`).
   - `tests/integration/orders-inventory.test.js`: Kiểm thử đặt hàng trừ tồn kho atomic, rollback khi thiếu hàng, hủy đơn hoàn tồn kho đúng 1 lần + chống IDOR, máy trạng thái đơn hàng, xác nhận thanh toán và đánh giá xác thực đã mua (`delivered`).
   - `tests/integration/payments-promos.test.js`: Kiểm thử VNPay HMAC-SHA512 & MoMo HMAC-SHA256, chống giả mạo chữ ký/số tiền/IPN trùng lặp, chống client spoof `paymentStatus: 'paid'`, hoàn tiền Admin chống hoàn trùng (`409`), `Idempotency-Key`, kiểm tra điều kiện Voucher & giới hạn suất Flash Sale.
   - `tests/concurrency/flash-sale-mysql.test.js`: Kiểm thử trên **MySQL InnoDB thật** — 2 khách hàng đặt đồng thời 1 sản phẩm Flash Sale cuối cùng (1 thành công `201`, 1 bị từ chối `400`, tồn kho cuối `= 0`) và 2 yêu cầu trùng `Idempotency-Key` đồng thời chỉ tạo đúng 1 đơn hàng.

---

## Roadmap for Production Hardening (Nếu triển khai thương mại thực tế)

1. **Cookie `HttpOnly` cùng tên miền gốc:** Triển khai Frontend (`hkstore.vn`) và API (`api.hkstore.vn`) cùng apex domain để chuyển token từ `localStorage` sang cookie `HttpOnly; Secure; SameSite=Lax`.
2. **External Store cho OTP & Rate Limiting:** Chuyển `registerOtpStore`, `passwordResetStore` và `rateLimitStore` từ RAM (`Map`) sang Redis hoặc bảng MySQL có TTL.
3. **Cổng thanh toán thực (VNPAY / MoMo IPN):** Chỉ cập nhật `payment_status = 'paid'` từ server webhook đã xác thực chữ ký HMAC của cổng thanh toán, không tin tham số `paymentStatus` từ trình duyệt.
4. **Object Storage & Upload Validation:** Lưu ảnh lên Cloudflare R2 / AWS S3 kèm kiểm tra magic-bytes và kích thước phía server thay vì lưu base64 DataURL trong MySQL.
5. **Biến môi trường bắt buộc trên Render:** Thiết lập cố định `SESSION_SECRET` (>= 32 ký tự ngẫu nhiên) và `GOOGLE_MAIL_SCRIPT_URL` trong Render Dashboard.
