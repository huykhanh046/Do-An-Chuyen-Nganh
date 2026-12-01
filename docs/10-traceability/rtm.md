# 10. Ma trận Truy vết Yêu cầu (Requirements Traceability Matrix — RTM)

- **Dự án:** Hệ thống Thương mại Điện tử Thời trang Streetwear **HK Store**
- **Commit tham chiếu:** `350b8a5`
- **Mục đích:** Truy vết chặt chẽ từ Yêu cầu (`FR-01` → `FR-16`, `NFR-01` → `NFR-07`) sang Use Case, Sơ đồ thiết kế, Bảng CSDL, REST API và **đánh giá trung thực mức độ kiểm chứng thực tế** theo 5 mức trạng thái chuẩn.

---

## 1. Quy ước Chuẩn hóa Trạng thái RTM (5 Mức)

| Trạng thái | Ý nghĩa chuẩn | Tiêu chí gán nhãn |
|---|---|---|
| **`Implemented`** | Đã triển khai mã nguồn | Chức năng đã hoàn thiện trong mã nguồn nhưng chưa có biên bản kiểm thử chính thức riêng. |
| **`Verified – Automated`** | Đã kiểm thử tự động | Toàn bộ luồng chính & ngoại lệ trọng yếu của yêu cầu đã được kiểm thử tự động (Jest / Supertest / Real MySQL) và đạt PASS. |
| **`Verified – Manual`** | Đã kiểm thử thủ công | Chưa có test tự động (E2E trình duyệt), đã kiểm chứng trực tiếp trên giao diện vận hành thực tế (Vercel / localhost). |
| **`Partially Verified`** | Mới kiểm thử một phần | Một phần nghiệp vụ cốt lõi đã có test tự động PASS, nhưng các thao tác còn lại (VD: sửa/xóa, UI E2E, hoặc kết nối Live Merchant thật) mới kiểm thử thủ công hoặc chưa có test tự động. |
| **`Not Tested`** | Chưa kiểm thử | Chưa thực hiện kiểm thử tự động lẫn kiểm thử thủ công. |

---

## 2. Ma trận Truy vết Yêu cầu Chức năng (FR-01 → FR-16)

