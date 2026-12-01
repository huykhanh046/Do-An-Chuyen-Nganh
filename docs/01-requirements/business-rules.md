# Quy tắc Nghiệp vụ (Business Rules) — HK Store

- **Commit tham chiếu:** `350b8a5`
- **Nguồn đối chiếu:** `server/index.js`, `database_setup.sql`, `assets/js/orders.js`, `assets/js/cart.js`, `assets/js/pages/checkout-page.js`.

---

## 1. Quy tắc Tồn kho & Biến thể Sản phẩm (Inventory Rules)

| Mã BR | Quy tắc nghiệp vụ | Triển khai thực tế |
|---|---|---|
| **BR-INV-01** | Mỗi sản phẩm phải có ít nhất 1 biến thể (`size`, `color`), không trùng cặp `(product_id, size, color)` và `sku` là duy nhất toàn hệ thống (`UNIQUE`). | `validateProductPayload()` & `UNIQUE KEY uq_variants_sku`, `uq_variants_product_size_color` |
| **BR-INV-02** | Tồn kho `stock_quantity` phải là số nguyên không âm (`>= 0`). Không cho phép đặt hàng vượt quá `stock_quantity` hiện có. | `POST /api/orders` kiểm tra `currentStock < reqItem.quantity` → trả `400` & `ROLLBACK`. |
| **BR-INV-03** | Trừ tồn kho thực hiện nguyên tử trong MySQL Transaction với khóa dòng bi quan `SELECT ... FROM product_variants ... FOR UPDATE` để ngăn bán vượt (overselling) khi nhiều khách đặt đồng thời. | `db.withTransaction()` trong `POST /api/orders` (`server/index.js`). |
| **BR-INV-04** | Hoàn tồn kho chỉ thực hiện **đúng 1 lần duy nhất** khi hủy đơn thông qua cờ `orders.restocked` (`0 → 1`) được khóa bằng `SELECT ... FROM orders ... FOR UPDATE`. | `POST /api/orders/:id/cancel` kiểm tra `if (!order.restocked)`. |
| **BR-INV-05** | Khi sản phẩm bị xóa vĩnh viễn khỏi bảng `products`, lịch sử đơn hàng cũ vẫn bảo toàn nhờ bản chụp snapshot (`product_name_snapshot`, `sku_snapshot`, `size_snapshot`, `color_name_snapshot`, `unit_price`) trong `order_items`. | `order_items.variant_id` dùng `ON DELETE SET NULL`; `product_id` tham chiếu mềm. |

---

## 2. Quy tắc Đơn hàng, Phí vận chuyển & Idempotency (Order Rules)

| Mã BR | Quy tắc nghiệp vụ | Triển khai thực tế |
|---|---|---|
| **BR-ORD-01** | **Phí vận chuyển:** Miễn phí (`0₫`) nếu tiền hàng `subtotal >= 500.000₫`; ngược lại phí ship chuẩn là `30.000₫`. | `shippingFee = subtotal >= 500000 || subtotal === 0 ? 0 : 30000` (tính lại hoàn toàn phía Server). |
| **BR-ORD-02** | **Công thức tổng tiền:** `total_amount = MAX(0, subtotal + shipping_fee - discount_amount)`. Mọi đơn giá, giá Flash Sale và chiết khấu Voucher đều được Server tính lại, không tin dữ liệu giá từ trình duyệt. | `POST /api/orders` (`server/index.js`). |
| **BR-ORD-03** | **Chống tạo đơn trùng lặp (`Idempotency-Key`):** Nếu client gửi lại yêu cầu đặt hàng cùng `Idempotency-Key` (header `Idempotency-Key` hoặc body `idempotencyKey`), hệ thống trả về đơn hàng đã tạo trước đó (`HTTP 200`, `deduplicated: true`) và **không trừ tồn kho lần thứ hai**. Race-condition cùng mili-giây được chặn ở mức DB bởi `UNIQUE KEY uq_orders_idempotency_key` (`ER_DUP_ENTRY`). | `POST /api/orders` + `orders.idempotency_key`. |
| **BR-ORD-04** | **Máy trạng thái đơn hàng (State Machine):** Chỉ cho phép chuyển tiếp hợp lệ: `pending → confirmed | cancelled`, `confirmed → shipping | cancelled`, `shipping → delivered`. Đơn `cancelled` hoặc `delivered` không thể quay ngược trạng thái. | `PUT /api/orders/:id/status` (`validTransitions`). |
| **BR-ORD-05** | **Quyền hủy đơn:** Khách hàng chỉ hủy được đơn của chính mình khi `order_status = 'pending'`. Admin được hủy khi `order_status IN ('pending', 'confirmed')`. Không hủy được đơn `shipping` hoặc `delivered`. | `POST /api/orders/:id/cancel`. |

