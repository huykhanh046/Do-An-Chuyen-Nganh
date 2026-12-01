# 10. Ma trận Truy vết Yêu cầu (Requirements Traceability Matrix — RTM)

- **Dự án:** Hệ thống Thương mại Điện tử Thời trang Streetwear **HK Store**
- **Commit tham chiếu:** `350b8a5`
- **Mục đích:** Bảo đảm 100% yêu cầu chức năng (`FR-01` → `FR-16`) và yêu cầu phi chức năng (`NFR-01` → `NFR-07`) đều có dấu vết đầy đủ sang Use Case, Sơ đồ thiết kế, Bảng CSDL, REST API và Kịch bản/Kết quả kiểm thử thực tế.

---

## 1. Ma trận Truy vết Yêu cầu Chức năng (FR → UC → Sơ đồ → API → Test Case)

| Mã FR | Tên yêu cầu chức năng | Use Case | Sơ đồ / Wireframe liên quan | Bảng CSDL chính | REST API Endpoints thực tế | Test Case & Tệp Jest | Trạng thái |
|---|---|---|---|---|---|---|---|
| **FR-01** | Đăng ký tài khoản & xác thực OTP Gmail phía Server | `UC01` | `use-case`, `AD01` | `users`, `user_addresses` | `POST /api/auth/register/request-otp`, `POST /api/auth/register` | `TC-01` (`auth-rbac.test.js`, `security.test.js`) | Verified (PASS) |
| **FR-02** | Đăng nhập `scrypt`, Bearer Token HMAC & Rate Limit | `UC_LOGIN` | `use-case`, `system-architecture` | `users` | `POST /api/auth/login`, `GET /api/auth/me`, `PUT /api/auth/profile` | `TC-02` (`auth-rbac.test.js`, `security.test.js`) | Verified (PASS) |
| **FR-03** | Quên mật khẩu & đặt lại mật khẩu qua OTP Gmail | `UC_LOGIN` | `use-case` | `users` | `POST /api/auth/forgot-password/request`, `POST /api/auth/forgot-password/reset` | `auth-rbac.test.js` (Password Reset OTP) | Verified (PASS) |
| **FR-04** | Trang chủ động, danh mục, lọc/tìm kiếm, Xem nhanh | `UC_BROWSE`, `UC_DETAIL` | `use-case`, `WF01`, `WF02`, `domain-model` | `categories`, `products`, `product_variants`, `cms_banners`, `flash_sales`, `home_showcases` | `GET /api/bootstrap`, `GET /api/products`, `GET /api/products/:identifier`, `GET /api/categories`, `GET /api/flash-sales/active`, `GET /api/home-showcases` | Kiểm thử UI/API tích hợp | Implemented |
| **FR-05** | Giỏ hàng theo tồn kho, gộp giỏ MySQL & Wishlist | `UC_CART_GUEST`, `UC_PROFILE` | `use-case`, `erd`, `domain-model` | `cart_items`, `wishlists`, `product_variants` | `GET/POST/PUT/DELETE /api/cart*`, `POST /api/cart/merge`, `GET /api/wishlist`, `POST /api/wishlist/toggle` | `orders-inventory.test.js` | Verified (PASS) |
| **FR-06** | Đặt hàng Transaction, khóa tồn kho & chống trùng `Idempotency-Key` | `UC02` | `SD01`, `SD04`, `AD02`, `WF03`, `erd` | `orders`, `order_items`, `product_variants`, `cart_items` | `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:id` | `TC-03`, `TC-05` (`orders-inventory.test.js`, `payments-promos.test.js`, `flash-sale-mysql.test.js`) | Verified (PASS — Real MySQL) |
| **FR-07** | Kiểm tra điều kiện & áp dụng mã giảm giá (Voucher) | `UC03` | `SD01`, `AD02`, `WF03`, `domain-model` | `vouchers`, `orders` | `GET /api/vouchers`, `POST /api/vouchers/validate`, `POST /api/orders` | `TC-06` (`payments-promos.test.js`) | Verified (PASS) |
| **FR-08** | Flash Sale khung giờ, đồng bộ giá & xử lý đồng thời suất cuối | `UC04` | `SD03`, `AD02`, `WF01`, `WF02`, `WF03` | `flash_sales`, `product_variants`, `orders` | `GET /api/flash-sales/active`, `POST /api/orders` | `TC-04`, `TC-06` (`flash-sale-mysql.test.js`, `payments-promos.test.js`) | Verified (PASS — Real MySQL) |
| **FR-09** | Thanh toán VNPay (HMAC-SHA512) / MoMo (HMAC-SHA256) & xác thực IPN | `UC05` | `SD02`, `AD02`, `WF03`, `system-architecture` | `payment_transactions`, `orders` | `POST /api/payments/create`, `GET/POST /api/payments/vnpay/ipn`, `POST /api/payments/momo/ipn`, `GET /api/payments/*/return`, `POST /api/payments/sandbox/confirm`, `GET /api/payments/order/:id` | `TC-07`, `TC-08` (`payments-promos.test.js`) | Verified (PASS — Sandbox + IPN Pipeline) |
| **FR-10** | Hủy đơn hàng, chống IDOR & hoàn kho/suất Flash Sale đúng 1 lần | `UC06` | `SD05`, `AD03`, `erd` | `orders`, `order_items`, `product_variants`, `flash_sales` | `POST /api/orders/:id/cancel` | `TC-09` (`orders-inventory.test.js`) | Verified (PASS) |
| **FR-11** | Hoàn tiền qua cổng thanh toán (Admin) & chống hoàn trùng | `UC07` | `SD05`, `AD03` | `payment_transactions`, `orders` | `POST /api/payments/refund` | `TC-10` (`payments-promos.test.js`) | Verified (PASS — Sandbox Refund) |
| **FR-12** | Vận hành đơn hàng Admin (Trạng thái, Mã vận đơn, Xác nhận tiền) | `UC_ORD_ADM` | `AD03`, `use-case` | `orders` | `PUT /api/orders/:id/status`, `PUT /api/orders/:id/tracking`, `PUT /api/orders/:id/payment` | `orders-inventory.test.js` | Verified (PASS) |
| **FR-13** | Đánh giá sản phẩm xác thực đã mua (`delivered`) | `UC_REVIEW` | `use-case`, `WF02`, `domain-model` | `product_reviews`, `products`, `orders`, `order_items` | `GET /api/products/:id/reviews`, `POST /api/products/:id/reviews` | `orders-inventory.test.js` | Verified (PASS) |
| **FR-14** | Admin CRUD Sản phẩm, Biến thể, Ảnh tải lên & Ảnh 5 Bộ sưu tập | `UC_PROD_ADM` | `use-case`, `erd`, `domain-model` | `products`, `product_variants`, `categories` | `POST/PUT/DELETE /api/products*`, `PUT /api/categories/:slug/image` | `orders-inventory.test.js` | Verified (PASS) |
| **FR-15** | Admin quản lý Người dùng (CSV) & Banner/Lookbook CMS | `UC_USER_CMS` | `use-case`, `WF01`, `domain-model` | `users`, `cms_banners` | `GET/DELETE /api/users*`, `GET/POST/PUT/DELETE /api/cms/banners*`, `GET /api/stats` | `TC-02` (`auth-rbac.test.js`) | Verified (PASS) |
| **FR-16** | Admin quản lý Flash Sale, Mục Mới về/Bán chạy & Voucher tự tạo | `UC08` | `WF04`, `use-case`, `erd`, `domain-model` | `flash_sales`, `home_showcases`, `vouchers` | `GET/POST/PUT/DELETE /api/admin/flash-sales*`, `/api/admin/home-showcases*`, `/api/admin/vouchers*` | `payments-promos.test.js` (Admin CRUD & RBAC) | Verified (PASS) |

