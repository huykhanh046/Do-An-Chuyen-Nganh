# 01. Phân tích Yêu cầu Hệ thống — HK Store

- **Dự án:** Hệ thống thương mại điện tử thời trang Streetwear **HK Store**
- **Commit tham chiếu (Baseline):** `350b8a5` (nhánh `Khanhcoder` / `main`)
- **Ngày lập tài liệu:** 2026-12-02
- **Nguồn đối chiếu thực tế:** `README.md`, `server/index.js`, `server/db.js`, `database_setup.sql`, các trang HTML và `assets/js/`.

---

## 1. Khảo sát ngắn & Bài toán thực tế

Các cửa hàng thời trang nội địa (Local Brand / Streetwear) thường gặp bốn điểm nghẽn khi bán hàng trực tuyến:
1. **Sai lệch tồn kho theo biến thể (Size × Màu sắc):** Cùng một mẫu áo có nhiều tổ hợp Size (`S/M/L/XL/One size`) và Màu sắc (`SKU` riêng). Nếu không khóa bản ghi ở tầng CSDL khi nhiều khách đặt mua cùng lúc (đặc biệt dịp Flash Sale), tồn kho dễ bị bán vượt (overselling / tồn kho âm).
2. **Đặt đơn trùng lặp & rủi ro giả mạo thanh toán:** Khách bấm nút đặt hàng nhiều lần khi mạng chậm dẫn đến trừ kho 2 lần; hoặc thanh toán QR chỉ xác nhận phía giao diện mà không xác thực chữ ký IPN từ máy chủ.
3. **Đánh giá giả mạo & vận hành khuyến mãi thủ công:** Khách chưa mua vẫn gửi được đánh giá; quản trị viên phải sửa mã nguồn mỗi khi đổi Banner, bộ sưu tập, đợt Flash Sale, mục Sản phẩm mới về/Bán chạy hoặc tạo mã Voucher mới.
4. **Tính nhất quán dữ liệu giữa trình duyệt và CSDL:** Lưu tạm cục bộ giúp tải trang nhanh nhưng mọi thao tác ghi quan trọng (xác thực, đặt hàng, hủy đơn, cập nhật kho/CMS) phải có xác nhận thành công từ Backend MySQL.

**Phạm vi giải pháp HK Store:** Xây dựng hệ thống Fullstack gồm Frontend tĩnh (`HTML5/CSS3/Vanilla JS`, triển khai Vercel), Backend REST API (`Node.js/Express`, triển khai Render) và CSDL quan hệ 15 bảng (`MySQL 8.0+ / TiDB Cloud Serverless`).

---

## 2. Danh sách Tác nhân (Actors) & Hệ thống bên ngoài