---

## 3. Quy tắc Thanh toán & Hoàn tiền (Payment & Refund Rules)

| Mã BR | Quy tắc nghiệp vụ | Triển khai thực tế |
|---|---|---|
| **BR-PAY-01** | **Chống giả mạo trạng thái thanh toán từ Client:** Mọi đơn hàng mới tạo qua `POST /api/orders` **luôn** mang `payment_status = 'pending'`, bỏ qua mọi tham số `paymentStatus: 'paid'` gửi từ trình duyệt. | `const safePayStatus = "pending"` trong `POST /api/orders`. |
| **BR-PAY-02** | **Ký số giao dịch:** Giao dịch VNPay ký `HMAC-SHA512` trên chuỗi tham số sắp xếp tăng dần; giao dịch MoMo ký `HMAC-SHA256` trên chuỗi trường chuẩn MoMo v2. Không cho tạo giao dịch mới nếu đơn đã `cancelled` hoặc đã `paid` (`409`). | `POST /api/payments/create`, `signVnpayParams()`, `signMomoCreatePayload()`. |
| **BR-PAY-03** | **Xác thực IPN & Chống xử lý trùng:** Endpoint IPN (`/api/payments/vnpay/ipn`, `/api/payments/momo/ipn`) bắt buộc xác thực chữ ký bằng `crypto.timingSafeEqual`, kiểm tra khớp số tiền (`VNPay: vnp_Amount === amount * 100`; `MoMo: amount === tx.amount`), khóa bản ghi `FOR UPDATE`, và trả mã đã xử lý (`RspCode: "02"` / `alreadyProcessed: true`) nếu IPN gửi lặp. | `processVnpayIpn()`, `processMomoIpn()`. |
| **BR-PAY-04** | **Phân tách Sandbox nội bộ vs Live Merchant:** Khi có đủ khóa merchant thật (`VNPAY_TMN_CODE` + `VNPAY_HASH_SECRET`, hoặc `MOMO_PARTNER_CODE` + `MOMO_ACCESS_KEY` + `MOMO_SECRET_KEY`), `mode = 'live'` và chặn endpoint `/api/payments/sandbox/confirm` (`403`). Khi chưa nạp khóa merchant thật, `mode = 'sandbox'` dùng endpoint sandbox để ký IPN trên server và chạy qua chính hàm `processVnpayIpn`/`processMomoIpn`. | `POST /api/payments/create`, `POST /api/payments/sandbox/confirm`. |
| **BR-PAY-05** | **Hoàn tiền (Admin-only & Chống hoàn trùng):** Khi đơn đã `paid` bị hủy, `payment_status` tự chuyển sang `refund_pending`. Chỉ Admin được gọi `POST /api/payments/refund`; hệ thống khóa `orders` & `payment_transactions` bằng `FOR UPDATE`, chặn hoàn tiền đơn chưa thanh toán (`400`) và chặn hoàn tiền lần 2 (`409`). *Lưu ý phạm vi hiện tại:* Hoàn tiền tạo chữ ký & mã `refund_ref` và cập nhật trạng thái trong CSDL (chế độ mô phỏng cổng hoàn tiền, chưa gọi API hoàn tiền ngân hàng thật). | `POST /api/payments/refund`. |

