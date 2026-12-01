# Quy tắc Phát triển & Bảo mật Dự án — HK Store

Tài liệu này quy định các nguyên tắc bắt buộc khi phát triển, bảo trì, kiểm thử và triển khai hệ thống thương mại điện tử thời trang Streetwear **HK Store**. Mọi mã nguồn mới hoặc chỉnh sửa phải tuân thủ đúng ngăn xếp công nghệ thực tế của dự án.

---

## 1. Nguồn gốc & Lịch sử Tài liệu

| Ngày | Commit | Nội dung cập nhật |
|---|---|---|
| `2026-11-08` | `1ab43f2` | Khởi tạo bộ quy tắc bảo mật ban đầu từ khung kiểm tra `vibe-check`. |
| `2026-11-24` | `7427e4d` | Gỡ bỏ các quy tắc dư thừa không áp dụng sau khi chuẩn hóa CSDL MySQL. |
| `2026-12-02` | Hiện tại | Biên soạn lại toàn bộ quy tắc theo đúng kiến trúc thực tế của HK Store (HTML/CSS/Vanilla JS, Node.js/Express, MySQL/TiDB Cloud, VNPay/MoMo, Vercel/Render) và loại bỏ mọi nội dung ngoài phạm vi dự án. |

---

## 2. Ngăn xếp Công nghệ Thực tế (HK Store Stack)

- **Frontend:** HTML5, CSS3, Vanilla JavaScript (`*.html`, `assets/css/`, `assets/js/`), triển khai tĩnh trên **Vercel**.
- **Backend:** Node.js + Express (`server/index.js`, `server/db.js`), triển khai Web Service trên **Render**.
- **Cơ sở dữ liệu:** MySQL 8.0+ / MariaDB / **TiDB Cloud Serverless** (`mysql2/promise`, 15 bảng InnoDB, `utf8mb4`).
- **Thanh toán & Email:** Cổng thanh toán **VNPay** (`HMAC-SHA512`) và **MoMo** (`HMAC-SHA256`), gửi OTP & thông báo qua Google Apps Script Mail Relay.
- **Kiểm thử:** Jest + Supertest (`npm test`) và kiểm thử tranh chấp đồng thời trên MySQL thật (`npm run test:concurrency`).

---

## 3. Quy tắc Frontend (HTML5, CSS3 & Vanilla JavaScript)

### 3.1. Chống lộ bí mật & XSS phía trình duyệt
- **KHÔNG** lưu mật khẩu CSDL, khóa ký token (`AUTH_SECRET` / `SESSION_SECRET`), khóa bí mật VNPay/MoMo hay thông tin nhạy cảm trong các tệp HTML hoặc `assets/js/`.
- **KHÔNG** chèn trực tiếp dữ liệu người dùng nhập (tên sản phẩm, địa chỉ, đánh giá, ghi chú đơn hàng, từ khóa tìm kiếm) vào `innerHTML` mà không thoát ký tự HTML (escape) trước; ưu tiên sử dụng `textContent`.
- Mọi kiểm tra dữ liệu trên giao diện chỉ phục vụ trải nghiệm người dùng (UX); Backend phải kiểm tra lại toàn bộ dữ liệu đầu vào.

### 3.2. Nhất quán dữ liệu Frontend ↔ Backend
- `localStorage` chỉ được phép dùng làm **bộ nhớ đệm đọc nhanh (Stale-While-Revalidate)**, lưu giỏ hàng tạm cho khách chưa đăng nhập và lưu Bearer Token phiên.
- Với các thao tác ghi quan trọng (đăng ký/đăng nhập OTP, đặt hàng, hủy đơn, thanh toán, đánh giá, quản trị Admin), Frontend **bắt buộc** chờ xác nhận thành công từ Backend MySQL — không tự tạo đơn hàng hay cập nhật tồn kho giả lập vào `localStorage` khi mất kết nối Backend.
- **KHÔNG** gửi cờ `paymentStatus: "paid"` từ trình duyệt để tự xác nhận đơn đã thanh toán.

### 3.3. Đồng bộ giao diện & Khuyến mãi
- Giá sản phẩm Flash Sale phải hiển thị nhất quán xuyên suốt Trang chủ, Danh sách sản phẩm, Xem nhanh (Quick View), Chi tiết sản phẩm, Giỏ hàng và Thanh toán theo dữ liệu từ `/api/flash-sales/active`.
- Giữ chuẩn quản lý ảnh tải lên qua `assets/js/media-storage.js` (kiểm tra định dạng ảnh, nén kích thước hợp lý trước khi gửi API).