| Mã Actor | Tên tác nhân | Loại | Vai trò & quyền hạn thực tế trong mã nguồn |
|---|---|---|---|
| **ACT-01** | **Khách vãng lai (Guest)** | Người dùng | Xem trang chủ (Hero Banner, 5 Bộ sưu tập, Flash Sale, Mới về, Lookbook, Bán chạy), tìm kiếm/lọc sản phẩm, xem chi tiết/xem nhanh, thêm giỏ hàng tạm (`localStorage`), dùng Chatbot AI tư vấn, đăng ký tài khoản (qua OTP Gmail) hoặc đăng nhập/quên mật khẩu. |
| **ACT-02** | **Khách hàng (Customer)** | Người dùng (`role = 'customer'`) | Toàn bộ quyền của Guest + tự động gộp giỏ hàng vào MySQL khi đăng nhập (`POST /api/cart/merge`), lưu danh sách Yêu thích (Wishlist), áp dụng Voucher, đặt hàng (COD / Chuyển khoản / VNPay / MoMo), theo dõi vận đơn, in hóa đơn PDF, hủy đơn ở trạng thái `pending`, và gửi đánh giá sản phẩm sau khi đơn đạt trạng thái `delivered`. |
| **ACT-03** | **Quản trị viên (Admin)** | Người dùng (`role = 'admin'`) | Đăng nhập trang quản trị `admin.html` (6 tab): xem thống kê doanh thu & cảnh báo hết/sắp hết hàng, CRUD sản phẩm & biến thể tồn kho, cập nhật ảnh 5 bộ sưu tập, duyệt/cập nhật trạng thái đơn hàng & mã vận đơn, hủy đơn, xác nhận thanh toán chuyển khoản & hoàn tiền qua cổng thanh toán, quản lý người dùng & xuất CSV, quản lý Banner CMS, quản lý Flash Sale theo đợt, quản lý mục Mới về/Bán chạy và tự tạo mã Voucher. |
| **EXT-01** | **Dịch vụ Email (Google Apps Script Relay)** | Hệ thống ngoài | Gửi email chứa mã OTP 6 chữ số (đăng ký & đặt lại mật khẩu) từ phía Backend (`mailTransport.sendMail` gọi `GOOGLE_MAIL_SCRIPT_URL`) và gửi email xác nhận đơn hàng/trạng thái giao hàng. |
| **EXT-02** | **Cổng thanh toán VNPay / MoMo** | Hệ thống ngoài | Tiếp nhận yêu cầu tạo giao dịch ký số (`HMAC-SHA512` với VNPay, `HMAC-SHA256` với MoMo), trả callback Return URL và gọi IPN Webhook về Backend. *Phạm vi hiện tại:* Hỗ trợ chạy chế độ **Live/Merchant** khi cấu hình biến môi trường (`VNPAY_TMN_CODE`/`VNPAY_HASH_SECRET`/`MOMO_*`) và chế độ **Sandbox nội bộ** ký số qua cùng pipeline IPN khi chưa nạp khóa merchant thật. |

---

## 3. Yêu cầu Chức năng (Functional Requirements — FR)

