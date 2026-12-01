# 07. Kiến trúc Hệ thống (AS-IS & Định hướng TO-BE) — HK Store

- **Commit tham chiếu:** `350b8a5`
- **Sơ đồ nguồn:** [system-architecture.mmd](system-architecture.mmd) · **Ảnh xuất:** [system-architecture.svg](system-architecture.svg) · [system-architecture.png](system-architecture.png)

---

## 1. Kiến trúc Hiện tại (AS-IS — Thực tế triển khai tại commit `350b8a5`)

Hệ thống **HK Store** vận hành theo kiến trúc **Client–Server tách biệt Frontend và Backend (Decoupled Web Architecture)** gồm 4 tầng chính và 2 tích hợp bên ngoài:

### 1.1. Tầng Khách hàng & Bộ nhớ đệm Trình duyệt
- Người dùng truy cập qua trình duyệt Desktop/Mobile.
- `localStorage` được dùng cho **đọc nhanh theo mẫu Stale-While-Revalidate (SWR)** (hiển thị ngay danh mục, sản phẩm, Flash Sale, CMS từ cache trong khi gọi nền `GET /api/bootstrap`), giữ giỏ hàng tạm của khách vãng lai trước khi đăng nhập, và lưu `Bearer Token` phiên đăng nhập.
- **Nguyên tắc nhất quán dữ liệu:** Mọi thao tác ghi quan trọng (đăng ký/đăng nhập, đặt hàng, hủy đơn, thanh toán, đánh giá, quản trị sản phẩm/CMS/khuyến mãi) bắt buộc gửi lên Backend và chỉ thành công khi MySQL xác nhận — **không** ghi giả lập vào `localStorage` khi Backend ngoại tuyến.

### 1.2. Tầng Giao diện Tĩnh (Frontend — Vercel)
- Gồm 12 trang HTML tĩnh (`index.html`, `products.html`, `product.html`, `cart.html`, `checkout.html`, `order-success.html`, `order-detail.html`, `account.html`, `login.html`, `register.html`, `admin.html`, `about.html`) kết hợp CSS thuần và các mô-đun Vanilla JavaScript (`assets/js/mysql-client.js`, `auth.js`, `products.js`, `cart.js`, `orders.js`, `cms.js`, `reviews.js`, `chatbot.js`, `assets/js/pages/*.js`).
- Gọi Backend qua `HK.MySQLClient` (`fetch` JSON + `Authorization: Bearer <token>` + `Idempotency-Key` cho tạo đơn).

### 1.3. Tầng Ứng dụng API (Backend — Render Web Service)
- Xây dựng bằng **Node.js + Express (`server/index.js`)** và bộ quản lý kết nối **`server/db.js`** (`mysql2/promise` Connection Pool + hàm `withTransaction(conn)`).
- Cung cấp **66 REST API endpoints** (bao gồm `/api/health`, `/api/bootstrap`, Auth/OTP, Catalog, Cart, Orders, Payments/IPN/Refund, Reviews, Wishlist, CMS, Flash Sale, Home Showcases, Vouchers và Admin CRUD).
- Lớp bảo mật tích hợp sẵn: kiểm soát CORS, security headers, chặn phục vụ tĩnh tệp nhạy cảm (`/.env`, `/.git`, `/server`, `/tests`, `/security`, `*.sql`), Rate Limit theo IP/Email trong RAM, xác thực chữ ký token HMAC-SHA256 (`requireAuth`) và kiểm tra vai trò (`requireAdmin`).

### 1.4. Tầng Dữ liệu (MySQL 8.0+ / TiDB Cloud Serverless)
- Cơ sở dữ liệu quan hệ **15 bảng chuẩn InnoDB** khởi tạo từ `database_setup.sql`, kết nối qua TLS/SSL trên Cloud (TiDB) hoặc TCP cục bộ (XAMPP MySQL khi phát triển & chạy test đồng thời).
- Đảm bảo tính ACID qua **MySQL Transaction** và khóa bi quan mức dòng **`SELECT ... FOR UPDATE`** cho: tồn kho `product_variants`, hạn mức `flash_sales`, lượt dùng `vouchers`, bản ghi `orders` và `payment_transactions`.