| Mã FR | Tên yêu cầu chức năng | Use Case | Sơ đồ / Wireframe | Bảng CSDL chính | REST API Endpoints thực tế | Kiểm thử liên kết | Trạng thái RTM | Ghi chú phạm vi kiểm chứng |
|---|---|---|---|---|---|---|---|---|
| **FR-01** | Đăng ký tài khoản & xác thực OTP Gmail phía Server | `UC01` | `use-case`, `AD01` | `users`, `user_addresses` | `POST /api/auth/register/request-otp`, `POST /api/auth/register` | `TC-01` (`auth-rbac.test.js`, `security.test.js`) | **`Verified – Automated`** | Kiểm thử tự động sinh OTP server, không lộ OTP, chặn OTP giả, đăng ký thành công & băm `scrypt` (Mock Mail Relay). |
| **FR-02** | Đăng nhập `scrypt`, Bearer Token HMAC, Rate Limit & chặn `banned` | `UC_LOGIN` | `use-case`, `system-architecture` | `users` | `POST /api/auth/login`, `GET /api/auth/me` | `TC-02` (`auth-rbac.test.js`, `security.test.js`) | **`Verified – Automated`** | Kiểm thử tự động login `200`, sai mật khẩu `401`, khóa `banned` `403`, rate-limit `429`, token giả mạo. |
| **FR-03** | Quên mật khẩu & đặt lại mật khẩu qua OTP Gmail | `UC_LOGIN` | `use-case` | `users` | `POST /api/auth/forgot-password/request`, `POST /api/auth/forgot-password/reset` | `auth-rbac.test.js` (Password Reset OTP) | **`Verified – Automated`** | Kiểm thử tự động cấp OTP reset, cập nhật `password_hash` mới và đăng nhập lại thành công. |
| **FR-04** | Trang chủ động, danh mục, lọc/tìm kiếm, Xem nhanh (Quick View) | `UC_BROWSE`, `UC_DETAIL` | `use-case`, `WF01`, `WF02`, `domain-model` | `categories`, `products`, `product_variants`, `cms_banners`, `flash_sales`, `home_showcases` | `GET /api/bootstrap`, `GET /api/products*`, `GET /api/categories`, `GET /api/flash-sales/active`, `GET /api/home-showcases` | Kiểm thử giao diện thực tế (chưa có Playwright E2E) | **`Verified – Manual`** | Đã kiểm chứng hiển thị Trang chủ, 5 Bộ sưu tập, Flash Sale, Mới về, Lookbook, Bán chạy, Quick View trên Vercel. |
| **FR-05** | Giỏ hàng theo tồn kho, gộp giỏ MySQL & Wishlist | `UC_CART_GUEST`, `UC_PROFILE` | `use-case`, `erd`, `domain-model` | `cart_items`, `wishlists`, `product_variants` | `GET/POST/PUT/DELETE /api/cart*`, `POST /api/cart/merge`, `GET /api/wishlist`, `POST /api/wishlist/toggle` | `orders-inventory.test.js` (một phần) | **`Partially Verified`** | Tự động: đọc & xóa `cart_items` khi đặt đơn. Thủ công: các API thêm/sửa/xóa giỏ, gộp giỏ và bật/tắt Wishlist. |
| **FR-06** | Đặt hàng Transaction, khóa tồn kho & chống trùng `Idempotency-Key` | `UC02` | `SD01`, `SD04`, `AD02`, `WF03`, `erd` | `orders`, `order_items`, `product_variants`, `cart_items` | `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:id` | `TC-03`, `TC-05` (`orders-inventory.test.js`, `payments-promos.test.js`, `flash-sale-mysql.test.js`) | **`Verified – Automated`** | Đã kiểm thử tự động trừ kho, rollback khi thiếu hàng (`400`) và chống trùng `Idempotency-Key` trên cả Mock DB lẫn **MySQL InnoDB thật**. |
| **FR-07** | Kiểm tra điều kiện & áp dụng mã giảm giá (Voucher) | `UC03` | `SD01`, `AD02`, `WF03`, `domain-model` | `vouchers`, `orders` | `GET /api/vouchers`, `POST /api/vouchers/validate`, `POST /api/orders` | `TC-06` (`payments-promos.test.js`) | **`Verified – Automated`** | Đã kiểm thử tự động validate hợp lệ/hết hạn/chưa đủ ngưỡng tối thiểu, tính giảm giá & tăng `used_count` trong transaction. |
| **FR-08** | Flash Sale khung giờ, đồng bộ giá & xử lý đồng thời suất cuối | `UC04` | `SD03`, `AD02`, `WF01`, `WF02`, `WF03` | `flash_sales`, `product_variants`, `orders` | `GET /api/flash-sales/active`, `POST /api/orders` | `TC-04`, `TC-06` (`flash-sale-mysql.test.js`, `payments-promos.test.js`) | **`Partially Verified`** | Tự động (**Real MySQL**): tranh chấp 2 khách mua suất cuối (`FOR UPDATE`) & giới hạn suất. Thủ công: đồng bộ giá đỏ/gạch ngang trên 5 màn hình UI. |
| **FR-09** | Thanh toán VNPay (HMAC-SHA512) / MoMo (HMAC-SHA256) & xác thực IPN | `UC05` | `SD02`, `AD02`, `WF03`, `system-architecture` | `payment_transactions`, `orders` | `POST /api/payments/create`, `/vnpay/ipn`, `/momo/ipn`, `/return`, `/sandbox/confirm` | `TC-07`, `TC-08` (`payments-promos.test.js`) | **`Partially Verified`** | Tự động: tạo giao dịch ký số, từ chối sai chữ ký (`97`), sai tiền (`04`/`4`), chống IPN lặp (`02`). Chưa test tự động với máy chủ Merchant Live thật. |
| **FR-10** | Hủy đơn hàng, chống IDOR & hoàn kho/suất Flash Sale đúng 1 lần | `UC06` | `SD05`, `AD03`, `erd` | `orders`, `order_items`, `product_variants`, `flash_sales` | `POST /api/orders/:id/cancel` | `TC-09` (`orders-inventory.test.js`) | **`Verified – Automated`** | Tự động kiểm tra chặn IDOR (`403`), hoàn kho 1 lần (`restocked=1`), chặn hủy lặp (`400`) và chuyển `paid → refund_pending`. |
| **FR-11** | Hoàn tiền qua cổng thanh toán (Admin) & chống hoàn trùng | `UC07` | `SD05`, `AD03` | `payment_transactions`, `orders` | `POST /api/payments/refund` | `TC-10` (`payments-promos.test.js`) | **`Partially Verified`** | Tự động: chặn không phải Admin (`403`), hoàn tiền `200`, chặn hoàn trùng (`409`) ở chế độ Sandbox. Chưa kết nối API hoàn tiền ngân hàng Live thật. |
| **FR-12** | Vận hành đơn hàng Admin (Trạng thái, Mã vận đơn, Thanh toán, PDF) | `UC_ORD_ADM` | `AD03`, `use-case` | `orders` | `PUT /api/orders/:id/status`, `PUT /api/orders/:id/tracking`, `PUT /api/orders/:id/payment` | `orders-inventory.test.js` | **`Partially Verified`** | Tự động: máy trạng thái đơn hàng & xác nhận thanh toán Admin. Thủ công: gắn mã vận đơn (`tracking`) & xuất hóa đơn PDF. |
| **FR-13** | Đánh giá sản phẩm xác thực đã mua (`delivered`) | `UC_REVIEW` | `use-case`, `WF02`, `domain-model` | `product_reviews`, `products`, `orders`, `order_items` | `GET/POST /api/products/:id/reviews` | `orders-inventory.test.js` | **`Verified – Automated`** | Tự động kiểm tra chặn đánh giá trước `delivered`, mở khóa sau `delivered` và chặn đánh giá vượt số đơn đã nhận. |
| **FR-14** | Admin CRUD Sản phẩm, Biến thể, Ảnh tải lên & Ảnh 5 Bộ sưu tập | `UC_PROD_ADM` | `use-case`, `erd`, `domain-model` | `products`, `product_variants`, `categories` | `POST/PUT/DELETE /api/products*`, `PUT /api/categories/:slug/image` | `orders-inventory.test.js` (một phần) | **`Partially Verified`** | Tự động: kiểm tra validation giá âm, trùng biến thể, tồn kho nguyên khi tạo sản phẩm. Thủ công: sửa/xóa sản phẩm, nén ảnh & đổi ảnh 5 Bộ sưu tập. |
| **FR-15** | Admin quản lý Người dùng (CSV) & Banner/Lookbook CMS | `UC_USER_CMS` | `use-case`, `WF01`, `domain-model` | `users`, `cms_banners` | `GET/DELETE /api/users*`, `/api/cms/banners*`, `GET /api/stats` | `TC-02` (`auth-rbac.test.js`) | **`Partially Verified`** | Tự động: phân quyền RBAC trên `GET /api/users`. Thủ công: xóa tài khoản khách, xuất CSV và CRUD Banner/Lookbook CMS. |
| **FR-16** | Admin quản lý Flash Sale, Mục Mới về/Bán chạy & Voucher tự tạo | `UC08` | `WF04`, `use-case`, `erd`, `domain-model` | `flash_sales`, `home_showcases`, `vouchers` | `/api/admin/flash-sales*`, `/api/admin/home-showcases*`, `/api/admin/vouchers*` | `payments-promos.test.js` (Admin CRUD & RBAC) | **`Partially Verified`** | Tự động: RBAC, tạo mới, kiểm tra trùng mã & điều kiện giá cho Flash Sale & Voucher. Thủ công: thao tác sửa/xóa, quản lý `home_showcases` & giao diện Tab 6. |

