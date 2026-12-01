# Đặc tả 08 Use Case Trọng tâm — HK Store

- **Commit tham chiếu:** `350b8a5`
- **Nguồn đối chiếu:** `server/index.js`, `assets/js/auth.js`, `assets/js/orders.js`, `assets/js/pages/*.js`, `tests/`.

---

## UC01 — Đăng ký tài khoản & Xác thực OTP Gmail phía Server

| Thuộc tính | Nội dung |
|---|---|
| **Mã Use Case** | `UC01` |
| **Tác nhân chính** | Khách vãng lai (`Guest`) |
| **Tác nhân phụ** | Google Apps Script Mail Relay (`EXT-01`) |
| **Endpoint API** | `POST /api/auth/register/request-otp`, `POST /api/auth/register` |
| **Tiền điều kiện** | Người dùng chưa đăng nhập; email chưa tồn tại trong bảng `users`. |
| **Hậu điều kiện (Thành công)** | Tài khoản mới được lưu vào `users` (`is_email_verified = 1`, mật khẩu băm `scrypt`), tạo địa chỉ mặc định trong `user_addresses` (nếu có), xóa OTP khỏi `registerOtpStore`, trả về Bearer Token đăng nhập. |

**Luồng sự kiện chính (Main Flow):**
1. Khách nhập Họ tên, Email, Mật khẩu (`>= 8` ký tự), SĐT, Địa chỉ tại `register.html` và gửi yêu cầu nhận mã OTP.
2. Frontend gọi `POST /api/auth/register/request-otp` với `{ fullName, email }`.
3. Backend kiểm tra định dạng, áp dụng rate-limit (`5 lần / 15 phút / IP+email`), kiểm tra email chưa trùng trong bảng `users`.
4. Backend sinh mã OTP 6 chữ số ngẫu nhiên bằng `crypto.randomInt(100000, 1000000)`, lưu `HMAC-SHA256("register:" + otp + ":" + email)` vào `registerOtpStore` (TTL 5 phút, `attempts = 0`), và gửi email qua `mailTransport.sendMail()`. Backend **không** trả mã OTP trong JSON phản hồi.
5. Khách kiểm tra Gmail, nhập mã OTP 6 chữ số và bấm xác nhận.
6. Frontend gọi `POST /api/auth/register` kèm thông tin tài khoản và `otp`.
7. Backend kiểm tra rate-limit (`10 lần / 15 phút / IP`), kiểm tra OTP còn hạn, số lần sai `< 5`, và đối chiếu chữ ký HMAC bằng `crypto.timingSafeEqual`.
8. Backend băm mật khẩu bằng `hashPasswordScrypt()`, mở transaction tạo bản ghi `users` + `user_addresses`, xóa OTP đã dùng và trả HTTP `201` kèm `user` & `token`.

**Luồng ngoại lệ (Exception Flows):**
- **E1 (Email đã tồn tại):** Trả `409 Conflict` ở bước 3 hoặc 8.
- **E2 (Vượt giới hạn gửi OTP / đăng ký):** Trả `429 Too Many Requests`.
- **E3 (Lỗi gửi email từ Mail Relay):** Xóa OTP vừa tạo khỏi `registerOtpStore` và trả `502 Bad Gateway`.
- **E4 (Sai OTP / Hết hạn 5 phút / Sai quá 5 lần):** Tăng `attempts` (nếu sai), xóa OTP nếu hết hạn hoặc đạt 5 lần sai, trả `400 Bad Request` kèm số lần thử còn lại.

---

## UC02 — Đặt hàng & Chống tạo đơn trùng lặp (`Idempotency-Key`)

