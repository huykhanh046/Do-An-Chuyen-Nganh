# HK Store — Website Bán Hàng Thời Trang Streetwear

Dự án Đồ án Chuyên ngành xây dựng hệ thống bán hàng thời trang Streetwear trực tuyến theo mô hình Fullstack (Frontend tĩnh + REST API Node.js + CSDL MySQL).

- **Website (Vercel):** https://hethongquanlythoitrang-hkstore.vercel.app/
- **Backend API (Render):** https://hk-store-api.onrender.com/api/health

---

## Công nghệ sử dụng

- **Frontend:** HTML5, CSS3, Vanilla JavaScript, Google Fonts (`Montserrat`). Đồng bộ dữ liệu nền theo cơ chế Stale-While-Revalidate (hiển thị từ bộ nhớ đệm trước, cập nhật từ API ở nền).
- **Backend:** Node.js, Express.js, `mysql2/promise`, xác thực mật khẩu bằng `scrypt`, phiên đăng nhập bằng Bearer Token (HMAC-SHA256) và phân quyền RBAC (`admin` / `customer`).
- **Cơ sở dữ liệu:** MySQL 8.0+ / MariaDB 10.11+ / TiDB Cloud Serverless (11 bảng chuẩn hóa, bộ mã `utf8mb4`).
- **Triển khai:** Vercel (Frontend), Render (Backend API), TiDB Cloud (MySQL Cloud).

---

## Các mô-đun chức năng chính

### Phân hệ Khách hàng
- **Trang chủ & Trưng bày:** Hero Banner dạng carousel nhận ảnh động từ CMS, 5 danh mục bộ sưu tập, sản phẩm mới về, Lookbook gợi ý phối đồ và sản phẩm bán chạy.
- **Danh mục & Bộ lọc sản phẩm:** Tìm kiếm theo từ khóa, lọc theo danh mục, khoảng giá, kích cỡ, màu sắc, sắp xếp và phân trang.
- **Chi tiết sản phẩm & Yêu thích:** Xem gallery ảnh, chọn biến thể màu/size theo tồn kho thực tế, bảng hướng dẫn chọn size, lưu danh sách yêu thích (Wishlist).
- **Tài khoản & Xác thực:** Đăng nhập, đăng ký 2 bước xác thực mã OTP gửi về Gmail, quên mật khẩu và đặt lại mật khẩu qua mã OTP Gmail.
- **Giỏ hàng & Thanh toán:** Quản lý số lượng theo từng biến thể, tự động gộp giỏ hàng khi đăng nhập, hỗ trợ COD / chuyển khoản / QR, trừ tồn kho trong transaction MySQL.
- **Đơn hàng & Đánh giá đã mua:** Theo dõi tiến trình đơn hàng, xuất hóa đơn PDF, hủy đơn hoàn kho. Mục đánh giá sản phẩm chỉ mở trong chi tiết đơn hàng sau khi đơn đạt trạng thái **Đã giao**.
- **Trợ lý tư vấn (Chatbot AI):** Hỗ trợ tìm sản phẩm, tư vấn chọn size và giải đáp chính sách trực tiếp trên web.

### Phân hệ Quản trị (Admin Dashboard)
- **Tổng quan:** Thống kê doanh thu, số đơn hàng, cảnh báo biến thể hết hàng và sắp hết hàng.
- **Sản phẩm & Tồn kho:** Thêm, sửa, xóa sản phẩm và biến thể màu/size; tải ảnh trực tiếp từ máy tính.
- **Quản lý Đơn hàng:** Lọc đơn, duyệt và cập nhật trạng thái giao hàng, mã vận đơn, trạng thái thanh toán, tự động hoàn kho khi hủy đơn.
- **Quản lý Người dùng:** Xem danh sách tài khoản, trạng thái xác thực Gmail, lịch sử mua hàng, xuất CSV và kiểm tra trạng thái kết nối MySQL.
- **Quản lý Banner (CMS):** Thêm, sửa, xóa, bật/tắt Hero Banner, Lookbook và thanh thông báo chiến dịch ngay trên giao diện Admin mà không cần sửa code.

---

## Cấu trúc thư mục

