# Từ điển Dữ liệu (Data Dictionary) — 15 Bảng HK Store

- **Commit tham chiếu:** `350b8a5`
- **Nguồn đối chiếu:** `database_setup.sql` & `server/db.js` (auto-migration `MEDIUMTEXT` tương thích TiDB Cloud).

---

## 1. Bảng `users` — Tài khoản Quản trị viên & Khách hàng

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `BIGINT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính tài khoản |
| `full_name` | `VARCHAR(150)` | NO | — | — | Họ và tên hiển thị |
| `email` | `VARCHAR(150)` | NO | — | UNIQUE (`uq_users_email`) | Email đăng nhập duy nhất |
| `password_hash` | `VARCHAR(255)` | NO | — | — | Mật khẩu băm Scrypt (`scrypt$salt$hash`) |
| `phone` | `VARCHAR(20)` | YES | `NULL` | — | Số điện thoại liên hệ |
| `address` | `VARCHAR(500)` | YES | `''` | — | Địa chỉ giao hàng mặc định |
| `avatar_url` | `VARCHAR(500)` | YES | `NULL` | — | URL ảnh đại diện |
| `role` | `ENUM('customer','admin')` | NO | `'customer'` | INDEX | Vai trò phân quyền RBAC |
| `status` | `ENUM('active','banned')` | NO | `'active'` | INDEX | Trạng thái hoạt động tài khoản |
| `is_email_verified` | `BOOLEAN` (`TINYINT(1)`) | NO | `FALSE` | — | Cờ đã xác thực OTP Gmail |
| `email_verified_at` | `TIMESTAMP` | YES | `NULL` | — | Thời điểm xác thực Gmail |
| `last_login_at` | `TIMESTAMP` | YES | `NULL` | — | Thời điểm đăng nhập gần nhất |
| `login_count` | `INT UNSIGNED` | NO | `0` | — | Tổng số lượt đăng nhập |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | — | Thời điểm tạo tài khoản |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP ON UPDATE` | — | Thời điểm cập nhật gần nhất |

---

## 2. Bảng `user_addresses` — Sổ địa chỉ giao hàng

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `BIGINT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính địa chỉ |
| `user_id` | `BIGINT UNSIGNED` | NO | — | FK → `users.id` (CASCADE) | Chủ sở hữu địa chỉ |
| `receiver_name` | `VARCHAR(150)` | NO | — | — | Tên người nhận hàng |
| `receiver_phone` | `VARCHAR(20)` | NO | — | — | Số điện thoại người nhận |
| `street_address` | `VARCHAR(255)` | NO | — | — | Số nhà, đường, tòa nhà |
| `ward` | `VARCHAR(100)` | NO | `''` | — | Phường / Xã |
| `district` | `VARCHAR(100)` | NO | `''` | — | Quận / Huyện |
| `city` | `VARCHAR(100)` | NO | `''` | — | Tỉnh / Thành phố |
| `is_default` | `BOOLEAN` | NO | `FALSE` | — | Địa chỉ giao mặc định |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | — | Thời điểm tạo |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP ON UPDATE` | — | Thời điểm cập nhật |

---

## 3. Bảng `categories` — Danh mục sản phẩm & 5 Bộ sưu tập

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `INT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính danh mục |
| `name` | `VARCHAR(100)` | NO | — | — | Tên danh mục |
| `slug` | `VARCHAR(120)` | NO | — | UNIQUE (`uq_categories_slug`) | Mã slug SEO (`ao-thun`, `hoodie-sweater`, `quan`, `ao-khoac`, `phu-kien`) |
| `description` | `TEXT` | YES | `NULL` | — | Mô tả danh mục |
| `image_url` | `MEDIUMTEXT` | YES | `NULL` | — | URL hoặc ảnh WebP nén đại diện Bộ sưu tập |
| `parent_id` | `INT UNSIGNED` | YES | `NULL` | FK → `categories.id` (SET NULL) | Danh mục cha (nếu phân cấp) |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | — | Thời điểm tạo |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP ON UPDATE` | — | Thời điểm cập nhật |

---