| Thuộc tính | Nội dung |
|---|---|
| **Mã Use Case** | `UC02` |
| **Tác nhân chính** | Khách hàng (`Customer`) |
| **Endpoint API** | `POST /api/orders` |
| **Tiền điều kiện** | Khách đã đăng nhập (`Bearer Token` hợp lệ), giỏ hàng có ít nhất 1 biến thể sản phẩm đang bán (`is_active = 1`). |
| **Hậu điều kiện (Thành công)** | Tạo đúng 1 đơn hàng trong `orders` (`order_status = 'pending'`, `payment_status = 'pending'`), lưu snapshot các mặt hàng vào `order_items`, trừ `product_variants.stock_quantity`, xóa `cart_items` của user, trả HTTP `201` (hoặc `200` nếu trùng `Idempotency-Key`). |

**Luồng sự kiện chính (Main Flow):**
1. Tại `checkout.html`, khách nhập/kiểm tra thông tin người nhận, chọn phương thức thanh toán (`cod` / `banking` / `gateway`) và nhấn **Hoàn tất đặt hàng**.
2. Frontend sinh khóa phiên `Idempotency-Key` (`HK-IDEM-...`) và gửi `POST /api/orders` kèm header `Idempotency-Key`.
3. Backend xác thực người nhận, ép `safePayStatus = 'pending'` (bỏ qua mọi trạng thái thanh toán giả mạo từ client) và mở MySQL Transaction (`BEGIN`).
4. Nếu có `Idempotency-Key`, Backend truy vấn `orders WHERE idempotency_key = ?`. Nếu đã tồn tại và thuộc chính `req.user.id`, trả về đơn cũ (`HTTP 200`, `deduplicated: true`) mà không trừ kho.
5. Backend đọc danh sách biến thể từ `cart_items` (hoặc `bodyItems`), khóa từng biến thể bằng `SELECT ... FROM product_variants ... FOR UPDATE`, kiểm tra `stock_quantity >= quantity`, kiểm tra Flash Sale (xem `UC04`) và thực hiện `UPDATE product_variants SET stock_quantity = stock_quantity - ?`.
6. Backend tính `subtotal`, phí ship (`0₫` nếu `>= 500.000₫`, ngược lại `30.000₫`), kiểm tra Voucher nếu có (xem `UC03`), tính `total_amount`.
7. Backend chèn `orders`, chèn snapshot `order_items`, xóa `cart_items`, và `COMMIT` transaction.

**Luồng ngoại lệ (Exception Flows):**
- **E1 (Thiếu thông tin người nhận hoặc giỏ rỗng):** Trả `400 Bad Request`.
- **E2 (Sản phẩm ngừng bán hoặc tồn kho không đủ):** Ném lỗi `400`, MySQL tự động `ROLLBACK` toàn bộ biến thể đã trừ trước đó.
- **E3 (Hai yêu cầu trùng `Idempotency-Key` đến cùng mili-giây):** Ràng buộc `UNIQUE KEY uq_orders_idempotency_key` phát sinh `ER_DUP_ENTRY`, Backend bắt lỗi, truy vấn lại đơn vừa commit của đúng user và trả `HTTP 200` (`deduplicated: true`).
- **E4 (Mất kết nối Backend):** Frontend báo lỗi rõ ràng, **không** ghi đơn cục bộ vào `localStorage`.

---

## UC03 — Kiểm tra điều kiện & Áp dụng Mã giảm giá (Voucher)

| Thuộc tính | Nội dung |
|---|---|
| **Mã Use Case** | `UC03` |
| **Tác nhân chính** | Khách hàng (`Customer`) |
| **Endpoint API** | `GET /api/vouchers`, `POST /api/vouchers/validate`, `POST /api/orders` |
| **Tiền điều kiện** | Đơn hàng có `subtotal > 0`; khách nhập mã hoặc chọn chip Voucher tại trang `checkout.html`. |
| **Hậu điều kiện (Thành công)** | Hiển thị số tiền giảm dự kiến tại checkout; khi đặt hàng thành công, lưu `voucher_code` & `discount_amount` vào `orders` và tăng `vouchers.used_count + 1` trong transaction. |

