# Mô hình Quan hệ (Relational Schema) — 15 Bảng HK Store

- **Commit tham chiếu:** `350b8a5`
- **Nguồn đối chiếu duy nhất:** `database_setup.sql` (MySQL 8.0+ / MariaDB 10.11+ / TiDB Cloud Serverless, `ENGINE=InnoDB`, `utf8mb4_unicode_ci`).

---

## 1. Lược đồ Quan hệ Chuẩn hóa (15 Bảng)

Quy ước: **PK** gạch chân/in đậm (`id`), *FK* in nghiêng kèm bảng đích, `UK` là khóa duy nhất.

1. **`users`**(**id**, full_name, email `UK`, password_hash, phone, address, avatar_url, role, status, is_email_verified, email_verified_at, last_login_at, login_count, created_at, updated_at)
2. **`user_addresses`**(**id**, *user_id → users.id*, receiver_name, receiver_phone, street_address, ward, district, city, is_default, created_at, updated_at)
3. **`categories`**(**id**, name, slug `UK`, description, image_url, *parent_id → categories.id*, created_at, updated_at)
4. **`products`**(**id**, *category_id → categories.id*, name, slug `UK`, badge, description, base_price, original_price, material, fit, thumbnail_url, images_json, rating, review_count, is_active, created_at, updated_at)
5. **`product_variants`**(**id**, *product_id → products.id*, sku `UK`, size `UK(product_id,size,color)`, color `UK(product_id,size,color)`, color_code, price, stock_quantity, image_url, created_at, updated_at)
6. **`cart_items`**(**id**, *user_id → users.id* `UK(user_id,variant_id)`, *variant_id → product_variants.id* `UK(user_id,variant_id)`, quantity, added_at, updated_at)
7. **`orders`**(**id**, order_code `UK`, *user_id → users.id*, customer_name, customer_email, customer_phone, customer_address, shipping_address_snapshot, subtotal, shipping_fee, voucher_code, discount_amount, total_amount, idempotency_key `UK`, payment_method, payment_provider, payment_ref, payment_status, order_status, shipping_carrier, shipping_carrier_name, tracking_code, tracking_updated_at, restocked, cancel_reason, note, created_at, updated_at)
8. **`order_items`**(**id**, *order_id → orders.id*, product_id *(tham chiếu mềm)*, *variant_id → product_variants.id*, product_name_snapshot, variant_info_snapshot, sku_snapshot, size_snapshot, color_name_snapshot, image_snapshot, quantity, unit_price, line_total, created_at)
9. **`product_reviews`**(**id**, *product_id → products.id*, *user_id → users.id*, author_name, rating, fit_spec, fit_feel, comment, created_at)
10. **`wishlists`**(**id**, *user_id → users.id* `UK(user_id,product_id)`, *product_id → products.id* `UK(user_id,product_id)`, created_at)
11. **`cms_banners`**(**id**, position, title, subtitle, image_url, link_url, cta_text, is_active, sort_order, created_at, updated_at)
12. **`payment_transactions`**(**id**, *order_id → orders.id*, order_code, provider `UK(provider,gateway_trans_id)`, txn_ref `UK`, gateway_trans_id `UK(provider,gateway_trans_id)`, amount, currency, status, mode, signature, pay_url, ipn_payload_json, refund_ref, refund_reason, refunded_at, created_at, updated_at)
13. **`vouchers`**(**id**, code `UK`, title, discount_type, discount_value, max_discount, min_order_amount, usage_limit, used_count, starts_at, ends_at, is_active, created_at, updated_at)
14. **`flash_sales`**(**id**, *product_id → products.id*, title, sale_price, flash_stock_limit, flash_sold_count, starts_at, ends_at, is_active, created_at, updated_at)
15. **`home_showcases`**(**id**, section `UK(section,product_id)`, *product_id → products.id* `UK(section,product_id)`, sort_order, is_active, created_at, updated_at)

---

## 2. Bảng tổng hợp 16 Khóa ngoại (Foreign Keys) & Chính sách Xóa/Cập nhật