## 4. Bảng `products` — Sản phẩm thời trang

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `BIGINT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính sản phẩm |
| `category_id` | `INT UNSIGNED` | NO | — | FK → `categories.id` (RESTRICT) | Danh mục chứa sản phẩm |
| `name` | `VARCHAR(255)` | NO | — | — | Tên sản phẩm |
| `slug` | `VARCHAR(255)` | NO | — | UNIQUE (`uq_products_slug`) | Slug duy nhất |
| `badge` | `VARCHAR(50)` | YES | `NULL` | — | Nhãn (`Mới`, `Bán chạy`, `Giảm giá`) |
| `description` | `LONGTEXT` | YES | `NULL` | — | Mô tả chi tiết |
| `base_price` | `DECIMAL(12,0)` | NO | `0` | INDEX | Giá bán niêm yết (VNĐ) |
| `original_price` | `DECIMAL(12,0)` | YES | `NULL` | — | Giá gốc trước khi giảm (VNĐ) |
| `material` | `VARCHAR(255)` | YES | `'100% Cotton định lượng cao'` | — | Chất liệu vải |
| `fit` | `VARCHAR(100)` | YES | `'Boxy Oversize'` | — | Form dáng |
| `thumbnail_url` | `MEDIUMTEXT` | YES | `NULL` | — | Ảnh đại diện chính |
| `images_json` | `MEDIUMTEXT` | YES | `NULL` | — | Mảng JSON các URL/DataURL ảnh |
| `rating` | `DECIMAL(3,1)` | NO | `5.0` | — | Điểm đánh giá trung bình |
| `review_count` | `INT UNSIGNED` | NO | `0` | — | Tổng số đánh giá đã xác thực |
| `is_active` | `BOOLEAN` | NO | `TRUE` | INDEX | `1`: đang bán, `0`: ngừng bán |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | INDEX | Thời điểm tạo |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP ON UPDATE` | — | Thời điểm cập nhật |

---

## 5. Bảng `product_variants` — Biến thể Size, Màu sắc & Tồn kho SKU

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `BIGINT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính biến thể |
| `product_id` | `BIGINT UNSIGNED` | NO | — | FK → `products.id` (CASCADE), UK(1) | Sản phẩm cha |
| `sku` | `VARCHAR(100)` | NO | — | UNIQUE (`uq_variants_sku`) | Mã quản lý kho duy nhất |
| `size` | `VARCHAR(20)` | NO | — | UK(2) `(product_id,size,color)` | Kích cỡ (`S`, `M`, `L`, `XL`, `One size`) |
| `color` | `VARCHAR(50)` | NO | — | UK(3) `(product_id,size,color)` | Tên màu sắc |
| `color_code` | `VARCHAR(20)` | NO | `'#111111'` | — | Mã màu HEX |
| `price` | `DECIMAL(12,0)` | NO | — | — | Giá bán biến thể (VNĐ) |
| `stock_quantity` | `INT` | NO | `0` | INDEX | Số lượng tồn kho thực tế (khóa `FOR UPDATE` khi đặt hàng) |
| `image_url` | `MEDIUMTEXT` | YES | `NULL` | — | Ảnh tương ứng biến thể |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | — | Thời điểm tạo |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP ON UPDATE` | — | Thời điểm cập nhật |

---