**Luồng sự kiện chính (Main Flow):**
1. Khi tải `checkout.html`, Frontend gọi `GET /api/vouchers` để gợi ý các mã đang hoạt động (`HK10`, `STREET50K`, `FREESHIP`, ...).
2. Khách nhập hoặc chọn mã và bấm **Áp dụng** → gọi `POST /api/vouchers/validate` với `{ code, subtotal }`.
3. Backend truy vấn bảng `vouchers` và chạy `evaluateVoucher()`: kiểm tra `is_active = 1`, thời gian `starts_at <= NOW() <= ends_at`, `used_count < usage_limit`, `subtotal >= min_order_amount`.
4. Backend tính mức giảm theo `discount_type` (`percent` có trần `max_discount`, `fixed`, hoặc `freeship`) và trả kết quả hiển thị ngay trên cột tóm tắt đơn hàng.
5. Khi khách gửi `POST /api/orders`, Backend **khóa dòng** `SELECT * FROM vouchers WHERE code = ? FOR UPDATE`, kiểm tra lại toàn bộ điều kiện trên `subtotal` thực tế của server, trừ `discount_amount` vào `total_amount` và tăng `used_count = used_count + 1`.

**Luồng ngoại lệ (Exception Flows):**
- **E1 (Mã không tồn tại / đã tắt / chưa đến hạn / hết hạn):** Trả `400 Bad Request` kèm thông báo lý do cụ thể.
- **E2 (Chưa đủ giá trị đơn tối thiểu `min_order_amount`):** Trả `400` kèm ngưỡng tối thiểu cần đạt.
- **E3 (Vừa hết lượt dùng ngay lúc đặt hàng):** Kiểm tra trong `SELECT ... FOR UPDATE` phát hiện `used_count >= usage_limit` → trả `400` và `ROLLBACK` đơn hàng.

---

## UC04 — Mua sản phẩm Flash Sale theo khung giờ & xử lý đồng thời

| Thuộc tính | Nội dung |
|---|---|
| **Mã Use Case** | `UC04` |
| **Tác nhân chính** | Khách hàng (`Customer`) |
| **Endpoint API** | `GET /api/flash-sales/active`, `POST /api/orders` |
| **Tiền điều kiện** | Tồn tại bản ghi `flash_sales` đang hoạt động (`is_active = 1`, `starts_at <= NOW() <= ends_at`, `flash_sold_count < flash_stock_limit`). |
| **Hậu điều kiện (Thành công)** | Đơn hàng được tính theo `flash_sales.sale_price`, giảm tồn kho biến thể và tăng `flash_sales.flash_sold_count` đúng bằng số lượng đặt, không vượt `flash_stock_limit`. |

**Luồng sự kiện chính (Main Flow):**
1. Hệ thống đồng bộ `flashSales` đang chạy qua `/api/bootstrap` và `/api/flash-sales/active`; toàn bộ giao diện (Trang chủ, Chi tiết sản phẩm, Xem nhanh, Giỏ hàng, Thanh toán) hiển thị giá đỏ đậm `sale_price` kèm giá gốc gạch ngang.
2. Trong `POST /api/orders`, sau khi khóa `product_variants ... FOR UPDATE`, Backend khóa tiếp `SELECT * FROM flash_sales WHERE product_id = ? AND is_active = 1 AND starts_at <= NOW() AND ends_at >= NOW() FOR UPDATE`.
3. Backend tính `remainingFlash = flash_stock_limit - flash_sold_count`.
4. Nếu `remainingFlash > 0` và `reqItem.quantity <= remainingFlash`, áp dụng `unitPrice = MIN(base_price, sale_price)` và cập nhật `flash_sold_count = flash_sold_count + reqItem.quantity`.
5. Transaction hoàn tất và `COMMIT`, giải phóng khóa cho các giao dịch đang chờ.

