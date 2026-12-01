/**
 * HK STORE - STREETWEAR MINIMALIST
 * Logic Trang Đặt hàng & Thanh toán (Checkout Page)
 * Hỗ trợ: Idempotency-Key chống tạo đơn trùng, Voucher giảm giá, Flash Sale,
 * và Cổng thanh toán VNPay (HMAC-SHA512) / MoMo (HMAC-SHA256) qua IPN phía Server.
 */
(function () {
  "use strict";

  const Storage = HKStore.Storage;
  const Auth = HKStore.Auth;
  const Cart = HKStore.Cart;
  const Orders = HKStore.Orders;
  const UI = HKStore.UI;

  const QR_PAYMENT_CONFIG = {
    refreshSeconds: 60,
    providers: {
      vnpay: {
        id: "vnpay",
        shortName: "VNPAY-QR",
        title: "Cổng thanh toán VNPAY-QR",
        qrImage: "assets/images/VNPAY.jpg",
        instruction: "Mở ứng dụng Ngân hàng (Mobile Banking) hoặc Ví VNPAY, chọn Quét mã QR để thanh toán."
      },
      momo: {
        id: "momo",
        shortName: "Ví MoMo",
        title: "Cổng thanh toán Ví điện tử MoMo",
        qrImage: "assets/images/MOMO.jpg",
        instruction: "Mở ứng dụng MoMo trên điện thoại, chọn Quét mã để hoàn tất thanh toán."
      }
    }
  };

  let isSubmitting = false;
  let currentSummary = null;
  let appliedVoucher = null; // { code, title, discountAmount }
  let activeFlashSaleMap = {}; // productId -> flashSale
  let checkoutIdempotencyKey = `HK-IDEM-${Date.now()}-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;

  async function initCheckoutPage() {
    if (HKStore.MySQL && HKStore.MySQL.ready) {
      await HKStore.MySQL.ready;
    }
    if (!Auth.requireAuth("checkout.html")) {
      return;
    }

    UI.initCommonUI();

    const currentUser = Auth.getCurrentUser();
    const summary = Cart.getCartSummary(currentUser.id);
    if (!summary.items || summary.items.length === 0) {
      window.location.href = "cart.html";
      return;
    }

    currentSummary = summary;
    renderOrderSummary(currentSummary);
    populateUserInfo(currentUser);
    setupPaymentMethodTabs();
    setupVoucherSection();
    setupFormSubmission();

    // Tải Flash Sale đang diễn ra & danh sách Voucher công khai từ Backend
    loadPromotionsFromServer();
  }

  async function loadPromotionsFromServer() {
    if (!HKStore.MySQL) return;

    try {
      if (typeof HKStore.MySQL.fetchActiveFlashSales === "function") {
        const fsRes = await HKStore.MySQL.fetchActiveFlashSales();
        if (fsRes && fsRes.ok && Array.isArray(fsRes.data.flashSales)) {
          activeFlashSaleMap = {};
          fsRes.data.flashSales.forEach((fs) => {
            if (fs.remaining > 0) activeFlashSaleMap[String(fs.productId)] = fs;
          });
          if (currentSummary) renderOrderSummary(currentSummary);
        }
      }
    } catch (e) {}

    try {
      if (typeof HKStore.MySQL.fetchVouchers === "function") {
        const vRes = await HKStore.MySQL.fetchVouchers();
        if (vRes && vRes.ok && Array.isArray(vRes.data.vouchers)) {
          renderVoucherChips(vRes.data.vouchers);
        }
      }
    } catch (e) {}
  }

  function renderVoucherChips(vouchers) {
    const chipsEl = document.getElementById("checkout-voucher-chips");
    if (!chipsEl || !Array.isArray(vouchers) || vouchers.length === 0) return;

    chipsEl.innerHTML = vouchers
      .map(
        (v) => `
        <button
          type="button"
          class="copy-chip-btn js-pick-voucher"
          data-code="${Storage.escapeHTML(v.code)}"
          title="${Storage.escapeHTML(v.title)}"
          style="font-size: 0.72rem; padding: 3px 8px;"
        >
          ${Storage.escapeHTML(v.code)}
        </button>`
      )
      .join("");

    chipsEl.querySelectorAll(".js-pick-voucher").forEach((btn) => {
      btn.addEventListener("click", () => {
        const input = document.getElementById("checkout-voucher-input");
        if (input) {
          input.value = btn.getAttribute("data-code") || "";
          applyVoucherCode();
        }
      });
    });
  }

  function computeEffectiveSummary(summary) {
    const items = (summary.items || []).map((item) => {
      const baseUnit = Number(item.originalPrice || item.unitPrice || item.price) || 0;
      const fs = activeFlashSaleMap[String(item.productId)];
      const fsActive = Boolean((fs && fs.salePrice < baseUnit) || item.isFlashSale);
      const unitPrice = fs && fs.salePrice < baseUnit ? Number(fs.salePrice) : Number(item.unitPrice || item.price) || 0;
      const origPrice = fsActive ? baseUnit : Number(item.originalPrice) || null;
      return {
        ...item,
        isFlashSale: fsActive,
        originalUnitPrice: origPrice,
        effectivePrice: unitPrice,
        effectiveLineTotal: unitPrice * item.quantity
      };
    });
    const subtotal = items.reduce((s, it) => s + it.effectiveLineTotal, 0);
    const shippingFee = subtotal >= 500000 || subtotal === 0 ? 0 : 30000;
    const discountAmount = appliedVoucher ? Math.min(subtotal + shippingFee, Number(appliedVoucher.discountAmount) || 0) : 0;
    const total = Math.max(0, subtotal + shippingFee - discountAmount);
    return { items, subtotal, shippingFee, discountAmount, total };
  }

  function populateUserInfo(user) {
    const nameInput = document.getElementById("checkout-name");
    const emailInput = document.getElementById("checkout-email");
    const phoneInput = document.getElementById("checkout-phone");
    const addressInput = document.getElementById("checkout-address");

    if (nameInput) nameInput.value = user.fullName || "";
    if (emailInput) {
      emailInput.value = user.email || "";
      emailInput.readOnly = true;
    }
    if (phoneInput) phoneInput.value = user.phone || "";
    if (addressInput) addressInput.value = user.address || "";
  }

  function renderOrderSummary(summary) {
    const eff = computeEffectiveSummary(summary);
    const itemsList = document.getElementById("checkout-items-list");
    const subtotalEl = document.getElementById("checkout-subtotal");
    const shippingEl = document.getElementById("checkout-shipping");
    const discountRowEl = document.getElementById("checkout-discount-row");
    const discountLabelEl = document.getElementById("checkout-voucher-label");
    const discountEl = document.getElementById("checkout-discount");
    const totalEl = document.getElementById("checkout-total");

    if (itemsList) {
      itemsList.innerHTML = eff.items
        .map(
          (item) => `
        <div style="display: flex; gap: 12px; margin-bottom: 12px; align-items: center;">
          <img src="${item.image}" alt="${Storage.escapeHTML(item.name)}" style="width: 50px; aspect-ratio: 3/4; object-fit: cover; border-radius: 2px;" onerror="this.onerror=null;this.src='assets/images/error-404.svg'" />
          <div style="flex-grow: 1; font-size: 0.85rem;">
            <strong>${Storage.escapeHTML(item.name)}</strong>
            ${item.isFlashSale ? '<span class="badge badge-hot" style="margin-left: 4px; font-size: 0.62rem;">FLASH SALE</span>' : ""}
            <div class="text-muted"><small>${Storage.escapeHTML(item.size)} / ${Storage.escapeHTML(item.colorName)} × ${item.quantity}</small></div>
          </div>
          <div style="text-align: right;">
            <div class="card-price-row" style="justify-content: flex-end; margin: 0;">
              <span class="card-price ${item.isFlashSale ? "is-sale" : ""}" style="font-size: 0.92rem;">${Storage.formatCurrency(item.effectiveLineTotal)}</span>
              ${
                item.isFlashSale && item.originalUnitPrice
                  ? `<span class="card-price-original" style="font-size: 0.76rem;">${Storage.formatCurrency(item.originalUnitPrice * item.quantity)}</span>`
                  : ""
              }
            </div>
          </div>
        </div>
      `
        )
        .join("");
    }

    if (subtotalEl) subtotalEl.textContent = Storage.formatCurrency(eff.subtotal);
    if (shippingEl) {
      shippingEl.textContent = eff.shippingFee === 0 ? "MIỄN PHÍ" : Storage.formatCurrency(eff.shippingFee);
    }
    if (discountRowEl && discountEl) {
      if (appliedVoucher && eff.discountAmount > 0) {
        discountRowEl.style.display = "flex";
        if (discountLabelEl) discountLabelEl.textContent = appliedVoucher.code;
        discountEl.textContent = `-${Storage.formatCurrency(eff.discountAmount)}`;
      } else {
        discountRowEl.style.display = "none";
      }
    }
    if (totalEl) totalEl.textContent = Storage.formatCurrency(eff.total);
  }

  function setupVoucherSection() {
    const applyBtn = document.getElementById("btn-apply-voucher");
    const input = document.getElementById("checkout-voucher-input");
    if (applyBtn) {
      applyBtn.addEventListener("click", applyVoucherCode);
    }
    if (input) {
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          applyVoucherCode();
        }
      });
    }
  }

  async function applyVoucherCode() {
    const input = document.getElementById("checkout-voucher-input");
    const statusEl = document.getElementById("checkout-voucher-status");
    const code = input ? input.value.trim().toUpperCase() : "";

    if (!code) {
      appliedVoucher = null;
      if (statusEl) statusEl.textContent = "";
      if (currentSummary) renderOrderSummary(currentSummary);
      return;
    }

    if (!HKStore.MySQL || typeof HKStore.MySQL.validateVoucher !== "function") {
      UI.showToast("Không thể kết nối Backend để kiểm tra mã giảm giá.", "error");
      return;
    }

    const eff = computeEffectiveSummary(currentSummary);
    const res = await HKStore.MySQL.validateVoucher(code, eff.subtotal);
    if (res && !res.networkError && res.ok && res.data && res.data.voucher) {
      appliedVoucher = res.data.voucher;
      if (statusEl) {
        statusEl.style.color = "#166534";
        statusEl.textContent = `✓ ${res.data.message}`;
      }
      UI.showToast(res.data.message, "success");
      renderOrderSummary(currentSummary);
    } else {
      appliedVoucher = null;
      const errMsg = (res && res.data && res.data.message) || "Mã giảm giá không hợp lệ.";
      if (statusEl) {
        statusEl.style.color = "#b91c1c";
        statusEl.textContent = errMsg;
      }
      UI.showToast(errMsg, "error");
      renderOrderSummary(currentSummary);
    }
  }

  function setupPaymentMethodTabs() {
    const cards = document.querySelectorAll(".payment-option-card");
    const bankingInfo = document.getElementById("banking-demo-info");
    const gatewayProviderBox = document.getElementById("gateway-provider-box");

    if (gatewayProviderBox) {
      const customVnpayQr = gatewayProviderBox.getAttribute("data-qr-vnpay");
      const customMomoQr = gatewayProviderBox.getAttribute("data-qr-momo");
      if (customVnpayQr) QR_PAYMENT_CONFIG.providers.vnpay.qrImage = customVnpayQr;
      if (customMomoQr) QR_PAYMENT_CONFIG.providers.momo.qrImage = customMomoQr;

      const providerCards = gatewayProviderBox.querySelectorAll(".gateway-provider-card");
      providerCards.forEach((pCard) => {
        pCard.addEventListener("click", () => {
          providerCards.forEach((c) => c.classList.remove("active"));
          pCard.classList.add("active");
          const pRadio = pCard.querySelector('input[type="radio"]');
          if (pRadio) pRadio.checked = true;
        });
      });
    }

    cards.forEach((card) => {
      card.addEventListener("click", () => {
        cards.forEach((c) => c.classList.remove("active"));
        card.classList.add("active");

        const method = card.getAttribute("data-method");
        const radio = card.querySelector('input[type="radio"]');
        if (radio) radio.checked = true;

        if (bankingInfo) bankingInfo.style.display = method === "banking" ? "flex" : "none";
        if (gatewayProviderBox) gatewayProviderBox.style.display = method === "gateway" ? "flex" : "none";
      });
    });
  }

  function setupFormSubmission() {
    const form = document.getElementById("checkout-form");
    if (!form) return;

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (isSubmitting) return;

      const nameEl = document.getElementById("checkout-name");
      const emailEl = document.getElementById("checkout-email");
      const phoneEl = document.getElementById("checkout-phone");
      const addressEl = document.getElementById("checkout-address");
      const noteEl = document.getElementById("checkout-note");

      const fullName = nameEl ? nameEl.value.trim() : "";
      const email = emailEl ? emailEl.value.trim() : "";
      const rawPhone = phoneEl ? phoneEl.value.trim() : "";
      const phone = Auth.normalizePhone ? Auth.normalizePhone(rawPhone) : rawPhone.replace(/[\s.-]/g, "");
      const address = addressEl ? addressEl.value.trim() : "";
      const note = noteEl ? noteEl.value.trim() : "";

      [nameEl, emailEl, phoneEl, addressEl].forEach((el) => UI.clearFieldError && UI.clearFieldError(el));

      let firstInvalid = null;
      if (!fullName || fullName.length < 2) {
        UI.setFieldError(nameEl, "Vui lòng nhập họ và tên người nhận (tối thiểu 2 ký tự).");
        firstInvalid = firstInvalid || nameEl;
      }
      if (!email) {
        UI.setFieldError(emailEl, "Vui lòng kiểm tra địa chỉ email tài khoản.");
        firstInvalid = firstInvalid || emailEl;
      }
      const validPhone = Auth.isValidPhone ? Auth.isValidPhone(phone) : /^(0|\+84)[0-9]{9,10}$/.test(phone);
      if (!phone) {
        UI.setFieldError(phoneEl, "Vui lòng nhập số điện thoại liên hệ khi giao hàng.");
        firstInvalid = firstInvalid || phoneEl;
      } else if (!validPhone) {
        UI.setFieldError(phoneEl, "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0 hoặc +84.");
        firstInvalid = firstInvalid || phoneEl;
      }
      if (!address || address.length < 6) {
        UI.setFieldError(addressEl, "Vui lòng nhập địa chỉ nhận hàng cụ thể (số nhà, đường, phường/xã, tỉnh/thành).");
        firstInvalid = firstInvalid || addressEl;
      }

      if (firstInvalid) {
        firstInvalid.focus();
        UI.showToast("Vui lòng kiểm tra lại các trường thông tin được đánh dấu đỏ.", "error");
        return;
      }

      const selectedMethodEl = document.querySelector('input[name="payment_method"]:checked');
      const paymentMethod = selectedMethodEl ? selectedMethodEl.value : "cod";
      const customerInfo = { fullName, email, phone, address, note };

      if (paymentMethod === "cod" || paymentMethod === "banking") {
        await executeCreateOrder(customerInfo, paymentMethod, null);
      } else if (paymentMethod === "gateway") {
        const checkedProviderEl = document.querySelector('input[name="gateway_provider"]:checked');
        const initialProvider = checkedProviderEl ? checkedProviderEl.value : "vnpay";
        await startSignedGatewayCheckout(customerInfo, initialProvider);
      }
    });
  }

  function resolveQrImgSrc(rawUrl) {
    const url = String(rawUrl || "").trim();
    if (/^https?:\/\//i.test(url)) {
      const sep = url.indexOf("?") === -1 ? "?" : "&";
      return `${url}${sep}_qr=${Date.now()}`;
    }
    return url;
  }

  // Luồng thanh toán cổng VNPay / MoMo chuẩn thực tế:
  // 1) Tạo đơn hàng trạng thái 'pending' (có Idempotency-Key + khóa tồn kho MySQL)
  // 2) Gọi POST /api/payments/create để ký số giao dịch (HMAC-SHA512 / HMAC-SHA256)
  // 3) Nếu có Merchant Live Key -> chuyển thẳng tới cổng VNPay/MoMo; nếu Sandbox -> mở QR ký số & xác thực qua IPN
  async function startSignedGatewayCheckout(customerInfo, initialProvider = "vnpay") {
    isSubmitting = true;
    const submitBtn = document.getElementById("btn-submit-order");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "ĐANG KHỞI TẠO GIAO DỊCH KÝ SỐ...";
    }

    try {
      const orderRes = await Orders.createOrderAsync({
        customerInfo,
        paymentMethod: "gateway",
        paymentProvider: initialProvider,
        voucherCode: appliedVoucher ? appliedVoucher.code : null,
        idempotencyKey: checkoutIdempotencyKey
      });

      if (!orderRes.success || !orderRes.order) {
        UI.showToast(orderRes.message || "Không thể khởi tạo đơn hàng.", "error");
        isSubmitting = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "HOÀN TẤT ĐẶT HÀNG";
        }
        return;
      }

      const createdOrder = orderRes.order;
      const payRes = await HKStore.MySQL.createPaymentTransaction(createdOrder.id, initialProvider);

      if (!payRes || payRes.networkError || !payRes.ok || !payRes.data || !payRes.data.transaction) {
        UI.showToast(
          (payRes && payRes.data && payRes.data.message) ||
            "Đơn hàng đã được tạo ở trạng thái Chờ thanh toán, nhưng chưa khởi tạo được phiên cổng thanh toán.",
          "error"
        );
        setTimeout(() => {
          window.location.href = `order-detail.html?id=${encodeURIComponent(createdOrder.id)}`;
        }, 800);
        return;
      }

      const tx = payRes.data.transaction;
      if (tx.mode === "live" && tx.payUrl) {
        UI.showToast(`Đang chuyển hướng sang cổng ${initialProvider.toUpperCase()}...`, "info");
        window.location.href = tx.payUrl;
        return;
      }

      openSignedQrGatewayModal(createdOrder, tx);
    } catch (err) {
      console.error("[Checkout Gateway] Error:", err);
      UI.showToast("Lỗi khởi tạo cổng thanh toán. Vui lòng thử lại!", "error");
      isSubmitting = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "HOÀN TẤT ĐẶT HÀNG";
      }
    }
  }

  function openSignedQrGatewayModal(order, initialTx) {
    const LIMIT_SECONDS = initialTx.expiresInSeconds || QR_PAYMENT_CONFIG.refreshSeconds || 60;
    let activeProviderKey = initialTx.provider === "momo" ? "momo" : "vnpay";
    let activeTx = initialTx;
    let secondsLeft = LIMIT_SECONDS;
    let refreshCount = 1;
    let isRefreshing = false;
    let countdownTimer = null;

    const cleanupTimers = () => {
      if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
      }
    };

    const currentCfg = QR_PAYMENT_CONFIG.providers[activeProviderKey];

    const modalContent = `
      <div>
        <div class="qr-gateway-tabs" role="tablist" aria-label="Cổng thanh toán QR">
          <button type="button" class="qr-gateway-tab-btn js-qr-provider-tab ${activeProviderKey === "vnpay" ? "active" : ""}" data-provider="vnpay" role="tab" aria-selected="${activeProviderKey === "vnpay" ? "true" : "false"}">
            <span class="gateway-brand-pill is-vnpay">VNPAY</span>
            <span>Cổng VNPAY-QR</span>
          </button>
          <button type="button" class="qr-gateway-tab-btn js-qr-provider-tab ${activeProviderKey === "momo" ? "active" : ""}" data-provider="momo" role="tab" aria-selected="${activeProviderKey === "momo" ? "true" : "false"}">
            <span class="gateway-brand-pill is-momo">MoMo</span>
            <span>Ví điện tử MoMo</span>
          </button>
        </div>

        <div class="qr-payment-stage">
          <p id="js-qr-provider-hint" class="text-muted" style="font-size: 0.82rem; margin-bottom: 12px; max-width: 380px;">
            ${Storage.escapeHTML(currentCfg.instruction)}
          </p>

          <div class="qr-payment-frame">
            <img
              id="js-qr-payment-img"
              src="${Storage.escapeHTML(currentCfg.qrImage)}"
              alt="Mã QR thanh toán ${Storage.escapeHTML(currentCfg.shortName)}"
              class="qr-payment-img"
              onerror="this.onerror=null;this.src='assets/images/error-404.svg'"
            />
            <div id="js-qr-refresh-overlay" class="qr-refresh-overlay" aria-live="polite">
              <span class="qr-spinner" aria-hidden="true"></span>
              <span id="js-qr-overlay-msg">Đang khởi tạo phiên ký số mới từ Backend...</span>
            </div>
          </div>

          <div class="qr-timer-box">
            <div class="qr-timer-row">
              <span>Phiên giao dịch tự làm mới sau: <strong id="js-qr-countdown" class="qr-timer-countdown">${LIMIT_SECONDS}s</strong></span>
              <button type="button" id="js-btn-refresh-qr" class="copy-chip-btn" title="Tạo phiên giao dịch ký số mới">
                Làm mới mã
              </button>
            </div>
            <div class="qr-timer-bar" aria-hidden="true">
              <div id="js-qr-progress-fill" class="qr-timer-fill" style="width: 100%;"></div>
            </div>
          </div>

          <div class="qr-meta-box">
            <div class="qr-meta-row" style="gap: 12px;">
              <span class="text-muted" style="white-space: nowrap;">Mã đơn hàng:</span>
              <strong style="text-align: right;">${Storage.escapeHTML(order.id)}</strong>
            </div>
            <div class="qr-meta-row" style="gap: 12px;">
              <span class="text-muted" style="white-space: nowrap;">Phương thức:</span>
              <strong id="js-qr-provider-name" style="text-align: right;">${Storage.escapeHTML(currentCfg.title)}</strong>
            </div>
            <div class="qr-meta-row" style="gap: 12px;">
              <span class="text-muted" style="white-space: nowrap;">Số tiền thanh toán:</span>
              <strong class="tabular-nums" style="font-size: 1.08rem; color: var(--color-primary); text-align: right;">${Storage.formatCurrency(order.total)}</strong>
            </div>
            <div class="qr-meta-row" style="gap: 12px;">
              <span class="text-muted" style="white-space: nowrap;">Mã giao dịch (<span id="js-qr-cycle-num" class="tabular-nums">#1</span>):</span>
              <code id="js-qr-session-ref" class="tabular-nums" style="font-weight: 700; text-align: right; word-break: break-all;">${Storage.escapeHTML(activeTx.txnRef)}</code>
            </div>
            <div class="qr-meta-row" style="gap: 12px;">
              <span class="text-muted" style="white-space: nowrap;">Chữ ký giao dịch:</span>
              <code id="js-qr-sig-preview" style="font-size: 0.72rem; text-align: right; word-break: break-all;">${Storage.escapeHTML(activeTx.signatureAlgorithm || "HMAC")} · ${Storage.escapeHTML(activeTx.signaturePreview || "")}</code>
            </div>
          </div>
        </div>

        <div style="display: flex; flex-direction: column; gap: 10px; margin-top: 16px;">
          <button type="button" class="btn btn-primary btn-block js-gateway-action" id="js-qr-confirm-btn" data-action="success" style="width: 100%; padding: 12px 16px;">
            Xác nhận thanh toán
          </button>
          <button type="button" class="btn btn-secondary btn-block js-gateway-action" data-action="later" style="width: 100%; padding: 10px 16px;">
            Thanh toán sau (Xem đơn)
          </button>
        </div>
      </div>
    `;

    const modal = UI.showModal({
      title: "Cổng thanh toán ký số (VNPay / MoMo Sandbox)",
      content: modalContent,
      confirmText: null,
      showCancel: false,
      extraClass: "hk-qr-gateway-modal",
      onCancel: () => {
        cleanupTimers();
        window.location.href = `order-detail.html?id=${encodeURIComponent(order.id)}`;
      }
    });

    const root = modal.element;
    if (!root) return;

    const qrImgEl = root.querySelector("#js-qr-payment-img");
    const overlayEl = root.querySelector("#js-qr-refresh-overlay");
    const overlayMsgEl = root.querySelector("#js-qr-overlay-msg");
    const countdownEl = root.querySelector("#js-qr-countdown");
    const progressFillEl = root.querySelector("#js-qr-progress-fill");
    const providerHintEl = root.querySelector("#js-qr-provider-hint");
    const providerNameEl = root.querySelector("#js-qr-provider-name");
    const sessionRefEl = root.querySelector("#js-qr-session-ref");
    const sigPreviewEl = root.querySelector("#js-qr-sig-preview");
    const cycleNumEl = root.querySelector("#js-qr-cycle-num");
    const confirmBtnEl = root.querySelector("#js-qr-confirm-btn");
    const manualRefreshBtn = root.querySelector("#js-btn-refresh-qr");

    const updateTimerUI = () => {
      if (!countdownEl || !progressFillEl) return;
      const pct = Math.max(0, Math.min(100, (secondsLeft / LIMIT_SECONDS) * 100));
      const expiring = secondsLeft <= 10;
      countdownEl.textContent = `${secondsLeft}s`;
      countdownEl.classList.toggle("is-expiring", expiring);
      progressFillEl.style.width = `${pct}%`;
      progressFillEl.classList.toggle("is-expiring", expiring);
    };

    const triggerQrRefresh = async (reason) => {
      if (isRefreshing) return;
      isRefreshing = true;

      if (confirmBtnEl) confirmBtnEl.disabled = true;
      if (qrImgEl) qrImgEl.classList.add("is-refreshing");
      if (overlayMsgEl) {
        overlayMsgEl.textContent =
          reason === "expired"
            ? "Đã hết 60s — Đang cấp mã giao dịch ký số mới..."
            : "Đang tạo giao dịch ký số mới từ Backend...";
      }
      if (overlayEl) overlayEl.classList.add("is-visible");

      const nextRes = await HKStore.MySQL.createPaymentTransaction(order.id, activeProviderKey);
      if (nextRes && nextRes.ok && nextRes.data && nextRes.data.transaction) {
        activeTx = nextRes.data.transaction;
      }

      const cfg = QR_PAYMENT_CONFIG.providers[activeProviderKey];
      refreshCount = reason === "switch" ? 1 : refreshCount + 1;
      secondsLeft = LIMIT_SECONDS;

      if (qrImgEl) {
        qrImgEl.src = resolveQrImgSrc(cfg.qrImage);
        qrImgEl.alt = `Mã QR thanh toán ${cfg.shortName}`;
        qrImgEl.classList.remove("is-refreshing");
      }
      if (providerHintEl) providerHintEl.textContent = cfg.instruction;
      if (providerNameEl) providerNameEl.textContent = cfg.title;
      if (sessionRefEl) sessionRefEl.textContent = activeTx.txnRef;
      if (sigPreviewEl) {
        sigPreviewEl.textContent = `${activeTx.signatureAlgorithm || "HMAC"} · ${activeTx.signaturePreview || ""}`;
      }
      if (cycleNumEl) cycleNumEl.textContent = `#${refreshCount}`;

      updateTimerUI();
      if (overlayEl) overlayEl.classList.remove("is-visible");
      if (confirmBtnEl) confirmBtnEl.disabled = false;
      isRefreshing = false;
    };

    countdownTimer = setInterval(() => {
      if (!document.body.contains(root)) {
        cleanupTimers();
        return;
      }
      if (isRefreshing) return;
      secondsLeft -= 1;
      if (secondsLeft <= 0) {
        secondsLeft = 0;
        updateTimerUI();
        triggerQrRefresh("expired");
      } else {
        updateTimerUI();
      }
    }, 1000);

    if (manualRefreshBtn) {
      manualRefreshBtn.addEventListener("click", () => triggerQrRefresh("manual"));
    }

    root.querySelectorAll(".js-qr-provider-tab").forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        const nextProvider = tabBtn.getAttribute("data-provider");
        if (!nextProvider || nextProvider === activeProviderKey) return;
        activeProviderKey = nextProvider;

        root.querySelectorAll(".js-qr-provider-tab").forEach((b) => {
          const isMatch = b.getAttribute("data-provider") === activeProviderKey;
          b.classList.toggle("active", isMatch);
          b.setAttribute("aria-selected", isMatch ? "true" : "false");
        });
        triggerQrRefresh("switch");
      });
    });

    root.querySelectorAll(".js-gateway-action").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (isRefreshing) return;
        const action = btn.getAttribute("data-action");
        cleanupTimers();

        if (action === "later") {
          modal.close();
          UI.showToast("Đơn hàng đã được lưu ở trạng thái Chờ thanh toán.", "info");
          window.location.href = `order-detail.html?id=${encodeURIComponent(order.id)}`;
          return;
        }

        if (confirmBtnEl) {
          confirmBtnEl.disabled = true;
          confirmBtnEl.textContent = "ĐANG XÁC THỰC CHỮ KÝ IPN...";
        }

        const ipnRes = await HKStore.MySQL.confirmSandboxPayment(
          activeTx.txnRef,
          action === "success" ? "success" : "fail"
        );
        await HKStore.MySQL.hydrate(true);
        modal.close();

        if (action === "success" && ipnRes && ipnRes.ok && ipnRes.data && ipnRes.data.status === "ok") {
          UI.showToast(ipnRes.data.message || "Xác thực IPN thanh toán thành công!", "success");
          setTimeout(() => {
            window.location.href = `order-success.html?orderId=${encodeURIComponent(order.id)}`;
          }, 500);
        } else {
          UI.showToast(
            (ipnRes && ipnRes.data && ipnRes.data.message) ||
              "Giao dịch chưa thành công. Đơn hàng đang ở trạng thái Chờ thanh toán.",
            "error"
          );
          setTimeout(() => {
            window.location.href = `order-detail.html?id=${encodeURIComponent(order.id)}`;
          }, 700);
        }
      });
    });
  }

  async function executeCreateOrder(customerInfo, paymentMethod, paymentProvider = null) {
    isSubmitting = true;
    const submitBtn = document.getElementById("btn-submit-order");
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "ĐANG XỬ LÝ ĐƠN HÀNG...";
    }

    try {
      const res = await Orders.createOrderAsync({
        customerInfo,
        paymentMethod,
        paymentProvider,
        voucherCode: appliedVoucher ? appliedVoucher.code : null,
        idempotencyKey: checkoutIdempotencyKey
      });

      if (res.success) {
        UI.showToast(res.message || "Đặt hàng thành công!", "success");
        setTimeout(() => {
          window.location.href = `order-success.html?orderId=${encodeURIComponent(res.order.id)}`;
        }, 500);
      } else {
        UI.showToast(res.message, "error");
        isSubmitting = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "HOÀN TẤT ĐẶT HÀNG";
        }
      }
    } catch (err) {
      console.error("[Checkout] Lỗi khi tạo đơn hàng:", err);
      UI.showToast("Đã xảy ra lỗi trong quá trình tạo đơn hàng. Vui lòng thử lại!", "error");
      isSubmitting = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "HOÀN TẤT ĐẶT HÀNG";
      }
    }
  }

  document.addEventListener("DOMContentLoaded", initCheckoutPage);
})();