## 6. Bảng `cart_items` — Giỏ hàng đồng bộ theo tài khoản

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `BIGINT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính dòng giỏ |
| `user_id` | `BIGINT UNSIGNED` | NO | — | FK → `users.id` (CASCADE), UK(1) | Tài khoản sở hữu giỏ |
| `variant_id` | `BIGINT UNSIGNED` | NO | — | FK → `product_variants.id` (CASCADE), UK(2) | Biến thể sản phẩm |
| `quantity` | `INT` | NO | `1` | — | Số lượng chọn mua |
| `added_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | — | Thời điểm thêm |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP ON UPDATE` | — | Thời điểm cập nhật |

---

## 7. Bảng `orders` — Đơn đặt hàng

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `BIGINT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính nội bộ |
| `order_code` | `VARCHAR(50)` | NO | — | UNIQUE (`uq_orders_code`) | Mã đơn hiển thị (`ORD-YYYYMMDD-XXXXXX`) |
| `user_id` | `BIGINT UNSIGNED` | YES | `NULL` | FK → `users.id` (SET NULL) | Khách đặt hàng |
| `customer_name` | `VARCHAR(150)` | YES | `NULL` | — | Họ tên người nhận |
| `customer_email` | `VARCHAR(150)` | YES | `NULL` | — | Email nhận hóa đơn |
| `customer_phone` | `VARCHAR(20)` | YES | `NULL` | — | SĐT giao hàng |
| `customer_address` | `VARCHAR(500)` | YES | `NULL` | — | Địa chỉ giao hàng |
| `shipping_address_snapshot` | `TEXT` | NO | — | — | Chuỗi snapshot người nhận & địa chỉ |
| `subtotal` | `DECIMAL(12,0)` | NO | `0` | — | Tổng tiền hàng (sau giá Flash Sale nếu có) |
| `shipping_fee` | `DECIMAL(12,0)` | NO | `0` | — | Phí giao hàng (`0` hoặc `30000`) |
| `voucher_code` | `VARCHAR(50)` | YES | `NULL` | — | Snapshot mã Voucher đã áp dụng |
| `discount_amount` | `DECIMAL(12,0)` | NO | `0` | — | Tiền giảm giá từ Voucher (VNĐ) |
| `total_amount` | `DECIMAL(12,0)` | NO | `0` | — | Tổng tiền cuối cùng phải thanh toán |
| `idempotency_key` | `VARCHAR(128)` | YES | `NULL` | UNIQUE (`uq_orders_idempotency_key`) | Khóa chống tạo đơn trùng lặp |
| `payment_method` | `ENUM('cod','banking','bank_transfer','gateway','vnpay','momo')` | NO | `'cod'` | — | Phương thức thanh toán |
| `payment_provider` | `VARCHAR(30)` | YES | `NULL` | — | Cổng QR (`vnpay` / `momo`) |
| `payment_ref` | `VARCHAR(100)` | YES | `NULL` | — | Mã tham chiếu giao dịch (`txn_ref`) |
| `payment_status` | `ENUM('pending','unpaid','paid','refund_pending','refunded')` | NO | `'pending'` | INDEX | Trạng thái thanh toán |
| `order_status` | `ENUM('pending','confirmed','shipping','delivered','completed','cancelled')` | NO | `'pending'` | INDEX | Trạng thái xử lý đơn hàng |
| `shipping_carrier` | `VARCHAR(50)` | YES | `''` | — | Mã đơn vị vận chuyển (`spx`, `ghn`, `ghtk`...) |
| `shipping_carrier_name` | `VARCHAR(100)` | YES | `''` | — | Tên hiển thị đơn vị vận chuyển |
| `tracking_code` | `VARCHAR(50)` | YES | `NULL` | INDEX | Mã vận đơn giao hàng |
| `tracking_updated_at` | `TIMESTAMP` | YES | `NULL` | — | Thời điểm cập nhật mã vận đơn |
| `restocked` | `BOOLEAN` | NO | `FALSE` | — | Cờ đã hoàn kho đúng 1 lần khi hủy đơn |
| `cancel_reason` | `VARCHAR(500)` | YES | `NULL` | — | Lý do hủy đơn |
| `note` | `TEXT` | YES | `NULL` | — | Ghi chú giao hàng |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | INDEX | Thời điểm tạo đơn |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP ON UPDATE` | — | Thời điểm cập nhật |

---

## 8. Bảng `order_items` — Chi tiết mặt hàng trong đơn (Snapshot)

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `BIGINT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính chi tiết |
| `order_id` | `BIGINT UNSIGNED` | NO | — | FK → `orders.id` (CASCADE) | Đơn hàng cha |
| `product_id` | `BIGINT UNSIGNED` | YES | `NULL` | — | Tham chiếu mềm tới `products.id` |
| `variant_id` | `BIGINT UNSIGNED` | YES | `NULL` | FK → `product_variants.id` (SET NULL) | Biến thể đã mua |
| `product_name_snapshot` | `VARCHAR(255)` | NO | — | — | Tên sản phẩm tại thời điểm mua |
| `variant_info_snapshot` | `VARCHAR(255)` | NO | — | — | Chuỗi mô tả SKU, Size, Màu lúc mua |
| `sku_snapshot` | `VARCHAR(100)` | YES | `NULL` | — | Mã SKU tại thời điểm mua |
| `size_snapshot` | `VARCHAR(30)` | YES | `NULL` | — | Size tại thời điểm mua |
| `color_name_snapshot` | `VARCHAR(60)` | YES | `NULL` | — | Màu tại thời điểm mua |
| `image_snapshot` | `MEDIUMTEXT` *(SQL gốc VARCHAR(500), auto-upgrade MEDIUMTEXT)* | YES | `NULL` | — | Ảnh sản phẩm tại thời điểm mua |
| `quantity` | `INT` | NO | `1` | — | Số lượng đặt |
| `unit_price` | `DECIMAL(12,0)` | NO | `0` | — | Đơn giá thực mua (đã áp dụng Flash Sale nếu có) |
| `line_total` | `DECIMAL(12,0)` | NO | `0` | — | Thành tiền = `unit_price * quantity` |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | — | Thời điểm tạo |

---