**Luồng ngoại lệ (Exception Flows):**
- **E1 (Cạnh tranh suất cuối — 2 khách đặt cùng lúc):** Giao dịch A giữ khóa `FOR UPDATE`, trừ tồn kho `1 → 0` và tăng `flash_sold_count` rồi `COMMIT`. Giao dịch B chờ khóa, đọc lại tồn kho mới `= 0` (hoặc `remainingFlash = 0`), trả `400` và `ROLLBACK`.
- **E2 (Đặt số lượng lớn hơn số suất Flash Sale còn lại):** Trả `400` (`"Sản phẩm Flash Sale chỉ còn X suất giá ưu đãi..."`) và `ROLLBACK`.
- **E3 (Hết suất Flash Sale trước khi đặt, nhưng tồn kho thường vẫn còn):** Nếu `remainingFlash === 0`, sản phẩm quay về bán theo giá gốc `base_price`.

---

## UC05 — Thanh toán trực tuyến VNPay / MoMo & Xác thực IPN Webhook

| Thuộc tính | Nội dung |
|---|---|
| **Mã Use Case** | `UC05` |
| **Tác nhân chính** | Khách hàng (`Customer`), Cổng thanh toán VNPay / MoMo (`EXT-02`) |
| **Endpoint API** | `POST /api/payments/create`, `GET/POST /api/payments/vnpay/ipn`, `POST /api/payments/momo/ipn`, `POST /api/payments/sandbox/confirm` |
| **Tiền điều kiện** | Đơn hàng đã được tạo ở `UC02` với `order_status != 'cancelled'` và `payment_status != 'paid'`. |
| **Hậu điều kiện (Thành công)** | `payment_transactions.status = 'paid'`, lưu `gateway_trans_id` & `ipn_payload_json`, và `orders.payment_status = 'paid'` trong cùng transaction. |

**Luồng sự kiện chính (Main Flow):**
1. Sau khi `POST /api/orders` tạo đơn `pending`, Frontend gọi `POST /api/payments/create` với `{ orderId, provider: 'vnpay' | 'momo' }`.
2. Backend kiểm tra quyền sở hữu đơn, sinh `txnRef` duy nhất, ký giao dịch (`HMAC-SHA512` cho VNPay; `HMAC-SHA256` cho MoMo), lưu bản ghi `payment_transactions` (`status = 'initiated'`, `mode = 'live' | 'sandbox'`), cập nhật `orders.payment_ref = txnRef`.
3. **Chế độ Live/Merchant:** Frontend chuyển hướng người dùng sang `payUrl` của VNPay/MoMo; sau khi thanh toán, cổng gọi IPN Webhook về Backend và chuyển hướng người dùng về Return URL.
4. **Chế độ Sandbox nội bộ:** Hiển thị Modal QR với `txnRef`, chữ ký và bộ đếm làm mới 60 giây. Khi khách bấm **Xác nhận thanh toán**, Frontend gọi `POST /api/payments/sandbox/confirm`; Backend ký payload chuẩn VNPay/MoMo trên server và chuyển vào đúng hàm `processVnpayIpn()` / `processMomoIpn()`.
5. Hàm xử lý IPN: kiểm tra chữ ký (`crypto.timingSafeEqual`), mở transaction khóa `payment_transactions ... FOR UPDATE` và `orders ... FOR UPDATE`, đối chiếu chính xác số tiền, kiểm tra chống xử lý lặp, sau đó cập nhật `paid` và `COMMIT`.

**Luồng ngoại lệ (Exception Flows):**
- **E1 (Chữ ký IPN sai / giả mạo):** VNPay trả `{ RspCode: "97", Message: "Invalid Checksum" }`; MoMo trả `HTTP 400 { resultCode: 97 }`.
- **E2 (Số tiền IPN không khớp số tiền giao dịch):** VNPay trả `{ RspCode: "04", Message: "Invalid amount" }`; MoMo trả `HTTP 400 { resultCode: 4 }`.
- **E3 (IPN gửi trùng lặp nhiều lần):** Phát hiện `tx.status === 'paid'` hoặc `order.payment_status === 'paid'` → VNPay trả `{ RspCode: "02", Message: "Order already confirmed" }`; MoMo trả `HTTP 200 { resultCode: 0, alreadyProcessed: true }`.
- **E4 (Đơn đã thanh toán nhưng cố tạo giao dịch mới):** `POST /api/payments/create` trả `409 Conflict`.