### 1.5. Tích hợp Bên ngoài
- **Google Apps Script Mail Relay:** Gửi email chứa mã OTP 6 chữ số (đăng ký, quên mật khẩu) và thông báo đơn hàng từ phía Backend.
- **Cổng thanh toán VNPay / MoMo:**
  - *Chế độ Live/Merchant:* Kích hoạt tự động khi khai báo đủ biến môi trường (`VNPAY_TMN_CODE`/`VNPAY_HASH_SECRET` hoặc `MOMO_PARTNER_CODE`/`MOMO_ACCESS_KEY`/`MOMO_SECRET_KEY`), chuyển hướng người dùng sang `payUrl` thật và nhận IPN Webhook từ cổng.
  - *Chế độ Sandbox nội bộ:* Khi chưa có khóa merchant thật, Backend vẫn sinh `txnRef`, ký `HMAC-SHA512`/`HMAC-SHA256`, mở Modal QR có làm mới 60 giây, và xác nhận qua `POST /api/payments/sandbox/confirm` đi xuyên qua đúng hàm xác thực IPN (`processVnpayIpn` / `processMomoIpn`).

---

## 2. So sánh Hiện trạng (AS-IS) và Định hướng Nâng cấp (TO-BE)

Để phản ánh trung thực phạm vi đồ án (đồng bộ với `security/AUDIT_SUMMARY.md`), bảng dưới đây phân tách rõ phần **đã hoàn thành (AS-IS)** và các hạng mục **đề xuất nâng cấp khi vận hành thực tế quy mô lớn (TO-BE)**:

| Hạng mục kiến trúc | Hiện trạng AS-IS (Commit `350b8a5`) | Hạn chế biết trước | Định hướng TO-BE (Production mở rộng) |
|---|---|---|---|
| **Tổ chức mã nguồn Backend** | Tập trung trong 1 tệp `server/index.js` (~3.900 dòng) + `server/db.js` để triển khai gọn và kiểm soát nhanh. | Khó bảo trì song song nhiều lập trình viên khi mở rộng thêm hàng chục phân hệ. | Tách theo kiến trúc phân lớp: `routes/` → `controllers/` → `services/` → `repositories/` + middleware riêng. |
| **Tổ chức Admin Dashboard** | Tập trung trong `assets/js/pages/admin-page.js` (6 tab quản trị). | Tệp lớn khi thêm biểu đồ BI, phân quyền nhân viên kho/CSKH. | Tách thành mô-đun theo từng tab (`admin-orders.js`, `admin-products.js`, `admin-promos.js`, ...) hoặc dùng SPA framework. |
| **Lưu trữ Phiên đăng nhập (Token)** | Bearer Token HMAC-SHA256 lưu trong `localStorage` (do Frontend ở `*.vercel.app` và Backend ở `*.onrender.com` khác apex domain). | Nếu phát sinh lỗ hổng XSS, mã độc JS có thể đọc `localStorage`. | Gắn tên miền chung (VD: `hkstore.vn` + `api.hkstore.vn`) và dùng Cookie `HttpOnly; Secure; SameSite=Lax` + cơ chế Refresh Token. |
| **Lưu trữ OTP & Rate Limit** | Lưu trong RAM (`Map` của tiến trình Node.js). | Mất trạng thái khi server restart và không chia sẻ giữa nhiều instance chạy song song. | Chuyển bộ đệm OTP (TTL 5 phút) và Rate Limit sang **Redis** dùng chung. |
| **Lưu trữ Hình ảnh Sản phẩm / Banner** | Nén WebP/JPEG trên client và lưu chuỗi Data URL (`base64`) vào cột `MEDIUMTEXT` trong MySQL. | Tăng dung lượng sao lưu CSDL và không tận dụng CDN edge caching cho ảnh. | Lưu ảnh lên **Object Storage + CDN** (Cloudinary / AWS S3 / Cloudflare R2), MySQL chỉ lưu URL ngắn. |
| **Thanh toán & Hoàn tiền Live** | Đã đủ ký số, IPN kiểm tra chữ ký/số tiền/trùng lặp; `POST /api/payments/refund` hiện ghi nhận mã hoàn tiền ký số trong DB (mô phỏng cổng). | Chưa gọi trực tiếp API hoàn tiền ngân hàng của VNPay/MoMo merchant thật. | Nạp chứng thư Merchant thật & kết nối API Refund chính thức của VNPay (`querydr`/`refund`) và MoMo (`v2/gateway/api/refund`). |
