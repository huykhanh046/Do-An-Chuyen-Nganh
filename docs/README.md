# Bộ Tài liệu Phân tích & Thiết kế Hệ thống — HK Store (`docs/`)

- **Dự án:** Hệ thống Thương mại Điện tử Thời trang Streetwear **HK Store**
- **Commit chuẩn đối chiếu (Baseline):** `350b8a5` (nhánh `Khanhcoder` & `main`)
- **Ngày hoàn thiện:** `2026-12-02`
- **Nguyên tắc biên soạn:** Phản ánh **100% chính xác mã nguồn thực tế** (`server/index.js`, `server/db.js`, `database_setup.sql`, 12 trang HTML, `assets/js/`, `tests/`), giữ nguyên giao diện & cơ sở dữ liệu hiện có, không thêm quan hệ giả trong ERD và chỉ ghi kết quả kiểm thử thực tế từ quá trình chạy lệnh.

---

## 1. Cấu trúc Bộ Tài liệu `docs/`

```text
docs/
├── README.md                                  # Cổng chỉ mục tài liệu & hướng dẫn chèn báo cáo Word
├── 01-requirements/
│   ├── requirements.md                        # Khảo sát bài toán, 5 Actors/Hệ thống ngoài, 16 FR & 7 NFR
│   └── business-rules.md                      # 8 nhóm quy tắc nghiệp vụ (Kho, Đơn, Flash Sale, Voucher, IPN...)
├── 02-use-case/
│   ├── use-case.puml / .mmd / .svg / .png     # [Hình 01] Sơ đồ Use Case chuẩn UML 2.5
│   └── specifications.md                      # Đặc tả chi tiết 08 Use Case trọng tâm (UC01 – UC08)
├── 03-database/
│   ├── erd.mmd / .svg / .png                  # [Hình 02] Sơ đồ ERD 15 bảng & 16 khóa ngoại thực tế
│   ├── relational-schema.md                   # Lược đồ quan hệ, ràng buộc UNIQUE/FK & quy ước khóa mềm
│   └── data-dictionary.md                     # Từ điển dữ liệu chi tiết toàn bộ cột của 15 bảng
├── 04-sequence/
│   ├── SD01-order-voucher.mmd / .svg / .png           # [Hình 03] Đặt hàng & kiểm tra/áp dụng Voucher
│   ├── SD02-vnpay-momo-ipn.mmd / .svg / .png          # [Hình 04] Thanh toán VNPay/MoMo ký số & IPN Webhook
│   ├── SD03-flash-sale-concurrency.mmd / .svg / .png  # [Hình 05] 2 khách mua đồng thời suất Flash Sale cuối
│   ├── SD04-idempotency-key.mmd / .svg / .png         # [Hình 06] Chống tạo đơn trùng bằng Idempotency-Key
│   └── SD05-cancel-restock-refund.mmd / .svg / .png   # [Hình 07] Hủy đơn, hoàn kho 1 lần & hoàn tiền Admin
├── 05-activity/
│   ├── AD01-register-otp.mmd / .svg / .png            # [Hình 08] Đăng ký tài khoản & xác thực OTP Gmail
│   ├── AD02-checkout-promo-payment.mmd / .svg / .png  # [Hình 09] Mua hàng, Flash Sale/Voucher & thanh toán
│   └── AD03-admin-order-cancel.mmd / .svg / .png      # [Hình 10] Admin xử lý đơn hàng, hủy đơn & hoàn tiền
├── 06-class-diagram/
│   ├── domain-model.mmd / .svg / .png         # [Hình 11] Biểu đồ Lớp / Mô hình Miền (13 lớp nghiệp vụ)
│   └── domain-model.md                        # Ánh xạ Lớp miền <-> Bảng SQL <-> Mô-đun JS thực tế
├── 07-architecture/
│   ├── system-architecture.mmd / .svg / .png  # [Hình 12] Kiến trúc hệ thống triển khai (AS-IS)
│   └── system-architecture.md                 # Phân tích chi tiết kiến trúc AS-IS & định hướng TO-BE
├── 08-ui-ux/
│   ├── WF01-home.svg / .png                   # [Hình 13] Mockup tái dựng Trang chủ (AS-IS)
│   ├── WF02-product-detail.svg / .png         # [Hình 14] Mockup tái dựng Chi tiết sản phẩm (AS-IS)
│   ├── WF03-checkout.svg / .png               # [Hình 15] Mockup tái dựng Thanh toán & Modal QR (AS-IS)
│   ├── WF04-admin-promos.svg / .png           # [Hình 16] Mockup tái dựng Admin Tab Flash Sale & Trưng bày (AS-IS)
│   └── ui-ux-notes.md                         # Ghi chú UX/UI AS-IS & danh mục hình chèn Word
├── 09-testing/
│   ├── test-cases.md                          # 10 nhóm Test Case trọng tâm ánh xạ bộ Jest
│   └── test-results.md                        # Nhật ký chạy thực tế (23/23 Jest + 2/2 Real MySQL PASS)
└── 10-traceability/
    └── rtm.md                                 # Ma trận truy vết yêu cầu đầy đủ (FR/NFR -> UC -> Sơ đồ -> API -> TC)
```