---

## UC06 — Hủy đơn hàng & Hoàn kho một lần duy nhất

| Thuộc tính | Nội dung |
|---|---|
| **Mã Use Case** | `UC06` |
| **Tác nhân chính** | Khách hàng (`Customer`) hoặc Quản trị viên (`Admin`) |
| **Endpoint API** | `POST /api/orders/:id/cancel` |
| **Tiền điều kiện** | Người dùng đã đăng nhập; đơn hàng tồn tại; Khách hàng chỉ hủy đơn của mình ở `pending`, Admin hủy đơn ở `pending` hoặc `confirmed`. |
| **Hậu điều kiện (Thành công)** | `orders.order_status = 'cancelled'`, `restocked = 1`, hoàn `product_variants.stock_quantity`, hoàn `flash_sales.flash_sold_count` (nếu đang trong đợt Flash Sale); nếu đơn từng `paid`, `payment_status` chuyển thành `refund_pending`. |

**Luồng sự kiện chính (Main Flow):**
1. Khách hàng (tại `order-detail.html`) hoặc Admin (tại `admin.html`) nhấn hủy đơn kèm lý do hủy.
2. Backend mở MySQL Transaction và khóa đơn hàng `SELECT * FROM orders WHERE ... FOR UPDATE`.
3. Backend kiểm tra quyền sở hữu (chống IDOR) và trạng thái cho phép hủy.
4. Nếu `!order.restocked`, Backend đọc `order_items`, cộng lại `stock_quantity` cho từng `variant_id` và trừ lại `flash_sold_count` (không âm) nếu sản phẩm đang có Flash Sale hoạt động.
5. Nếu `payment_status === 'paid'`, đặt `nextPayStatus = 'refund_pending'`; ngược lại giữ nguyên.
6. Cập nhật `orders` (`order_status = 'cancelled'`, `payment_status`, `restocked = 1`, `cancel_reason`), `COMMIT` và trả đơn hàng đã cập nhật.

**Luồng ngoại lệ (Exception Flows):**
- **E1 (Khách hủy đơn của người khác — IDOR):** Trả `403 Forbidden`.
- **E2 (Trạng thái không hợp lệ hoặc đơn đã hủy trước đó):** Trả `400 Bad Request` — đảm bảo không bao giờ hoàn kho 2 lần.

---

## UC07 — Hoàn tiền giao dịch qua Cổng thanh toán (Admin)

| Thuộc tính | Nội dung |
|---|---|
| **Mã Use Case** | `UC07` |
| **Tác nhân chính** | Quản trị viên (`Admin`) |
| **Tác nhân phụ** | Cổng thanh toán VNPay / MoMo (`EXT-02` — chế độ ghi nhận/mô phỏng hoàn tiền) |
| **Endpoint API** | `POST /api/payments/refund` |
| **Tiền điều kiện** | Người thực hiện có `role = 'admin'`; đơn hàng có `payment_status` là `paid` hoặc `refund_pending`. |
| **Hậu điều kiện (Thành công)** | `orders.payment_status = 'refunded'`, bản ghi `payment_transactions` gần nhất chuyển `status = 'refunded'` kèm `refund_ref`, `refund_reason`, `refunded_at`. |