---

## 4. Quy tắc Backend (Node.js & Express)

### 4.1. Bí mật & Biến môi trường
- Tệp `.env` **bắt buộc** nằm trong `.gitignore`; chỉ commit `.env.example` với giá trị giữ chỗ, tuyệt đối không commit khóa thật.
- **KHÔNG** gán cứng khóa bí mật mặc định (`SESSION_SECRET` / `AUTH_SECRET`) trong mã nguồn; nếu thiếu biến môi trường ở chế độ phát triển, sinh khóa ngẫu nhiên 256-bit bằng `crypto.randomBytes(32)`.

### 4.2. Xác thực, OTP & Phân quyền (RBAC / IDOR)
- Băm mật khẩu bằng `crypto.scryptSync` kèm salt ngẫu nhiên 16 byte và đối chiếu bằng `crypto.timingSafeEqual`. Tuyệt đối không dùng MD5, SHA-1 hay SHA-256 trần cho mật khẩu.
- Mã OTP đăng ký tài khoản và đặt lại mật khẩu phải được **sinh, băm HMAC và xác thực hoàn toàn phía Server** (có thời hạn 5 phút, giới hạn số lần nhập sai và không bao giờ trả mã OTP trong JSON phản hồi).
- Mọi route bảo vệ phải gắn middleware `attachOptionalAuth` và `requireAuth` (trả `401` nếu chưa đăng nhập).
- Mọi route quản trị (`/api/users*`, `/api/admin/*`, CRUD sản phẩm/CMS/đơn hàng) phải gắn thêm `requireAdmin` (trả `403` nếu không phải `admin`).
- Mọi route truy cập tài nguyên theo ID (xem/hủy đơn hàng, tạo thanh toán) phải kiểm tra quyền sở hữu `Number(order.user_id) === Number(req.user.id)` (trừ `admin`) để chống IDOR.

### 4.3. Rate Limiting, Xử lý lỗi & Chặn tệp nhạy cảm
- Áp dụng giới hạn tần suất (Rate Limit) cho đăng nhập, yêu cầu OTP đăng ký, đăng ký và đặt lại mật khẩu (trả `429 Too Many Requests`).
- Khi chạy sau proxy (Render), chỉ tin tưởng `X-Forwarded-For` theo cấu hình proxy hợp lệ (`trust proxy`).
- Không lộ stack trace, thông báo lỗi SQL hay đường dẫn nội bộ máy chủ trong JSON phản hồi lỗi cho client; chỉ ghi chi tiết lỗi vào log server.
- Chặn tuyệt đối truy cập HTTP tĩnh tới `/.env`, `/.git`, `/server`, `/tests`, `/security` và các tệp `*.sql` (`403 Forbidden`).

---

## 5. Quy tắc Cơ sở dữ liệu (MySQL & TiDB Cloud)

### 5.1. Truy vấn an toàn & Toàn vẹn Transaction
- **100% truy vấn SQL** qua `mysql2/promise` phải dùng **Prepared Statements** với dấu giữ chỗ `?`. Tuyệt đối không nối chuỗi dữ liệu người dùng vào câu lệnh SQL.
- Mọi nghiệp vụ nhạy cảm về tiền và tồn kho phải chạy trong `db.withTransaction(async (conn) => { ... })` kèm khóa bi quan mức dòng **`SELECT ... FOR UPDATE`**:
  - Trừ tồn kho `product_variants` và trừ suất `flash_sales` khi đặt hàng (`POST /api/orders`).
  - Kiểm tra và tăng lượt dùng `vouchers` (`used_count`).
  - Hủy đơn, hoàn kho & hoàn suất Flash Sale đúng 1 lần duy nhất dựa trên cờ `restocked`.
  - Xác nhận thanh toán IPN và hoàn tiền trên `orders` & `payment_transactions`.