---

## 4. Quy tắc Khuyến mãi: Flash Sale & Voucher (Promotion Rules)

| Mã BR | Quy tắc nghiệp vụ | Triển khai thực tế |
|---|---|---|
| **BR-FS-01** | **Điều kiện kích hoạt Flash Sale:** Chỉ áp dụng khi `is_active = 1`, `starts_at <= NOW() <= ends_at`, `sale_price < base_price`, và còn suất (`flash_sold_count < flash_stock_limit`). | `GET /api/flash-sales/active`, `POST /api/orders`. |
| **BR-FS-02** | **Giới hạn số lượng Flash Sale khi đồng thời:** Trong `POST /api/orders`, server khóa `SELECT ... FROM flash_sales ... FOR UPDATE`. Nếu còn suất nhưng `reqItem.quantity > remainingFlash`, từ chối đặt hàng (`400`) và rollback toàn bộ transaction. Nếu thành công, tăng `flash_sold_count += qty`. Khi hủy đơn chưa hoàn kho, giảm `flash_sold_count = GREATEST(0, flash_sold_count - qty)`. | `POST /api/orders` & `POST /api/orders/:id/cancel`. |
| **BR-FS-03** | **Đồng bộ giá hiển thị:** Giá Flash Sale đang chạy phải hiển thị đồng nhất trên Trang chủ (mục Flash Sale & lưới sản phẩm), Trang danh mục, Modal Xem nhanh (Quick View), Trang Chi tiết sản phẩm, Giỏ hàng và Trang Thanh toán. | `HK.MySQL.getActiveFlashSaleForProduct()` dùng chung trên toàn Frontend. |
| **BR-VCH-01** | **Điều kiện hợp lệ của Voucher:** Mã tồn tại, `is_active = 1`, nằm trong khoảng `starts_at..ends_at`, `used_count < usage_limit`, và `subtotal >= min_order_amount`. | `evaluateVoucher()` trong `server/index.js`. |
| **BR-VCH-02** | **Tính chiết khấu Voucher:** Loại `percent` tính `round(subtotal * val / 100)` và chặn trần `max_discount`; loại `fixed` lấy `min(subtotal, val)`; loại `freeship` lấy `min(shippingFee, val)`. Khi đặt hàng, khóa `SELECT * FROM vouchers ... FOR UPDATE` và tăng `used_count + 1`. | `POST /api/vouchers/validate` & `POST /api/orders`. |

---

## 5. Quy tắc Xác thực OTP & Đánh giá Sản phẩm

| Mã BR | Quy tắc nghiệp vụ | Triển khai thực tế |
|---|---|---|
| **BR-AUTH-01** | **OTP Đăng ký & Quên mật khẩu phía Server:** Sinh 6 chữ số ngẫu nhiên bằng `crypto.randomInt(100000, 1000000)`, lưu bản băm HMAC-SHA256 kèm mục đích (`register` / `reset`) để chống dùng chéo, hiệu lực 5 phút, tối đa 5 lần nhập sai, xóa ngay sau khi sử dụng thành công, không bao giờ trả OTP trong JSON phản hồi. | `registerOtpStore`, `passwordResetStore`, `hashOtp()`, `verifyOtpHash()`. |
| **BR-REV-01** | **Đánh giá xác thực đã mua (Verified Purchase):** Chỉ tài khoản đã đăng nhập và có ít nhất 1 đơn hàng `order_status = 'delivered'` chứa `product_id` mới được đánh giá (`403` nếu chưa nhận hàng). Số lượt đánh giá của 1 user cho 1 sản phẩm không vượt quá số đơn `delivered` đã mua (`409` nếu gửi trùng). | `POST /api/products/:id/reviews` (`server/index.js`). |