| Mã FR | Phân hệ | Mô tả yêu cầu chức năng | Đường dẫn API / Trang thực tế |
|---|---|---|---|
| **FR-01** | Xác thực | Đăng ký tài khoản 2 bước bằng mã OTP 6 chữ số do Backend sinh, băm HMAC-SHA256, hiệu lực 5 phút, tối đa 5 lần thử sai. | `POST /api/auth/register/request-otp`, `POST /api/auth/register` (`register.html`) |
| **FR-02** | Xác thực | Đăng nhập bằng email & mật khẩu băm `scrypt`, cấp Bearer Token HMAC-SHA256 (hạn 7 ngày), giới hạn tần suất (rate-limit 10 lần/15 phút) và khóa tài khoản `banned`. | `POST /api/auth/login`, `GET /api/auth/me` (`login.html`) |
| **FR-03** | Xác thực | Khôi phục mật khẩu qua mã OTP 6 chữ số gửi Gmail, xác thực phía server và cập nhật `password_hash` mới. | `POST /api/auth/forgot-password/request`, `POST /api/auth/forgot-password/reset` |
| **FR-04** | Khám phá & Danh mục | Hiển thị Trang chủ động (Hero Carousel CMS, 5 Bộ sưu tập, Flash Sale đếm ngược, Sản phẩm mới về, Lookbook, Sản phẩm bán chạy nhất), lọc sản phẩm theo danh mục/giá/size/màu/từ khóa, phân trang và Xem nhanh (Quick View). | `GET /api/bootstrap`, `GET /api/products`, `GET /api/categories`, `GET /api/flash-sales/active`, `GET /api/home-showcases` (`index.html`, `products.html`, `product.html`) |
| **FR-05** | Giỏ hàng & Yêu thích | Thêm/cập nhật/xóa biến thể trong giỏ theo tồn kho thực tế, tự động gộp giỏ khách khi đăng nhập, bật/tắt Wishlist đồng bộ MySQL. | `GET/POST/PUT/DELETE /api/cart*`, `POST /api/cart/merge`, `POST /api/wishlist/toggle` (`cart.html`) |
| **FR-06** | Đặt hàng & Chống trùng | Tạo đơn hàng trong MySQL Transaction, khóa tồn kho `SELECT ... FOR UPDATE`, lưu bản chụp (snapshot) giá/biến thể/địa chỉ, xóa giỏ hàng, và chống tạo đơn trùng qua `Idempotency-Key` (`UNIQUE`). | `POST /api/orders` (`checkout.html`, `order-success.html`) |
| **FR-07** | Khuyến mãi Voucher | Kiểm tra điều kiện Voucher (kích hoạt, khung thời gian, lượt dùng, giá trị đơn tối thiểu, loại giảm `%`/`fixed`/`freeship`, trần `max_discount`) trước và trong transaction đặt hàng. | `GET /api/vouchers`, `POST /api/vouchers/validate`, `POST /api/orders` |
| **FR-08** | Flash Sale & Đồng thời | Áp dụng giá Flash Sale đồng bộ từ Trang chủ → Chi tiết sản phẩm → Xem nhanh → Giỏ hàng → Thanh toán; khóa `flash_sales ... FOR UPDATE` trong transaction để giới hạn đúng `flash_stock_limit` khi nhiều khách đặt đồng thời. | `GET /api/flash-sales/active`, `POST /api/orders` |
| **FR-09** | Thanh toán VNPay / MoMo | Tạo giao dịch ký số (`POST /api/payments/create`), xác thực IPN Webhook bằng `crypto.timingSafeEqual`, kiểm tra khớp số tiền, chống xử lý trùng (`RspCode: "02"` / `alreadyProcessed`), chặn client tự gửi `paymentStatus: "paid"`. | `POST /api/payments/create`, `GET/POST /api/payments/vnpay/ipn`, `POST /api/payments/momo/ipn`, `POST /api/payments/sandbox/confirm` |
| **FR-10** | Hủy đơn & Hoàn kho | Khách hàng hủy đơn `pending` của chính mình; Admin hủy đơn `pending`/`confirmed`. Hoàn tồn kho biến thể và suất Flash Sale **đúng 1 lần** (`restocked = 1`); đơn đã `paid` tự chuyển sang `refund_pending`. | `POST /api/orders/:id/cancel` (`order-detail.html`, `admin.html`) |
| **FR-11** | Hoàn tiền cổng thanh toán | Admin thực hiện hoàn tiền cho đơn `paid`/`refund_pending`, khóa bản ghi chống hoàn tiền trùng lặp (`409`), lưu `refund_ref`, `refund_reason`, `refunded_at`. | `POST /api/payments/refund` (`admin.html`) |
| **FR-12** | Vận hành đơn hàng (Admin) | Admin duyệt chuyển trạng thái đơn hợp lệ (`pending → confirmed → shipping → delivered`), gắn đơn vị vận chuyển & mã vận đơn, xác nhận đã nhận chuyển khoản hoặc thu COD, xuất hóa đơn PDF. | `PUT /api/orders/:id/status`, `PUT /api/orders/:id/tracking`, `PUT /api/orders/:id/payment` |
| **FR-13** | Đánh giá xác thực đã mua | Chỉ khách hàng đã đăng nhập và có đơn hàng chứa sản phẩm ở trạng thái `delivered` mới được gửi đánh giá (chặn trùng theo số đơn đã nhận), tự tính lại `rating` & `review_count`. | `GET/POST /api/products/:id/reviews` (`order-detail.html`, `product.html`) |
| **FR-14** | Quản lý Sản phẩm & Ảnh | Admin CRUD sản phẩm & biến thể (kiểm tra trùng SKU `409`, trùng cặp Size×Màu, tồn kho nguyên không âm), tải ảnh từ máy tính nén WebP/JPEG lưu trực tiếp MySQL `MEDIUMTEXT`, đổi ảnh 5 Bộ sưu tập. | `POST/PUT/DELETE /api/products*`, `PUT /api/categories/:slug/image` |
| **FR-15** | Quản lý Người dùng & CMS | Admin xem thống kê/danh sách tài khoản, xuất CSV, xóa tài khoản khách (chặn tự xóa hoặc xóa Admin); CRUD & bật/tắt Hero Banner, Lookbook, Promo Bar. | `GET/DELETE /api/users*`, `GET/POST/PUT/DELETE /api/cms/banners*` |
| **FR-16** | Quản lý Flash Sale, Trưng bày & Voucher (Admin) | Admin tạo/sửa/xóa/bật-tắt sự kiện Flash Sale theo khung giờ, chọn & sắp xếp sản phẩm cho mục **Sản phẩm mới về** / **Sản phẩm bán chạy nhất**, và tự tạo/sửa/xóa/bật-tắt mã Voucher riêng. | `GET/POST/PUT/DELETE /api/admin/flash-sales*`, `/api/admin/home-showcases*`, `/api/admin/vouchers*` |