**Luồng sự kiện chính (Main Flow):**
1. Admin mở chi tiết đơn hàng đang ở trạng thái `refund_pending` trong `admin.html` và nhấn **Hoàn tiền qua cổng thanh toán**.
2. Backend kiểm tra quyền `requireAdmin`, mở transaction và khóa `SELECT * FROM orders ... FOR UPDATE`.
3. Backend xác nhận đơn chưa từng hoàn tiền (`!= 'refunded'`) và đã từng thanh toán (`paid` hoặc `refund_pending`).
4. Backend khóa giao dịch gần nhất trong `payment_transactions ... FOR UPDATE`, sinh mã `refundRef` duy nhất (`REF-<PROVIDER>-<ORDER_ID>-<TS>`) và chữ ký HMAC-SHA512 cho yêu cầu hoàn tiền.
5. Backend cập nhật `payment_transactions` (`status = 'refunded'`, `refund_ref`, `refund_reason`, `refunded_at = NOW()`) và `orders` (`payment_status = 'refunded'`), rồi `COMMIT`.

**Luồng ngoại lệ (Exception Flows):**
- **E1 (Khách hàng thường gọi API hoàn tiền):** Trả `403 Forbidden`.
- **E2 (Đơn đã được hoàn tiền trước đó — chống hoàn trùng):** Trả `409 Conflict`.
- **E3 (Đơn chưa thanh toán `pending`):** Trả `400 Bad Request`.

---

## UC08 — Quản lý Flash Sale, Mã Voucher & Trưng bày Trang chủ (Admin)

| Thuộc tính | Nội dung |
|---|---|
| **Mã Use Case** | `UC08` |
| **Tác nhân chính** | Quản trị viên (`Admin`) |
| **Endpoint API** | `GET/POST/PUT/DELETE /api/admin/flash-sales*`, `/api/admin/vouchers*`, `/api/admin/home-showcases*` |
| **Tiền điều kiện** | Người dùng đăng nhập với tài khoản `role = 'admin'` tại `admin.html` → tab **Flash Sale & Trưng bày**. |
| **Hậu điều kiện (Thành công)** | Cấu hình Flash Sale, Voucher và danh sách Sản phẩm mới về / Bán chạy nhất được lưu vào MySQL và đồng bộ ngay ra Trang chủ, Chi tiết sản phẩm, Xem nhanh, Giỏ hàng & Thanh toán. |

**Luồng sự kiện chính (Main Flow):**
1. Admin mở tab **Flash Sale & Trưng bày**; Frontend đồng thời gọi 3 API `adminFetchFlashSales`, `adminFetchHomeShowcases`, `adminFetchVouchers`.
2. **Quản lý Flash Sale:** Admin chọn sản phẩm, nhập tên đợt sự kiện, giá sale (`0 < salePrice < base_price`), giới hạn suất (`> 0`), khung giờ `startsAt < endsAt`, bật/tắt hoặc sửa/xóa.
3. **Quản lý Trưng bày Trang chủ:** Admin chọn sản phẩm đưa vào mục `new_arrivals` (Sản phẩm mới về) hoặc `best_sellers` (Sản phẩm bán chạy nhất), đặt `sortOrder`, bật/ẩn hoặc gỡ bỏ.
4. **Quản lý Voucher:** Admin tạo mã tự đặt (`>= 3` ký tự chữ hoa/số), chọn loại (`percent`/`fixed`/`freeship`), nhập mức giảm, trần giảm tối đa, đơn tối thiểu, giới hạn lượt dùng, thời hạn và bật/tắt.
5. Sau khi Backend xác nhận lưu MySQL thành công, Frontend đồng bộ lại cache đọc công khai (`fetchActiveFlashSales` / `fetchHomeShowcases`).

**Luồng ngoại lệ (Exception Flows):**
- **E1 (Không phải Admin):** Trả `403 Forbidden`.
- **E2 (Giá Flash Sale `>= base_price` hoặc `endsAt <= startsAt`):** Trả `400 Bad Request`.
- **E3 (Mã Voucher trùng hoặc sản phẩm đã có trong cùng mục trưng bày):** Trả `409 Conflict`.
