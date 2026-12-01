# 08. Wireframe & Mockup Giao diện Hiện có (AS-IS) — HK Store

> **Tuyên bố phạm vi (AS-IS):** Toàn bộ 04 bản vẽ Wireframe/Mockup trong thư mục này là **mô hình tái dựng trung thực từ giao diện website đang hoạt động tại commit `350b8a5`**, nhằm phục vụ phân tích bố cục, dòng thao tác UX và trình bày trực quan trong báo cáo đồ án — **không** thay đổi giao diện HTML/CSS thực tế của dự án.

---

## 1. Danh mục 04 Mô hình Giao diện Trọng tâm

| Mã hình | Màn hình | Tệp nguồn vector (chỉnh sửa được) | Ảnh PNG chèn Word | Trang thực tế đối chiếu |
|---|---|---|---|---|
| **WF01** | Trang chủ (Hero, 5 Bộ sưu tập, Flash Sale, Mới về, Lookbook, Bán chạy) | [WF01-home.svg](WF01-home.svg) | [WF01-home.png](WF01-home.png) | `index.html`, `assets/js/pages/home-page.js` |
| **WF02** | Chi tiết sản phẩm (Gallery, Giá Flash Sale đỏ/gạch ngang, Size/Màu, Tồn kho) | [WF02-product-detail.svg](WF02-product-detail.svg) | [WF02-product-detail.png](WF02-product-detail.png) | `product.html`, `assets/js/pages/product-detail-page.js` |
| **WF03** | Thanh toán, Áp dụng Voucher & Modal QR VNPay/MoMo ký số | [WF03-checkout.svg](WF03-checkout.svg) | [WF03-checkout.png](WF03-checkout.png) | `checkout.html`, `assets/js/pages/checkout-page.js` |
| **WF04** | Quản trị Admin — Tab `Flash Sale & Trưng bày` (Flash Sale, Mới về, Bán chạy, Voucher) | [WF04-admin-promos.svg](WF04-admin-promos.svg) | [WF04-admin-promos.png](WF04-admin-promos.png) | `admin.html`, `assets/js/pages/admin-page.js` |

---

## 2. Đặc điểm UX/UI Nổi bật Đã Kiểm chứng trong Mã nguồn

1. **Phong cách Streetwear Editorial tương phản cao:** Nền trắng sạch, chữ đen tuyền (`#111827`), nhấn mạnh khuyến mãi bằng màu đỏ đậm (`#DC2626`) đi kèm giá gốc xám gạch ngang (`#9CA3AF`) theo đúng yêu cầu hiển thị giá sau Sale.
2. **Đồng bộ giá Flash Sale xuyên suốt 5 điểm chạm:** Từ Trang chủ (`index.html`) → Danh sách/Xem nhanh (`products.html` Quick View) → Chi tiết sản phẩm (`product.html`) → Giỏ hàng (`cart.html`) → Thanh toán (`checkout.html`) và xác thực lần cuối trong transaction Backend `POST /api/orders`.
3. **Trải nghiệm Thanh toán QR rõ ràng, cân đối:** Hiển thị nhãn phương thức chuẩn (`Cổng thanh toán VNPAY-QR`, `Cổng thanh toán Ví điện tử MoMo`), đồng hồ làm mới phiên QR 60 giây, trạng thái tải `"Đang tạo giao dịch..."`, và cặp nút cân đối `Xác nhận thanh toán` + `Thanh toán sau (Xem đơn)` (đã loại bỏ nút lỗi kỹ thuật không cần thiết trên giao diện khách).
4. **Admin Control Panel tập trung (6 tab):** Cho phép quản trị viên kiểm soát toàn bộ sự kiện Flash Sale, tuyển chọn mục **Sản phẩm mới về** / **Sản phẩm bán chạy nhất** và tạo mã **Voucher** riêng mà không phải chỉnh sửa mã nguồn HTML/JS.

---

## 3. Gợi ý Chú thích Hình khi Chèn vào Báo cáo Word

- *Hình 4.1:* Mô hình tái dựng giao diện Trang chủ hệ thống HK Store (AS-IS) — chèn `WF01-home.png`.
- *Hình 4.2:* Mô hình tái dựng giao diện Chi tiết sản phẩm & hiển thị giá Flash Sale (AS-IS) — chèn `WF02-product-detail.png`.
- *Hình 4.3:* Mô hình tái dựng giao diện Thanh toán, Voucher và Modal QR VNPay/MoMo (AS-IS) — chèn `WF03-checkout.png`.
- *Hình 4.4:* Mô hình tái dựng giao diện Quản trị Flash Sale, Trưng bày & Voucher (AS-IS) — chèn `WF04-admin-promos.png`.