## 9. Bảng `product_reviews` — Đánh giá sản phẩm xác thực đã mua

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `BIGINT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính đánh giá |
| `product_id` | `BIGINT UNSIGNED` | NO | — | FK → `products.id` (CASCADE) | Sản phẩm được đánh giá |
| `user_id` | `BIGINT UNSIGNED` | YES | `NULL` | FK → `users.id` (SET NULL) | Khách hàng đánh giá |
| `author_name` | `VARCHAR(150)` | NO | — | — | Tên hiển thị người đánh giá |
| `rating` | `TINYINT UNSIGNED` | NO | `5` | — | Số sao (`1`–`5`) |
| `fit_spec` | `VARCHAR(120)` | YES | `''` | — | Thông số chiều cao/cân nặng/size |
| `fit_feel` | `VARCHAR(100)` | YES | `'Chuẩn form Oversize'` | — | Cảm nhận form dáng |
| `comment` | `TEXT` | NO | — | — | Nội dung nhận xét (`>= 6` ký tự) |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | — | Thời điểm gửi đánh giá |

---

## 10. Bảng `wishlists` — Danh sách sản phẩm yêu thích

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `BIGINT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính |
| `user_id` | `BIGINT UNSIGNED` | NO | — | FK → `users.id` (CASCADE), UK(1) | Tài khoản |
| `product_id` | `BIGINT UNSIGNED` | NO | — | FK → `products.id` (CASCADE), UK(2) | Sản phẩm yêu thích |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | — | Thời điểm lưu |

---

## 11. Bảng `cms_banners` — Quản trị Banner & Lookbook (CMS)

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `BIGINT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính banner |
| `position` | `ENUM('hero_banner','lookbook','promo_bar')` | NO | `'hero_banner'` | INDEX | Vị trí hiển thị |
| `title` | `VARCHAR(200)` | NO | — | — | Tiêu đề chiến dịch |
| `subtitle` | `VARCHAR(500)` | YES | `''` | — | Mô tả ngắn |
| `image_url` | `MEDIUMTEXT` | NO | — | — | URL hoặc ảnh nén WebP |
| `link_url` | `VARCHAR(255)` | NO | `'products.html'` | — | Đường dẫn đích khi bấm |
| `cta_text` | `VARCHAR(80)` | YES | `''` | — | Nhãn nút CTA |
| `is_active` | `TINYINT(1)` | NO | `1` | INDEX | `1`: bật, `0`: ẩn |
| `sort_order` | `INT` | NO | `0` | INDEX | Thứ tự ưu tiên |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | — | Thời điểm tạo |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP ON UPDATE` | — | Thời điểm cập nhật |

---

## 12. Bảng `payment_transactions` — Giao dịch Cổng thanh toán VNPay / MoMo

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `BIGINT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính giao dịch |
| `order_id` | `BIGINT UNSIGNED` | NO | — | FK → `orders.id` (CASCADE), INDEX | Đơn hàng thanh toán |
| `order_code` | `VARCHAR(50)` | NO | — | — | Mã đơn hàng tương ứng |
| `provider` | `ENUM('vnpay','momo')` | NO | — | UK(1) `(provider,gateway_trans_id)` | Nhà cung cấp cổng |
| `txn_ref` | `VARCHAR(100)` | NO | — | UNIQUE (`uq_payment_txn_ref`) | Mã phiên giao dịch duy nhất |
| `gateway_trans_id` | `VARCHAR(120)` | YES | `NULL` | UK(2) `(provider,gateway_trans_id)` | Mã giao dịch trả về từ VNPay (`vnp_TransactionNo`) / MoMo (`transId`) |
| `amount` | `DECIMAL(12,2)` | NO | — | — | Số tiền cần đối chiếu khi nhận IPN |
| `currency` | `VARCHAR(10)` | NO | `'VND'` | — | Đơn vị tiền tệ |
| `status` | `ENUM('initiated','paid','failed','refund_pending','refunded')` | NO | `'initiated'` | — | Trạng thái giao dịch |
| `mode` | `ENUM('sandbox','live')` | NO | `'sandbox'` | — | Chế độ Sandbox nội bộ hay Live Merchant |
| `signature` | `VARCHAR(255)` | YES | `NULL` | — | Chữ ký HMAC-SHA512 / HMAC-SHA256 khi tạo |
| `pay_url` | `TEXT` | YES | `NULL` | — | Đường dẫn thanh toán |
| `ipn_payload_json` | `TEXT` | YES | `NULL` | — | Toàn bộ payload IPN nhận được (phục vụ đối soát) |
| `refund_ref` | `VARCHAR(100)` | YES | `NULL` | — | Mã tham chiếu giao dịch hoàn tiền |
| `refund_reason` | `VARCHAR(255)` | YES | `NULL` | — | Lý do hoàn tiền |
| `refunded_at` | `TIMESTAMP` | YES | `NULL` | — | Thời điểm hoàn tiền |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | — | Thời điểm tạo |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP ON UPDATE` | — | Thời điểm cập nhật |