---

## 2. Danh mục 16 Sơ đồ & Mockup (Hướng dẫn Chèn vào Báo cáo Word)

Mỗi sơ đồ đều có sẵn **tệp nguồn chỉnh sửa được** (`.mmd` hoặc `.svg`), **tệp vector** (`.svg`) và **ảnh PNG độ phân giải cao nền trắng** (`.png`) để chèn trực tiếp vào báo cáo Word mà không bị vỡ chữ:

| STT | Mã | Gợi ý số & tên hình trong Báo cáo Word | Tệp nguồn | Ảnh PNG chèn Word |
|---|---|---|---|---|
| 01 | `UC` | Hình 2.1: Sơ đồ Use Case tổng quát (chuẩn UML 2.5) hệ thống HK Store | [use-case.puml](02-use-case/use-case.puml) / [use-case.svg](02-use-case/use-case.svg) | [use-case.png](02-use-case/use-case.png) |
| 02 | `ERD` | Hình 3.1: Sơ đồ thực thể liên kết (ERD) 15 bảng MySQL | [erd.mmd](03-database/erd.mmd) | [erd.png](03-database/erd.png) |
| 03 | `SD01` | Hình 3.2: Biểu đồ tuần tự Đặt hàng và kiểm tra/áp dụng Voucher | [SD01-order-voucher.mmd](04-sequence/SD01-order-voucher.mmd) | [SD01-order-voucher.png](04-sequence/SD01-order-voucher.png) |
| 04 | `SD02` | Hình 3.3: Biểu đồ tuần tự Thanh toán VNPay/MoMo ký số & IPN Webhook | [SD02-vnpay-momo-ipn.mmd](04-sequence/SD02-vnpay-momo-ipn.mmd) | [SD02-vnpay-momo-ipn.png](04-sequence/SD02-vnpay-momo-ipn.png) |
| 05 | `SD03` | Hình 3.4: Biểu đồ tuần tự Xử lý đồng thời Flash Sale suất cuối (`FOR UPDATE`) | [SD03-flash-sale-concurrency.mmd](04-sequence/SD03-flash-sale-concurrency.mmd) | [SD03-flash-sale-concurrency.png](04-sequence/SD03-flash-sale-concurrency.png) |
| 06 | `SD04` | Hình 3.5: Biểu đồ tuần tự Chống tạo đơn trùng lặp bằng `Idempotency-Key` | [SD04-idempotency-key.mmd](04-sequence/SD04-idempotency-key.mmd) | [SD04-idempotency-key.png](04-sequence/SD04-idempotency-key.png) |
| 07 | `SD05` | Hình 3.6: Biểu đồ tuần tự Hủy đơn, hoàn kho 1 lần & hoàn tiền Admin | [SD05-cancel-restock-refund.mmd](04-sequence/SD05-cancel-restock-refund.mmd) | [SD05-cancel-restock-refund.png](04-sequence/SD05-cancel-restock-refund.png) |
| 08 | `AD01` | Hình 3.7: Biểu đồ hoạt động Đăng ký tài khoản & xác thực OTP phía Server | [AD01-register-otp.mmd](05-activity/AD01-register-otp.mmd) | [AD01-register-otp.png](05-activity/AD01-register-otp.png) |
| 09 | `AD02` | Hình 3.8: Biểu đồ hoạt động Mua hàng, áp dụng khuyến mãi & thanh toán | [AD02-checkout-promo-payment.mmd](05-activity/AD02-checkout-promo-payment.mmd) | [AD02-checkout-promo-payment.png](05-activity/AD02-checkout-promo-payment.png) |
| 10 | `AD03` | Hình 3.9: Biểu đồ hoạt động Quản trị viên xử lý trạng thái, hủy đơn & hoàn tiền | [AD03-admin-order-cancel.mmd](05-activity/AD03-admin-order-cancel.mmd) | [AD03-admin-order-cancel.png](05-activity/AD03-admin-order-cancel.png) |
| 11 | `CLS` | Hình 3.10: Biểu đồ Lớp / Mô hình Miền nghiệp vụ HK Store | [domain-model.mmd](06-class-diagram/domain-model.mmd) | [domain-model.png](06-class-diagram/domain-model.png) |
| 12 | `ARCH` | Hình 3.11: Sơ đồ Kiến trúc triển khai hệ thống HK Store (AS-IS) | [system-architecture.mmd](07-architecture/system-architecture.mmd) | [system-architecture.png](07-architecture/system-architecture.png) |
| 13 | `WF01` | Hình 4.1: Mô hình tái dựng giao diện Trang chủ (AS-IS) | [WF01-home.svg](08-ui-ux/WF01-home.svg) | [WF01-home.png](08-ui-ux/WF01-home.png) |
| 14 | `WF02` | Hình 4.2: Mô hình tái dựng giao diện Chi tiết sản phẩm & Flash Sale (AS-IS) | [WF02-product-detail.svg](08-ui-ux/WF02-product-detail.svg) | [WF02-product-detail.png](08-ui-ux/WF02-product-detail.png) |
| 15 | `WF03` | Hình 4.3: Mô hình tái dựng giao diện Thanh toán, Voucher & Modal QR (AS-IS) | [WF03-checkout.svg](08-ui-ux/WF03-checkout.svg) | [WF03-checkout.png](08-ui-ux/WF03-checkout.png) |
| 16 | `WF04` | Hình 4.4: Mô hình tái dựng giao diện Admin Tab Flash Sale & Trưng bày (AS-IS) | [WF04-admin-promos.svg](08-ui-ux/WF04-admin-promos.svg) | [WF04-admin-promos.png](08-ui-ux/WF04-admin-promos.png) |