| Tên ràng buộc (`CONSTRAINT`) | Bảng con → Bảng cha | Bội số | ON DELETE | ON UPDATE | Mục đích nghiệp vụ |
|---|---|---|---|---|---|
| `fk_addresses_user` | `user_addresses.user_id → users.id` | 1 : N | `CASCADE` | `CASCADE` | Xóa sổ địa chỉ khi xóa tài khoản |
| `fk_categories_parent` | `categories.parent_id → categories.id` | 0..1 : N | `SET NULL` | `CASCADE` | Danh mục đa tầng tự tham chiếu |
| `fk_products_category` | `products.category_id → categories.id` | 1 : N | `RESTRICT` | `CASCADE` | Chặn xóa danh mục đang có sản phẩm |
| `fk_variants_product` | `product_variants.product_id → products.id` | 1 : N | `CASCADE` | `CASCADE` | Biến thể xóa cùng sản phẩm |
| `fk_cart_user` | `cart_items.user_id → users.id` | 1 : N | `CASCADE` | `CASCADE` | Giỏ hàng xóa khi xóa tài khoản |
| `fk_cart_variant` | `cart_items.variant_id → product_variants.id` | 1 : N | `CASCADE` | `CASCADE` | Xóa dòng giỏ khi biến thể bị xóa |
| `fk_orders_user` | `orders.user_id → users.id` | 0..1 : N | `SET NULL` | `CASCADE` | Giữ lịch sử đơn hàng & doanh thu dù user bị xóa |
| `fk_order_items_order` | `order_items.order_id → orders.id` | 1 : 1..N | `CASCADE` | `CASCADE` | Chi tiết thuộc đơn hàng |
| `fk_order_items_variant` | `order_items.variant_id → product_variants.id` | 0..1 : N | `SET NULL` | `CASCADE` | Giữ snapshot mặt hàng khi biến thể bị xóa |
| `fk_reviews_product` | `product_reviews.product_id → products.id` | 1 : N | `CASCADE` | `CASCADE` | Xóa đánh giá khi sản phẩm bị xóa |
| `fk_reviews_user` | `product_reviews.user_id → users.id` | 0..1 : N | `SET NULL` | `CASCADE` | Giữ nội dung đánh giá khi tài khoản bị xóa |
| `fk_wishlists_user` | `wishlists.user_id → users.id` | 1 : N | `CASCADE` | `CASCADE` | Xóa yêu thích khi xóa user |
| `fk_wishlists_product` | `wishlists.product_id → products.id` | 1 : N | `CASCADE` | `CASCADE` | Xóa yêu thích khi xóa sản phẩm |
| `fk_payment_order` | `payment_transactions.order_id → orders.id` | 1 : N | `CASCADE` | `CASCADE` | Gắn lịch sử giao dịch VNPay/MoMo theo đơn hàng |
| `fk_flash_sale_product` | `flash_sales.product_id → products.id` | 1 : N | `CASCADE` | `CASCADE` | Xóa đợt Flash Sale khi sản phẩm bị xóa |
| `fk_home_showcase_product` | `home_showcases.product_id → products.id` | 1 : N | `CASCADE` | `CASCADE` | Gỡ trưng bày Trang chủ khi sản phẩm bị xóa |

---

## 3. Ghi chú Tham chiếu Mềm & Bảng Độc lập (Không tự thêm FK giả)

- **`orders.voucher_code`:** Cột lưu bản chụp mã Voucher đã áp dụng (`VARCHAR(50) NULL`), **không** đặt Foreign Key cứng tới `vouchers.code` để Admin có thể xóa hoặc đổi mã Voucher trong tương lai mà không làm hỏng lịch sử đơn hàng cũ.
- **`order_items.product_id`:** Tham chiếu mềm (`BIGINT UNSIGNED NULL`, không có FK cứng tới `products.id`) nhằm bảo toàn bản chụp lịch sử đơn hàng khi Admin xóa vĩnh viễn sản phẩm.
- **`cms_banners` & `vouchers`:** Hai bảng cấu hình độc lập, không có khóa ngoại tới bảng khác.

---

## 4. Ràng buộc Duy nhất (UNIQUE) — Phân biệt Khóa Đơn và Khóa Tổ hợp

Trên sơ đồ [erd.mmd](erd.mmd) / [erd.png](erd.png), hệ thống phân biệt tường minh giữa **Khóa UNIQUE đơn (`UK`)** và **Khóa UNIQUE tổ hợp (`UK_comp1` → `UK_comp5`)** nhằm tránh hiểu nhầm rằng từng cột như `size`, `color`, `provider`, `section` phải duy nhất riêng lẻ.

### 4.1. Khóa UNIQUE đơn (Single-column `UK` — 8 khóa)

| Bảng | Tên khóa UNIQUE | Cột áp dụng | Vai trò kỹ thuật |
|---|---|---|---|
| `users` | `uq_users_email` | `(email)` | Không trùng email tài khoản |
| `categories` | `uq_categories_slug` | `(slug)` | Đường dẫn danh mục duy nhất |
| `products` | `uq_products_slug` | `(slug)` | Đường dẫn sản phẩm duy nhất |
| `product_variants` | `uq_variants_sku` | `(sku)` | Mã kho SKU duy nhất toàn hệ thống |
| `orders` | `uq_orders_code` | `(order_code)` | Mã đơn hiển thị duy nhất |
| `orders` | `uq_orders_idempotency_key` | `(idempotency_key)` | **Chống tạo đơn trùng lặp** kể cả race condition đồng thời |
| `payment_transactions` | `uq_payment_txn_ref` | `(txn_ref)` | Mã phiên giao dịch cổng thanh toán duy nhất |
| `vouchers` | `uq_vouchers_code` | `(code)` | Mã giảm giá duy nhất |

### 4.2. Khóa UNIQUE tổ hợp (Composite `UK_comp1..5` — 5 khóa)

| Ký hiệu trên ERD | Bảng | Tên khóa UNIQUE | Tổ hợp cột áp dụng | Vai trò kỹ thuật |
|---|---|---|---|---|
| `UK_comp1` | `product_variants` | `uq_variants_product_size_color` | `(product_id, size, color)` | Không trùng tổ hợp Size × Màu trong cùng 1 sản phẩm |
| `UK_comp2` | `payment_transactions` | `uq_payment_gateway_trans` | `(provider, gateway_trans_id)` | **Chống xử lý trùng IPN** theo mã giao dịch của VNPay/MoMo |
| `UK_comp3` | `home_showcases` | `uq_home_showcase_section_product` | `(section, product_id)` | Mỗi sản phẩm chỉ xuất hiện tối đa 1 lần trong cùng mục Mới về / Bán chạy |
| `UK_comp4` | `cart_items` | `uq_cart_user_variant` | `(user_id, variant_id)` | Mỗi user có tối đa 1 dòng cho 1 biến thể (dùng `ON DUPLICATE KEY UPDATE`) |
| `UK_comp5` | `wishlists` | `uq_wishlists_user_product` | `(user_id, product_id)` | Không lưu trùng sản phẩm yêu thích |
