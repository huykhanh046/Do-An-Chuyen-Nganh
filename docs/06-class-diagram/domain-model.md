# 06. Biểu đồ Lớp / Mô hình Miền (Domain Model) — HK Store

- **Commit tham chiếu:** `350b8a5`
- **Sơ đồ nguồn:** [domain-model.mmd](domain-model.mmd) · **Ảnh xuất:** [domain-model.svg](domain-model.svg) · [domain-model.png](domain-model.png)

---

## 1. Phạm vi & Cách đọc Mô hình Miền

Hệ thống **HK Store** được lập trình theo phong cách **JavaScript hướng hàm/mô-đun (Node.js Express + Vanilla JS)** chứ không dùng lớp ORM (như Sequelize/TypeORM). Do đó, biểu đồ lớp [domain-model.mmd](domain-model.mmd) biểu diễn **Mô hình Miền nghiệp vụ (Domain Model)** chuẩn hóa từ:
- Cấu trúc 15 bảng dữ liệu trong `database_setup.sql`,
- Các hàm ánh xạ DTO (`mapProductRow`, `mapOrderRow`, `mapVoucherRow`, `mapFlashSaleRow`, `mapHomeShowcaseRow`, `mapBannerRow`, `mapReviewRow`) trong `server/index.js`,
- Các mô-đun nghiệp vụ phía giao diện trong `assets/js/`.

---

## 2. Bảng ánh xạ Lớp Miền ↔ Bảng SQL ↔ Mô-đun Mã nguồn

| Lớp miền (Domain Class) | Bảng SQL tương ứng | Mô-đun Backend (`server/`) | Mô-đun Frontend (`assets/js/`) | Vai trò nghiệp vụ chính |
|---|---|---|---|---|
| `User` | `users` *(+ `user_addresses`, `wishlists`)* | `server/index.js` (`/api/auth/*`, `/api/users*`, `/api/wishlist*`) | `auth.js`, `mysql-client.js`, `pages/account-page.js` | Quản lý định danh, xác thực OTP Gmail, băm `scrypt`, phân quyền `customer`/`admin`, địa chỉ & yêu thích. |
| `Category` | `categories` | `server/index.js` (`/api/categories*`) | `products.js`, `pages/home-page.js`, `pages/admin-page.js` | Danh mục thời trang phân cấp (`parent_id`), đồng thời lưu ảnh bìa cho 5 thẻ Bộ sưu tập Trang chủ. |
| `Product` | `products` | `server/index.js` (`/api/products*`, `/api/bootstrap`) | `products.js`, `pages/product-detail-page.js`, `pages/products-page.js` | Thông tin sản phẩm gốc (`base_price`, `images_json`, `rating_avg`, `review_count`) và tính giá hiệu lực khi có Flash Sale. |
| `ProductVariant` | `product_variants` | `server/index.js` (CRUD sản phẩm & `POST /api/orders`) | `products.js`, `cart.js` | Tồn kho thực tế theo tổ hợp `Size × Màu` (`SKU` duy nhất); đơn vị bị khóa dòng `FOR UPDATE` khi đặt/hủy đơn. |
| `CartItem` | `cart_items` | `server/index.js` (`/api/cart*`) | `cart.js`, `pages/cart-page.js` | Lưu giỏ hàng bền vững của khách hàng đã đăng nhập; gộp giỏ tạm từ `localStorage` qua `POST /api/cart/merge`. |
| `Order` | `orders` | `server/index.js` (`/api/orders*`) | `orders.js`, `pages/checkout-page.js`, `pages/admin-page.js` | Thực thể trung tâm đơn hàng: lưu tổng tiền, `voucher_code`, `idempotency_key` (`UNIQUE`), trạng thái vận hành/thanh toán, cờ `restocked`. |
| `OrderItem` | `order_items` | `server/index.js` (`POST /api/orders`, `POST /api/orders/:id/cancel`) | `orders.js`, `pages/order-detail-page.js` | Bản chụp (snapshot) bất biến tên, SKU, size, màu, ảnh và đơn giá tại thời điểm mua (không biến đổi khi sửa giá sản phẩm về sau). |
| `PaymentTransaction` | `payment_transactions` | `server/index.js` (`/api/payments/*`) | `pages/checkout-page.js`, `pages/admin-page.js` | Nhật ký giao dịch VNPay/MoMo: `txn_ref`, chữ ký HMAC, chế độ `live`/`sandbox`, dữ liệu IPN gốc và mã hoàn tiền `refund_ref`. |
| `Voucher` | `vouchers` | `server/index.js` (`/api/vouchers*`, `/api/admin/vouchers*`) | `pages/checkout-page.js`, `pages/admin-page.js` | Khuyến mãi theo mã (`percent`/`fixed`/`freeship`), điều kiện đơn tối thiểu, trần giảm tối đa, thời hạn và giới hạn lượt dùng. |
| `FlashSale` | `flash_sales` | `server/index.js` (`/api/flash-sales/active`, `/api/admin/flash-sales*`) | `products.js`, `pages/home-page.js`, `pages/admin-page.js` | Sự kiện giảm giá theo khung giờ và giới hạn suất (`flash_stock_limit` vs `flash_sold_count`), khóa `FOR UPDATE` khi cạnh tranh suất cuối. |
| `HomeShowcase` | `home_showcases` | `server/index.js` (`/api/home-showcases`, `/api/admin/home-showcases*`) | `pages/home-page.js`, `pages/admin-page.js` | Danh sách sản phẩm được Admin tuyển chọn hiển thị tại 2 khu vực Trang chủ: `new_arrivals` và `best_sellers`. |
| `CmsBanner` | `cms_banners` | `server/index.js` (`/api/cms/banners*`) | `cms.js`, `pages/home-page.js`, `pages/admin-page.js` | Quản trị động hình ảnh và nội dung Hero Carousel, Lookbook và Promo Bar mà không cần sửa HTML. |
| `ProductReview` | `product_reviews` | `server/index.js` (`/api/products/:id/reviews`) | `reviews.js`, `pages/product-detail-page.js`, `pages/order-detail-page.js` | Đánh giá 1–5 sao xác thực đã mua hàng (`delivered`), tự động đồng bộ lại `rating_avg` và `review_count` trên `Product`. |