---

## 2. Ma trận Truy vết Yêu cầu Phi chức năng (NFR)

| Mã NFR | Nhóm chất lượng | Thiết kế & Tài liệu đối chiếu | Biện pháp kỹ thuật trong mã nguồn | Bằng chứng kiểm chứng |
|---|---|---|---|---|
| **NFR-01** | Bảo mật mật khẩu & khóa phiên | `business-rules.md`, `security/AUDIT_SUMMARY.md` | `scrypt` + random 16-byte salt, `timingSafeEqual`, không hardcode `SESSION_SECRET` | `tests/unit/security.test.js` (5/5 PASS) |
| **NFR-02** | Kiểm soát truy cập (RBAC, IDOR, Dotfile block) | `requirements.md`, `SD05`, `AD03` | `requireAuth`, `requireAdmin`, kiểm tra `order.user_id === req.user.id`, middleware chặn `/.env`, `/.git`, `/server` | `auth-rbac.test.js`, `orders-inventory.test.js` (PASS) |
| **NFR-03** | Toàn vẹn ACID & đồng thời | `erd.mmd`, `SD01`–`SD05` | Prepared Statements (`?`), `db.withTransaction()`, `SELECT ... FOR UPDATE`, `UNIQUE uq_orders_idempotency_key` | `flash-sale-mysql.test.js` trên MySQL thật (2/2 PASS) |
| **NFR-04** | Nhất quán Frontend ↔ Backend | `system-architecture.md`, `business-rules.md` | `localStorage` chỉ làm cache đọc SWR; các lệnh ghi auth/đơn/kho/CMS bắt buộc Backend xác nhận | Rà soát `assets/js/mysql-client.js`, `auth.js`, `orders.js` |
| **NFR-05** | Hiệu năng & Trải nghiệm | `system-architecture.md`, `WF01`–`WF04` | SWR cache + `GET /api/bootstrap`, nén ảnh WebP/JPEG trên client, bố cục responsive | Triển khai thực tế trên Vercel + Render |
| **NFR-06** | Khả năng kiểm thử tự động | `test-cases.md`, `test-results.md` | `server/index.js` xuất `app` độc lập cổng; script `npm test` & `npm run test:concurrency` | 5/5 suites, 25/25 tests PASS |
| **NFR-07** | Minh bạch phạm vi & hạn chế | `system-architecture.md` (AS-IS vs TO-BE), `security/AUDIT_SUMMARY.md` | Ghi rõ giới hạn `localStorage` token, RAM OTP/Rate-Limit, base64 ảnh, Sandbox Refund | Đã đối chiếu đầy đủ trong `docs/` & `security/` |