### 5.2. Chống trùng lặp & Quản trị Schema an toàn
- Bảo vệ `POST /api/orders` bằng header `Idempotency-Key` kết hợp `UNIQUE KEY uq_orders_idempotency_key` (xử lý cả trường hợp race condition `ER_DUP_ENTRY` để trả lại đơn cũ mà không trừ kho lần hai).
- **KHÔNG** chạy trực tiếp `database_setup.sql` (chứa lệnh `DROP TABLE IF EXISTS`) trên CSDL Production đang vận hành. Tệp này chỉ dùng cho khởi tạo mới hoặc môi trường dev/test; mọi bảng/cột mới trên Production được bổ sung an toàn bằng `CREATE TABLE IF NOT EXISTS` trong `server/db.js`.
- Khi kết nối **TiDB Cloud Serverless**, bắt buộc bật mã hóa kết nối TLS/SSL (`DB_SSL=true`).

---

## 6. Quy tắc Thanh toán Trực tuyến (VNPay & MoMo)

- Đơn hàng mới tạo luôn mang `payment_status = 'pending'`; chỉ chuyển sang `paid` khi xác thực thành công chữ ký IPN từ cổng thanh toán hoặc khi Quản trị viên xác nhận thủ công (đối với chuyển khoản ngân hàng/COD).
- Ký và kiểm tra chữ ký giao dịch đúng chuẩn từng cổng bằng `crypto.timingSafeEqual`:
  - **VNPay:** `HMAC-SHA512` trên chuỗi tham số đã sắp xếp theo chuẩn VNPay v2.1.0.
  - **MoMo:** `HMAC-SHA256` theo thứ tự trường chuẩn MoMo v2.
- Mọi hàm xử lý IPN (`processVnpayIpn`, `processMomoIpn`) bắt buộc thực hiện đủ 3 lớp kiểm tra:
  1. Xác thực chữ ký hợp lệ (từ chối với `RspCode: "97"` / `resultCode: 97` nếu sai).
  2. Đối chiếu chính xác số tiền thanh toán với `payment_transactions.amount` (từ chối với `RspCode: "04"` / `resultCode: 4` nếu lệch).
  3. Chống xử lý trùng lặp bằng khóa `FOR UPDATE` và ràng buộc `UNIQUE(provider, gateway_trans_id)` (trả `RspCode: "02"` / `alreadyProcessed: true` khi IPN gửi lặp).
- API hoàn tiền (`POST /api/payments/refund`) chỉ cho phép `admin`, khóa bản ghi bằng `FOR UPDATE` và trả `409 Conflict` nếu đơn đã hoàn tiền trước đó.
- Phân tách rõ hai chế độ vận hành: **Live Merchant** (khi nạp đầy đủ biến môi trường `VNPAY_*` / `MOMO_*`) và **Sandbox nội bộ** (chạy qua cùng pipeline xác thực IPN và ghi nhận mã hoàn tiền ký số trong CSDL).

---

## 7. Quy tắc Triển khai, Bảo mật HTTP & Kiểm thử (Vercel & Render)

### 7.1. Security Headers & CORS
- Thiết lập đồng bộ các HTTP Security Headers ở cả Express middleware (Render) và tệp cấu hình tĩnh `vercel.json` / `_headers` (Vercel):
  - `Content-Security-Policy` (khai báo tường minh `default-src`, `base-uri`, `form-action`, `frame-ancestors`, chỉ mở đúng origin cần thiết như Render API, Google Fonts).
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
  - `X-Frame-Options: DENY`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
- Cấu hình CORS theo danh sách tên miền cho phép tường minh (`CORS_ORIGINS`, gồm origin Vercel chính thức và `localhost` khi phát triển); không dùng wildcard `*` kết hợp `credentials: true`, chỉ cho phép các phương thức HTTP mà API sử dụng.

### 7.2. Quản lý Phụ thuộc & Kiểm thử trước khi phát hành
- Kiểm tra rõ nguồn gốc thư viện trên npm trước khi cài đặt và luôn commit đồng bộ `package.json` cùng `package-lock.json`.
- Trước khi gộp nhánh hoặc phát hành, chạy đầy đủ:
  - `npm test` (kiểm thử đơn vị & tích hợp bảo mật, RBAC, đơn hàng, tồn kho, VNPay/MoMo, Voucher, Flash Sale).
  - `npm run test:concurrency` trên MySQL InnoDB thật khi có thay đổi liên quan đến đặt hàng, khóa tồn kho, Flash Sale hoặc `Idempotency-Key`.
- Ghi nhận trung thực mọi giới hạn kiến trúc hiện tại trong `security/AUDIT_SUMMARY.md` và `docs/07-architecture/system-architecture.md` (không phóng đại trạng thái an toàn).