> **Lưu ý về 2 bảng phụ trợ trong CSDL 15 bảng:** Để giữ biểu đồ lớp gọn và dễ đọc trên trang Word, hai thực thể phụ trợ thuần lưu trữ là `user_addresses` (sổ địa chỉ thuộc `User`) và `wishlists` (bảng liên kết nhiều–nhiều giữa `User` và `Product`) được mô tả đầy đủ trong [ERD 15 bảng](../03-database/erd.mmd) và [Từ điển dữ liệu](../03-database/data-dictionary.md).

---

## 3. Phân loại Quan hệ trong Biểu đồ Lớp

1. **Composition (`*--`, quan hệ bộ phận–toàn thể vòng đời gắn chặt):**
   - `Product *-- ProductVariant`: Xóa sản phẩm (`ON DELETE CASCADE`) sẽ xóa toàn bộ biến thể.
   - `Order *-- OrderItem`: Các dòng sản phẩm chụp thuộc duy nhất một đơn hàng.
2. **Aggregation / Association (`o--` / `-->`, khóa ngoại SQL cứng):**
   - `Category --> Product`, `User --> Order`, `Order o-- PaymentTransaction`, `Product o-- FlashSale`, `Product o-- HomeShowcase`, `Product o-- ProductReview`, `User o-- CartItem`.
3. **Dependency (`..>`, quan hệ nghiệp vụ mềm):**
   - `Order ..> Voucher`: Bảng `orders` chỉ lưu mã `voucher_code` dạng chuỗi (không đặt khóa ngoại SQL cứng tới `vouchers`) để giữ lịch sử đơn hàng nguyên vẹn kể cả khi Admin xóa mã Voucher cũ.