---

## 4. Yêu cầu Phi chức năng (Non-Functional Requirements — NFR)

| Mã NFR | Nhóm chất lượng | Tiêu chuẩn & hiện trạng thực tế trong hệ thống |
|---|---|---|
| **NFR-01** | **Bảo mật xác thực & mật khẩu** | Mật khẩu băm bằng `crypto.scryptSync` + salt ngẫu nhiên 16 byte, đối chiếu hằng thời gian `crypto.timingSafeEqual`. Không lưu `SESSION_SECRET` cứng trong mã nguồn (tự sinh khóa ngẫu nhiên 256-bit nếu thiếu env var). |
| **NFR-02** | **Kiểm soát truy cập (RBAC & IDOR)** | Mọi API quản trị bắt buộc qua `requireAuth` + `requireAdmin` (`401`/`403`). Khách hàng chỉ xem/hủy được đơn của chính mình (`order.user_id === req.user.id`). Chặn truy cập tĩnh qua HTTP tới `/.env`, `/.git`, `/server`, `/tests`, `/security`, `*.sql` (`403`). |
| **NFR-03** | **Toàn vẹn dữ liệu & đồng thời** | Toàn bộ truy vấn dùng Prepared Statements (`mysql2` `?`). Trừ tồn kho, trừ suất Flash Sale, trừ lượt Voucher và xử lý IPN/hoàn tiền thực hiện trong MySQL Transaction với khóa bi quan `SELECT ... FOR UPDATE`. |
| **NFR-04** | **Nhất quán Frontend ↔ Backend** | `localStorage` chỉ làm bộ nhớ đệm đọc (Stale-While-Revalidate). Mọi thao tác ghi quan trọng (auth, đặt/hủy đơn, sản phẩm, CMS, đánh giá) bắt buộc có xác nhận thành công từ Backend MySQL. |
| **NFR-05** | **Hiệu năng & Trải nghiệm** | Giao diện tải tức thì từ cache rồi đồng bộ nền qua `GET /api/bootstrap`; ảnh upload tự động nén tối ưu WebP/JPEG trên client; hỗ trợ responsive Desktop & Mobile. |
| **NFR-06** | **Khả năng kiểm thử & bảo trì** | `server/index.js` xuất `app` (chỉ lắng nghe cổng khi `require.main === module`), có bộ kiểm thử tự động `npm test` (Jest + Supertest) và kiểm thử đồng thời trên MySQL thật `npm run test:concurrency`. |
| **NFR-07** | **Báo cáo bảo mật trung thực & giới hạn biết trước** | Ghi nhận rõ các giới hạn trong phạm vi đồ án tại `security/AUDIT_SUMMARY.md`: Bearer Token lưu `localStorage` (do khác apex domain `vercel.app` ↔ `onrender.com`), bộ nhớ OTP & Rate Limit lưu trong RAM (`Map`), ảnh lưu base64 trong `MEDIUMTEXT`, hoàn tiền cổng thanh toán chạy ở chế độ Sandbox nội bộ khi chưa cấu hình khóa merchant thật. |