---

## 13. Bảng `vouchers` — Mã giảm giá có điều kiện

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `BIGINT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính voucher |
| `code` | `VARCHAR(50)` | NO | — | UNIQUE (`uq_vouchers_code`) | Mã giảm giá in hoa (`HK10`, `STREET50K`, `FREESHIP`...) |
| `title` | `VARCHAR(150)` | NO | — | — | Mô tả ưu đãi |
| `discount_type` | `ENUM('percent','fixed','freeship')` | NO | `'percent'` | — | Loại giảm giá |
| `discount_value` | `DECIMAL(12,2)` | NO | `0.00` | — | Giá trị giảm (`%` hoặc VNĐ) |
| `max_discount` | `DECIMAL(12,2)` | YES | `NULL` | — | Trần giảm tối đa (VNĐ) |
| `min_order_amount` | `DECIMAL(12,2)` | NO | `0.00` | — | Giá trị đơn hàng tối thiểu |
| `usage_limit` | `INT UNSIGNED` | NO | `100` | — | Tổng số lượt được dùng |
| `used_count` | `INT UNSIGNED` | NO | `0` | — | Số lượt đã sử dụng (khóa `FOR UPDATE`) |
| `starts_at` | `TIMESTAMP` | YES | `NULL` | — | Thời điểm bắt đầu |
| `ends_at` | `TIMESTAMP` | YES | `NULL` | — | Thời điểm hết hạn |
| `is_active` | `TINYINT(1)` | NO | `1` | — | `1`: đang bật, `0`: tắt |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | — | Thời điểm tạo |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP ON UPDATE` | — | Thời điểm cập nhật |

---

## 14. Bảng `flash_sales` — Sự kiện Flash Sale theo khung giờ & giới hạn suất

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `BIGINT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính đợt Flash Sale |
| `product_id` | `BIGINT UNSIGNED` | NO | — | FK → `products.id` (CASCADE), INDEX | Sản phẩm áp dụng |
| `title` | `VARCHAR(150)` | NO | `'FLASH SALE KHUNG GIỜ VÀNG'` | — | Tên đợt sự kiện |
| `sale_price` | `DECIMAL(12,2)` | NO | — | — | Giá Flash Sale (`< base_price`) |
| `flash_stock_limit` | `INT UNSIGNED` | NO | `10` | — | Giới hạn tổng số suất bán |
| `flash_sold_count` | `INT UNSIGNED` | NO | `0` | — | Số suất đã bán (khóa `FOR UPDATE`) |
| `starts_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | INDEX | Thời điểm mở bán |
| `ends_at` | `TIMESTAMP` | NO | — | INDEX | Thời điểm kết thúc |
| `is_active` | `TINYINT(1)` | NO | `1` | INDEX | `1`: đang chạy, `0`: tắt |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | — | Thời điểm tạo |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP ON UPDATE` | — | Thời điểm cập nhật |

---

## 15. Bảng `home_showcases` — Trưng bày "Sản phẩm mới về" & "Sản phẩm bán chạy nhất"

| Cột | Kiểu dữ liệu | NULL | Mặc định | Ràng buộc | Mô tả |
|---|---|---|---|---|---|
| `id` | `BIGINT UNSIGNED` | NO | AUTO_INCREMENT | PK | Khóa chính |
| `section` | `ENUM('new_arrivals','best_sellers')` | NO | — | UK(1) `(section,product_id)`, INDEX | Mục trưng bày Trang chủ |
| `product_id` | `BIGINT UNSIGNED` | NO | — | FK → `products.id` (CASCADE), UK(2) | Sản phẩm được chọn |
| `sort_order` | `INT` | NO | `0` | INDEX | Thứ tự hiển thị (số nhỏ đứng trước) |
| `is_active` | `TINYINT(1)` | NO | `1` | INDEX | `1`: hiển thị, `0`: tạm ẩn |
| `created_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP` | — | Thời điểm tạo |
| `updated_at` | `TIMESTAMP` | NO | `CURRENT_TIMESTAMP ON UPDATE` | — | Thời điểm cập nhật |