```text
hk-store/
├── index.html                  # Trang chủ
├── products.html               # Danh sách & bộ lọc sản phẩm
├── product.html                # Chi tiết sản phẩm
├── cart.html                   # Giỏ hàng
├── checkout.html               # Thanh toán & đặt hàng
├── order-success.html          # Xác nhận đặt hàng thành công
├── order-detail.html           # Chi tiết đơn hàng & đánh giá sản phẩm đã nhận
├── account.html                # Hồ sơ cá nhân & lịch sử đơn hàng
├── login.html                  # Đăng nhập & quên mật khẩu OTP
├── register.html               # Đăng ký xác thực OTP Gmail
├── admin.html                  # Trang quản trị hệ thống (5 tab)
├── database_setup.sql          # Script khởi tạo 11 bảng MySQL & dữ liệu mẫu
├── server/                     # Kiến trúc phân lớp Express REST API
│   ├── index.js                # Điểm khởi chạy HTTP server & khởi tạo DB
│   ├── app.js                  # Khởi tạo ứng dụng Express (hỗ trợ Supertest)
│   ├── db.js                   # Kết nối MySQL Pool, transaction, auto-init CMS
│   ├── config/                 # env.js (biến môi trường, CORS allowlist, session secret)
│   ├── middleware/             # authMiddleware.js, securityMiddleware.js
│   ├── routes/                 # systemRoutes, authRoutes, productRoutes, cartRoutes, orderRoutes, cmsRoutes
│   ├── controllers/            # Tầng điều phối HTTP request/response
│   ├── services/               # Tầng nghiệp vụ (Auth/OTP server-side, Product, Cart, Order, CMS, Mail)
│   ├── repositories/           # Tầng truy vấn dữ liệu MySQL (Prepared Statements)
│   └── utils/                  # security.js (scrypt/HMAC), rateLimiter.js, mappers.js, errors.js
├── tests/                      # Bộ kiểm thử tự động (Jest + Supertest)
│   ├── unit/                   # security.test.js
│   └── integration/            # auth-rbac.test.js, orders-inventory.test.js
├── security/
│   └── AUDIT_SUMMARY.md        # Báo cáo đánh giá bảo mật (PASS vs PARTIAL / Known Limitations)
└── assets/
    ├── css/                    # base.css, components.css, pages.css, admin.css, chatbot.css, fashion-features.css
    ├── images/                 # Ảnh Hero Banner, Lookbook và ảnh lỗi 404 (error-404.svg)
    └── js/
        ├── seed.js             # Dữ liệu mẫu hiển thị khi khởi tạo
        ├── storage.js          # Bộ nhớ đệm đọc localStorage và định dạng dữ liệu
        ├── mysql-client.js     # Tầng giao tiếp REST API & đồng bộ nền
        ├── cms.js              # Dịch vụ CMS quản lý Banner & Lookbook
        ├── auth.js             # Xác thực đăng nhập, đăng ký OTP server-side, quên mật khẩu
        ├── products.js         # Xử lý danh mục, lọc và tồn kho sản phẩm
        ├── cart.js             # Xử lý giỏ hàng & đồng bộ tài khoản
        ├── orders.js           # Xử lý đặt hàng, hủy đơn, vận đơn
        ├── email-service.js    # Gửi thông báo hóa đơn Gmail và in hóa đơn PDF
        ├── media-storage.js    # Xử lý nén & tải ảnh từ máy tính
        ├── fashion-features.js # Yêu thích, xem nhanh, lịch sử đã xem
        ├── chatbot.js          # Chatbot tư vấn sản phẩm
        ├── ui.js               # Header, Footer, Modal, Toast dùng chung
        └── pages/
            ├── admin/          # 5 mô-đun độc lập: overview-tab, products-tab, orders-tab, users-tab, cms-tab
            └── *.js            # Controller riêng cho từng trang HTML
```

---

## Cơ sở dữ liệu (11 bảng MySQL)

File `database_setup.sql` khởi tạo cơ sở dữ liệu `hk_store` gồm 11 bảng:

`users`, `user_addresses`, `categories`, `products`, `product_variants`, `cart_items`, `orders`, `order_items`, `product_reviews`, `wishlists`, `cms_banners`.

---

## Hướng dẫn chạy dự án trên máy cá nhân

1. **Cài đặt thư viện Backend:**
   ```bash
   npm install
   ```
2. **Khởi tạo cơ sở dữ liệu MySQL:**
   - Bật MySQL (XAMPP / MySQL Server / TiDB Cloud).
   - Chạy toàn bộ file `database_setup.sql` để tạo database `hk_store` và dữ liệu mẫu.
3. **Cấu hình biến môi trường:**
   - Sao chép `.env.example` thành `.env` và điền thông tin `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `AUTH_SECRET`.
4. **Khởi chạy server:**
   ```bash
   npm start
   ```
   - Mở trình duyệt truy cập `http://localhost:3001`.
5. **Chạy kiểm thử tự động (Jest + Supertest):**
   ```bash
   npm test
   ```

---

## Tài khoản kiểm thử

| Vai trò | Email | Mật khẩu |
| :--- | :--- | :--- |
| Quản trị viên (Admin) | `admin@hkstore.vn` | `admin1234` |
| Khách hàng mẫu | `khach1@hkstore.vn` | `khach1234` |