---

## 3. Phạm vi Hiện tại (AS-IS) & Các Giới hạn Minh bạch

Để bảo đảm tính trung thực học thuật (đồng bộ với `security/AUDIT_SUMMARY.md`), báo cáo ghi nhận rõ 5 giới hạn biết trước ở phiên bản đồ án hiện tại:
1. **Thanh toán & Hoàn tiền cổng VNPay / MoMo:** Hỗ trợ đầy đủ tạo giao dịch ký số (`HMAC-SHA512` / `HMAC-SHA256`), IPN kiểm tra chữ ký/số tiền/trùng lặp và chế độ **Live** khi cấu hình khóa merchant; trong môi trường không nạp khóa merchant thật, hệ thống chạy **Sandbox nội bộ** qua cùng pipeline IPN và `POST /api/payments/refund` ghi nhận mã hoàn tiền ký số trong CSDL thay vì gọi trực tiếp ngân hàng thật.
2. **Kiến trúc tệp mã nguồn:** Backend (`server/index.js`) và Admin (`assets/js/pages/admin-page.js`) hiện giữ gọn theo mô hình tập trung (AS-IS); phương án phân lớp `Routes → Controllers → Services → Repositories` được trình bày rõ ở phần định hướng **TO-BE** trong [system-architecture.md](07-architecture/system-architecture.md).
3. **Lưu trữ Bearer Token trong `localStorage`:** Do Frontend (`vercel.app`) và Backend (`onrender.com`) khác tên miền gốc; khi lên tên miền chung sẽ nâng cấp sang Cookie `HttpOnly; Secure; SameSite`.
4. **Bộ nhớ OTP & Rate Limit trong RAM:** Lưu bằng `Map` trong tiến trình Node.js; khi mở rộng nhiều instance cần chuyển sang Redis.
5. **Lưu trữ hình ảnh `MEDIUMTEXT`:** Ảnh nén WebP/JPEG dạng base64 trong MySQL để triển khai đơn giản không phụ thuộc kho ngoài; quy mô lớn sẽ chuyển sang Object Storage + CDN.

---

## 4. Checklist Nghiệm thu Bộ Tài liệu

- [x] `01-requirements/`: Phân tích yêu cầu (`requirements.md`) & Quy tắc nghiệp vụ (`business-rules.md`).
- [x] `02-use-case/`: Sơ đồ Use Case (`.mmd`/`.svg`/`.png`) & Đặc tả 08 Use Case trọng tâm (`specifications.md`).
- [x] `03-database/`: ERD 15 bảng chuẩn 16 khóa ngoại thực tế (`.mmd`/`.svg`/`.png`), Lược đồ quan hệ & Từ điển dữ liệu đủ 15 bảng.
- [x] `04-sequence/`: Đủ 05 Biểu đồ Tuần tự trọng tâm (`SD01` → `SD05`), xuất đủ `.mmd`/`.svg`/`.png`.
- [x] `05-activity/`: Đủ 03 Biểu đồ Hoạt động (`AD01` → `AD03`), xuất đủ `.mmd`/`.svg`/`.png`.
- [x] `06-class-diagram/`: Biểu đồ Lớp / Mô hình Miền (`.mmd`/`.svg`/`.png`) & tài liệu ánh xạ (`domain-model.md`).
- [x] `07-architecture/`: Sơ đồ Kiến trúc hệ thống (`.mmd`/`.svg`/`.png`) & phân tích AS-IS / TO-BE (`system-architecture.md`).
- [x] `08-ui-ux/`: 04 Wireframe/Mockup tái dựng từ giao diện hiện có (`WF01` → `WF04` dạng `.svg` & `.png`) + ghi chú AS-IS (`ui-ux-notes.md`).
- [x] `09-testing/`: 10 nhóm Test Case trọng tâm (`test-cases.md`) & Kết quả chạy thực tế live (`test-results.md`: 23/23 Jest + 2/2 Real MySQL PASS).
- [x] `10-traceability/`: Ma trận truy vết yêu cầu đầy đủ (`rtm.md`).
- [x] Cập nhật liên kết bộ tài liệu tại `README.md` gốc và không sửa đổi giao diện, tính năng hay lược đồ CSDL hiện tại.
