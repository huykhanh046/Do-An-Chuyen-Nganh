/**
 * HK STORE - ADMIN MODULE: ORDERS TAB
 * Quản lý đơn hàng, chuyển trạng thái, mã vận đơn, thanh toán và hoàn tiền.
 */
(function () {
  "use strict";

  window.HKStore = window.HKStore || {};
  window.HKStore.AdminModules = window.HKStore.AdminModules || {};

  const STATUS_NAMES = {
    pending: "Chờ xác nhận",
    confirmed: "Đã xác nhận",
    shipping: "Đang giao",
    delivered: "Đã giao",
    cancelled: "Đã hủy"
  };

  const PAYMENT_STATUS_NAMES = {
    pending: "Chờ thanh toán",
    paid: "Đã thanh toán",
    refund_pending: "Chờ hoàn tiền",
    refunded: "Đã hoàn tiền"
  };

  function render() {
    const Storage = HKStore.Storage;
    const Orders = HKStore.Orders;

    const list = Orders.getAll();
    const tbody = document.getElementById("tbody-orders-list");
    const searchInput = document.getElementById("admin-order-search");
    const statusSelect = document.getElementById("admin-order-status-filter");
    const paymentSelect = document.getElementById("admin-order-payment-filter");

    function filterAndRender() {
      const q = searchInput ? Storage.normalizeText(searchInput.value) : "";
      const st = statusSelect ? statusSelect.value : "all";
      const pay = paymentSelect ? paymentSelect.value : "all";

      let filtered = list;

      if (q) {
        filtered = filtered.filter(
          (o) =>
            Storage.normalizeText(o.id).includes(q) ||
            Storage.normalizeText(o.customerInfo.fullName).includes(q) ||
            Storage.normalizeText(o.customerInfo.phone).includes(q) ||
            Storage.normalizeText(o.trackingCode || "").includes(q)
        );
      }

      if (st !== "all") {
        filtered = filtered.filter((o) => o.orderStatus === st);
      }

      if (pay !== "all") {
        filtered = filtered.filter((o) => o.paymentStatus === pay);
      }

      if (!tbody) return;

      if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted">Không tìm thấy đơn hàng nào.</td></tr>`;
        return;
      }

      tbody.innerHTML = filtered
        .map((ord) => {
          return `
          <tr>
            <td><strong>${ord.id}</strong></td>
            <td>
              <strong>${Storage.escapeHTML(ord.customerInfo.fullName)}</strong>
              <div><small class="text-muted">${Storage.escapeHTML(ord.customerInfo.phone)}</small></div>
            </td>
            <td><small>${Storage.formatDate(ord.createdAt)}</small></td>
            <td class="font-bold">${Storage.formatCurrency(ord.total)}</td>
            <td>
              <span class="badge badge-status-${ord.orderStatus}">
                ${STATUS_NAMES[ord.orderStatus] || ord.orderStatus}
              </span>
              ${ord.trackingCode ? `<div style="margin-top: 4px; font-size: 0.73rem; color: var(--color-text-muted);">Mã VĐ: <strong style="color: var(--color-primary); font-family: monospace;">${Storage.escapeHTML(ord.trackingCode)}</strong></div>` : ""}
            </td>
            <td>
              <span class="badge badge-payment-${ord.paymentStatus}">
                ${PAYMENT_STATUS_NAMES[ord.paymentStatus] || ord.paymentStatus}
              </span>
            </td>
            <td>
              <button type="button" class="btn btn-secondary btn-sm js-view-admin-order" data-id="${ord.id}">
                Chi tiết & Xử lý
              </button>
            </td>
          </tr>
        `;
        })
        .join("");

      tbody.querySelectorAll(".js-view-admin-order").forEach((btn) => {
        btn.addEventListener("click", () => openModal(btn.getAttribute("data-id")));
      });
    }

    if (searchInput) searchInput.oninput = filterAndRender;
    if (statusSelect) statusSelect.onchange = filterAndRender;
    if (paymentSelect) paymentSelect.onchange = filterAndRender;

    filterAndRender();
  }

  function openModal(orderId) {
    const Storage = HKStore.Storage;
    const Products = HKStore.Products;
    const Orders = HKStore.Orders;
    const UI = HKStore.UI;

    const order = Orders.getById(orderId);
    if (!order) return;

    const carriers = Orders.getCarriers
      ? Orders.getCarriers()
      : [
          { code: "spx", name: "SPX Express (Shopee)" },
          { code: "ghn", name: "GHN - Giao Hàng Nhanh" },
          { code: "ghtk", name: "GHTK - Giao Hàng Tiết Kiệm" },
          { code: "viettelpost", name: "Viettel Post" },
          { code: "jt", name: "J&T Express" },
          { code: "vnpost", name: "VNPost - Bưu điện Việt Nam" },
          { code: "ninjavan", name: "Ninja Van" },
          { code: "other", name: "Đơn vị vận chuyển khác" }
        ];
    const currentCarrier = order.shippingCarrier || "spx";
    const currentTracking = order.trackingCode || "";
    const currentCarrierName =
      order.shippingCarrierName || (Orders.getCarrierName ? Orders.getCarrierName(currentCarrier) : currentCarrier);
    const trackingUrl =
      currentTracking && Orders.getCarrierTrackingUrl
        ? Orders.getCarrierTrackingUrl(currentCarrier, currentTracking)
        : "#";

    const modalContent = `
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <div style="background-color: var(--color-bg); padding: 12px; border-radius: 4px;">
          <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
            <span>Mã đơn: <strong>${order.id}</strong></span>
            <span>Ngày đặt: ${Storage.formatDate(order.createdAt)}</span>
          </div>
          <div>Khách hàng: <strong>${Storage.escapeHTML(order.customerInfo.fullName)}</strong> (${Storage.escapeHTML(order.customerInfo.phone)}) • <span class="text-muted">${Storage.escapeHTML(order.customerInfo.email || "")}</span></div>
          <div>Địa chỉ: ${Storage.escapeHTML(order.customerInfo.address)}</div>
          ${order.customerInfo.note ? `<div>Ghi chú: <em>${Storage.escapeHTML(order.customerInfo.note)}</em></div>` : ""}
          <div style="margin-top: 10px; padding-top: 8px; border-top: 1px dashed var(--color-border); display: flex; gap: 8px; flex-wrap: wrap;">
            <button type="button" class="btn btn-secondary btn-sm js-admin-print-invoice" style="font-size: 0.76rem; padding: 4px 10px;">
              📄 Xuất / Tải Hóa đơn PDF
            </button>
            <button type="button" class="btn btn-secondary btn-sm js-admin-resend-email" style="font-size: 0.76rem; padding: 4px 10px;">
              📧 Gửi lại Email Hóa đơn &amp; Vận đơn về Gmail khách
            </button>
          </div>
        </div>

        <div>
          <h4 style="font-size: 0.85rem; margin-bottom: 6px; text-transform: uppercase;">Sản phẩm trong đơn:</h4>
          <div style="max-height: 220px; overflow-y: auto; border: 1px solid var(--color-border); border-radius: 2px;">
            ${order.items
              .map((i, idx) => {
                const currentProd = Products.getById(i.productId);
                const isHiddenData = !currentProd;

                if (isHiddenData) {
                  return `
                    <div style="padding: 10px 12px; border-bottom: 1px solid var(--color-border); font-size: 0.85rem; background-color: #FAFAFA;">
                      <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                        <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                          <span class="badge badge-out" style="font-size: 0.66rem; padding: 2px 6px;">Ngừng KD</span>
                          <strong>${Storage.escapeHTML(i.name)}</strong>
                          <span class="text-muted">× ${i.quantity}</span>
                          <button type="button" class="btn btn-sm js-toggle-hidden-item" data-target="admin-hidden-detail-${idx}" style="padding: 2px 8px; font-size: 0.72rem; border: 1px solid var(--color-border-dark); background: #fff; cursor: pointer;">
                            Xem bản lưu
                          </button>
                        </div>
                        <div class="tabular-nums" style="font-weight: 700; color: #111;">${Storage.formatCurrency(i.lineTotal)}</div>
                      </div>
                      <div id="admin-hidden-detail-${idx}" style="display: none; margin-top: 6px; padding: 6px 10px; background-color: #EFEFEA; border-radius: 2px; font-size: 0.78rem; color: #555;">
                        <strong>Bản chụp lịch sử:</strong> ${Storage.escapeHTML(i.name)} | SKU: <code>${Storage.escapeHTML(i.sku || "N/A")}</code> | Size: ${Storage.escapeHTML(i.size)} | Màu: ${Storage.escapeHTML(i.colorName)} | Đơn giá: ${Storage.formatCurrency(i.price)}
                      </div>
                    </div>
                  `;
                }

                return `
                  <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; border-bottom: 1px solid var(--color-border); font-size: 0.85rem;">
                    <div style="display: flex; gap: 8px; align-items: center;">
                      <img src="${i.image}" alt="" style="width: 32px; aspect-ratio: 3/4; object-fit: cover; border-radius: 2px;" onerror="this.onerror=null;this.src='assets/images/error-404.svg'" />
                      <div>
                        <strong>${Storage.escapeHTML(i.name)}</strong>
                        <div class="text-muted" style="font-size: 0.78rem;">SKU: ${Storage.escapeHTML(i.sku)} | ${Storage.escapeHTML(i.size)} - ${Storage.escapeHTML(i.colorName)} × ${i.quantity}</div>
                      </div>
                    </div>
                    <div class="tabular-nums" style="font-weight: 700;">${Storage.formatCurrency(i.lineTotal)}</div>
                  </div>
                `;
              })
              .join("")}
          </div>
          <div class="tabular-nums" style="text-align: right; margin-top: 6px; font-weight: 800; font-size: 1.05rem;">
            Tổng tiền: ${Storage.formatCurrency(order.total)}
          </div>
        </div>

        <div style="border-top: 1px solid var(--color-border); padding-top: 12px;">
          <h4 style="font-size: 0.85rem; margin-bottom: 6px; text-transform: uppercase;">Xử lý Trạng thái Đơn hàng:</h4>
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
            <span>Trạng thái hiện tại: <span class="badge badge-status-${order.orderStatus}">${STATUS_NAMES[order.orderStatus]}</span></span>

            ${
              order.orderStatus === "pending"
                ? `<button type="button" class="btn btn-primary btn-sm js-order-transition" data-status="confirmed">Xác nhận đơn</button>
                   <button type="button" class="btn btn-danger btn-sm js-order-transition" data-status="cancelled">Hủy đơn</button>`
                : ""
            }

            ${
              order.orderStatus === "confirmed"
                ? `<button type="button" class="btn btn-primary btn-sm js-order-transition" data-status="shipping">Giao hàng cho shipper</button>
                   <button type="button" class="btn btn-danger btn-sm js-order-transition" data-status="cancelled">Hủy đơn</button>`
                : ""
            }

            ${
              order.orderStatus === "shipping"
                ? order.paymentMethod === "cod" && order.paymentStatus === "pending"
                  ? `<button type="button" class="btn btn-primary btn-sm js-admin-cod-deliver">Xác nhận Đã giao &amp; Đã thu tiền COD</button>`
                  : `<button type="button" class="btn btn-primary btn-sm js-order-transition" data-status="delivered">Đánh dấu Đã giao thành công</button>`
                : ""
            }
          </div>
        </div>

        ${
          order.orderStatus !== "cancelled"
            ? `
        <div style="border-top: 1px solid var(--color-border); padding-top: 12px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; flex-wrap: wrap; gap: 6px;">
            <h4 style="font-size: 0.85rem; margin: 0; text-transform: uppercase;">Mã vận đơn giao hàng:</h4>
            ${
              currentTracking
                ? `<span style="font-size: 0.78rem; background: #EEF7F0; color: #1B6E32; padding: 3px 8px; border-radius: 3px; font-weight: 600;">
                     ✓ Đã gắn mã: <strong style="font-family: monospace;">${Storage.escapeHTML(currentTracking)}</strong> (${Storage.escapeHTML(currentCarrierName)})
                     <a href="${trackingUrl}" target="_blank" rel="noopener noreferrer" style="margin-left: 6px; text-decoration: underline; color: #111;">Tra cứu ↗</a>
                   </span>`
                : `<span class="text-muted" style="font-size: 0.78rem;">Chưa gắn mã vận đơn</span>`
            }
          </div>
          <div style="background: var(--color-bg); padding: 10px 12px; border-radius: 4px; border: 1px solid var(--color-border);">
            <div style="display: grid; grid-template-columns: 1fr 1.2fr auto; gap: 8px; align-items: center;">
              <select id="admin-shipping-carrier" class="form-control" style="height: 36px; padding: 0 8px; font-size: 0.82rem;">
                ${carriers
                  .map(
                    (c) =>
                      `<option value="${Storage.escapeHTML(c.code)}" ${
                        c.code === currentCarrier ? "selected" : ""
                      }>${Storage.escapeHTML(c.name)}</option>`
                  )
                  .join("")}
              </select>
              <input
                type="text"
                id="admin-tracking-code"
                class="form-control"
                style="height: 36px; padding: 0 10px; font-size: 0.84rem; font-family: monospace; text-transform: uppercase;"
                placeholder="Nhập mã vận đơn (VD: SPXVN0394812)..."
                value="${Storage.escapeHTML(currentTracking)}"
              />
              <button type="button" class="btn btn-primary btn-sm js-save-tracking-code" style="height: 36px; white-space: nowrap;">
                Lưu mã vận đơn
              </button>
            </div>
            <div class="text-muted" style="font-size: 0.74rem; margin-top: 6px;">
              Admin lên đơn ở sàn TMĐT / Đơn vị vận chuyển rồi nhập mã vận đơn vào đây để khách hàng theo dõi tiến trình đơn hàng.
            </div>
          </div>
        </div>
        `
            : ""
        }

        <div style="border-top: 1px solid var(--color-border); padding-top: 12px;">
          <h4 style="font-size: 0.85rem; margin-bottom: 6px; text-transform: uppercase;">Thanh toán (${
            order.paymentMethod === "gateway"
              ? order.paymentProvider === "momo"
                ? "VÍ MOMO QR"
                : order.paymentProvider === "vnpay"
                ? "VNPAY-QR"
                : "VNPAY / MOMO QR"
              : order.paymentMethod.toUpperCase()
          }):</h4>
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
            <span>Trạng thái: <span class="badge badge-payment-${order.paymentStatus}">${PAYMENT_STATUS_NAMES[order.paymentStatus] || order.paymentStatus}</span></span>
            ${order.paymentRef ? `<span class="text-muted" style="font-size: 0.8rem;">Mã phiên QR: <code>${Storage.escapeHTML(order.paymentRef)}</code></span>` : ""}

            ${
              order.paymentMethod === "banking" && order.paymentStatus === "pending"
                ? `<button type="button" class="btn btn-secondary btn-sm js-confirm-banking">Xác nhận đã nhận tiền chuyển khoản</button>`
                : ""
            }

            ${
              order.paymentStatus === "refund_pending"
                ? `<button type="button" class="btn btn-danger btn-sm js-confirm-refund">Xác nhận đã hoàn tiền (Mô phỏng)</button>`
                : ""
            }
          </div>
        </div>
      </div>
    `;

    const modal = UI.showModal({
      title: `Chi tiết Đơn hàng: ${order.id}`,
      content: modalContent,
      confirmText: "Đóng",
      showCancel: false
    });

    document.querySelectorAll(".js-toggle-hidden-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.getAttribute("data-target");
        const el = document.getElementById(targetId);
        if (el) {
          const isCurrentlyHidden = el.style.display === "none";
          el.style.display = isCurrentlyHidden ? "block" : "none";
          btn.textContent = isCurrentlyHidden ? "Ẩn bản lưu" : "Xem bản lưu";
        }
      });
    });

    const saveTrackingBtn = document.querySelector(".js-save-tracking-code");
    if (saveTrackingBtn) {
      saveTrackingBtn.addEventListener("click", async () => {
        const carrierEl = document.getElementById("admin-shipping-carrier");
        const codeEl = document.getElementById("admin-tracking-code");
        const shippingCarrier = carrierEl ? carrierEl.value : "spx";
        const trackingCode = codeEl ? codeEl.value.trim() : "";

        if (!trackingCode) {
          UI.showToast("Vui lòng nhập mã vận đơn giao hàng!", "error");
          if (codeEl) codeEl.focus();
          return;
        }

        const res = await Orders.updateTrackingInfoAsync(order.id, { shippingCarrier, trackingCode });
        if (res.success) {
          UI.showToast(res.message, "success");
          modal.close();
          render();
          openModal(order.id);
        } else {
          UI.showToast(res.message, "error");
        }
      });
    }

    document.querySelectorAll(".js-order-transition").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextStatus = btn.getAttribute("data-status");
        if (nextStatus === "cancelled") {
          UI.showConfirm(
            "Xác nhận hủy đơn hàng này? Toàn bộ số lượng sản phẩm sẽ được hoàn lại kho đúng 1 lần.",
            async () => {
              const res = await Orders.cancelOrderAsync(order.id, "Admin hủy đơn");
              modal.close();
              UI.showToast(res.message, res.success ? "success" : "error");
              render();
              if (HKStore.Admin) HKStore.Admin.refreshOverview();
            }
          );
        } else {
          const carrierEl = document.getElementById("admin-shipping-carrier");
          const codeEl = document.getElementById("admin-tracking-code");
          const extraData = {};
          if (carrierEl && carrierEl.value) extraData.shippingCarrier = carrierEl.value;
          if (codeEl && codeEl.value.trim()) extraData.trackingCode = codeEl.value.trim();

          const res = await Orders.updateOrderStatusAsync(order.id, nextStatus, extraData);
          modal.close();
          UI.showToast(res.message, res.success ? "success" : "error");
          render();
          if (HKStore.Admin) HKStore.Admin.refreshOverview();

          if (res.success && nextStatus === "shipping" && !extraData.trackingCode) {
            openModal(order.id);
            const newCodeEl = document.getElementById("admin-tracking-code");
            if (newCodeEl) newCodeEl.focus();
          }
        }
      });
    });

    const codDeliverBtn = document.querySelector(".js-admin-cod-deliver");
    if (codDeliverBtn) {
      codDeliverBtn.addEventListener("click", () => {
        UI.showConfirm("Xác nhận đã giao hàng thành công và thu đủ tiền mặt từ khách hàng?", async () => {
          const res = await Orders.confirmCodDeliveredWithCashAsync(order.id);
          modal.close();
          UI.showToast(res.message, res.success ? "success" : "error");
          render();
          if (HKStore.Admin) HKStore.Admin.refreshOverview();
        });
      });
    }

    const bankingBtn = document.querySelector(".js-confirm-banking");
    if (bankingBtn) {
      bankingBtn.addEventListener("click", async () => {
        const res = await Orders.confirmBankTransferAsync(order.id);
        modal.close();
        UI.showToast(res.message, res.success ? "success" : "error");
        render();
        if (HKStore.Admin) HKStore.Admin.refreshOverview();
      });
    }

    const printInvoiceBtn = document.querySelector(".js-admin-print-invoice");
    if (printInvoiceBtn) {
      printInvoiceBtn.addEventListener("click", () => {
        if (HKStore.EmailService && typeof HKStore.EmailService.openPrintableInvoicePDF === "function") {
          HKStore.EmailService.openPrintableInvoicePDF(order);
        }
      });
    }

    const resendEmailBtn = document.querySelector(".js-admin-resend-email");
    if (resendEmailBtn) {
      resendEmailBtn.addEventListener("click", async () => {
        if (!HKStore.EmailService) return;
        resendEmailBtn.disabled = true;
        resendEmailBtn.textContent = "Đang gửi Email...";

        let mailRes;
        if (order.orderStatus === "shipping" || order.orderStatus === "delivered") {
          mailRes = await HKStore.EmailService.sendOrderStatusEmail(order, order.orderStatus);
        } else {
          mailRes = await HKStore.EmailService.sendOrderConfirmationEmail(order);
        }

        resendEmailBtn.disabled = false;
        resendEmailBtn.textContent = "📧 Gửi lại Email Hóa đơn & Vận đơn về Gmail khách";

        if (mailRes && mailRes.success) {
          UI.showToast(`Đã gửi Email thông báo đơn #${order.id} tới ${order.customerInfo.email}!`, "success");
        } else {
          UI.showToast((mailRes && mailRes.message) || "Không thể gửi email lúc này.", "error");
        }
      });
    }

    const refundBtn = document.querySelector(".js-confirm-refund");
    if (refundBtn) {
      refundBtn.addEventListener("click", async () => {
        const res = await Orders.confirmRefundAsync(order.id);
        modal.close();
        UI.showToast(res.message, res.success ? "success" : "error");
        render();
        if (HKStore.Admin) HKStore.Admin.refreshOverview();
      });
    }
  }

  window.HKStore.AdminModules.Orders = { render, openModal };
})();