---

## 3. Ma trận Truy vết Yêu cầu Phi chức năng (NFR-01 → NFR-07)

| Mã NFR | Nhóm chất lượng | Tài liệu đối chiếu | Biện pháp kỹ thuật trong mã nguồn | Bằng chứng kiểm chứng | Trạng thái RTM |
|---|---|---|---|---|---|
| **NFR-01** | Bảo mật mật khẩu & khóa phiên | `business-rules.md`, `security/AUDIT_SUMMARY.md` | `scrypt` + random 16-byte salt, `timingSafeEqual`, không hardcode `SESSION_SECRET` | `tests/unit/security.test.js` (5/5 PASS) | **`Verified – Automated`** |
| **NFR-02** | Kiểm soát truy cập (RBAC, IDOR, Dotfile block) | `requirements.md`, `SD05`, `AD03` | `requireAuth`, `requireAdmin`, kiểm tra `order.user_id === req.user.id`, chặn tĩnh `/.env`, `/.git`, `/server` | `auth-rbac.test.js`, `orders-inventory.test.js` | **`Verified – Automated`** |
| **NFR-03** | Toàn vẹn ACID & xử lý đồng thời | `erd.mmd`, `SD01`–`SD05` | Prepared Statements (`?`), `db.withTransaction()`, `SELECT ... FOR UPDATE`, `UNIQUE uq_orders_idempotency_key` | `flash-sale-mysql.test.js` trên MySQL thật (2/2 PASS) | **`Verified – Automated`** |
| **NFR-04** | Nhất quán Frontend ↔ Backend | `system-architecture.md`, `business-rules.md` | `localStorage` chỉ làm cache đọc SWR; các lệnh ghi auth/đơn/kho/CMS bắt buộc Backend xác nhận | Rà soát mã nguồn & kiểm thử thủ công ngắt Backend | **`Verified – Manual`** |
| **NFR-05** | Hiệu năng & Trải nghiệm | `system-architecture.md`, `WF01`–`WF04` | SWR cache + `GET /api/bootstrap`, nén ảnh WebP/JPEG trên client, bố cục responsive | Kiểm thử thủ công trên Vercel + Render (chưa đo tải tự động) | **`Verified – Manual`** |
| **NFR-06** | Khả năng kiểm thử tự động | `test-cases.md`, `test-results.md` | `server/index.js` xuất `app` độc lập cổng; script `npm test` & `npm run test:concurrency` | 5/5 suites, 25/25 tests PASS thực tế | **`Verified – Automated`** |
| **NFR-07** | Minh bạch phạm vi & hạn chế | `system-architecture.md` (AS-IS vs TO-BE), `security/AUDIT_SUMMARY.md` | Ghi rõ giới hạn `localStorage` token, RAM OTP/Rate-Limit, base64 ảnh, Sandbox Refund | Đối chiếu trực tiếp báo cáo tài liệu & mã nguồn | **`Verified – Manual`** |

---

## 4. Tóm tắt Mức độ Bao phủ Kiểm thử (Tổng 23 Yêu cầu: 16 FR + 7 NFR)

| Trạng thái RTM | Số lượng FR | Số lượng NFR | Tổng cộng | Ghi chú định hướng nâng cao |
|---|---:|---:|---:|---|
| **`Verified – Automated`** | 7 | 4 | **11** | Đã bao phủ tự động đầy đủ các nghiệp vụ cốt lõi & bảo mật quan trọng nhất. |
| **`Partially Verified`** | 8 | 0 | **8** | Đã có test tự động cho luồng lõi; phần CRUD phụ/UI hoặc Live Merchant cần bổ sung thêm test. |
| **`Verified – Manual`** | 1 | 3 | **4** | Thuộc nhóm giao diện, hiệu năng & vận hành; đề xuất bổ sung Playwright E2E ở giai đoạn sau. |
| **`Implemented`** | 0 | 0 | **0** | — |
| **`Not Tested`** | 0 | 0 | **0** | Không có yêu cầu nào bỏ sót kiểm thử. |
