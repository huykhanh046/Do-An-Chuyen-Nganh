/**
 * HK STORE - STREETWEAR MINIMALIST
 * Logic Trang Đăng nhập (Login Page)
 */
(function () {
  "use strict";

  const Storage = HKStore.Storage;
  const Auth = HKStore.Auth;
  const UI = HKStore.UI;

  async function initLoginPage() {
    if (HKStore.MySQL && HKStore.MySQL.ready) {
      await HKStore.MySQL.ready;
    }
    UI.initCommonUI();

    const safeReturnUrl = Auth.getSafeReturnUrl ? Auth.getSafeReturnUrl("") : Storage.getUrlParam("returnUrl") || "";

    // Nếu đã đăng nhập sẵn rồi thì chuyển trang luôn
    if (Auth.isLoggedIn()) {
      window.location.href = safeReturnUrl || (Auth.isAdmin() ? "admin.html" : "index.html");
      return;
    }

    // Bảo toàn returnUrl khi khách chuyển sang trang Đăng ký
    const regLink = document.getElementById("login-register-link");
    if (regLink && safeReturnUrl) {
      regLink.href = `register.html?returnUrl=${encodeURIComponent(safeReturnUrl)}`;
    }

    // Hiển thị thông báo ngữ cảnh rõ ràng nếu được chuyển hướng từ Thanh toán / Tài khoản
    const contextBanner = document.getElementById("login-context-banner");
    if (contextBanner && safeReturnUrl) {
      contextBanner.classList.remove("hidden");
      if (safeReturnUrl.indexOf("checkout.html") !== -1) {
        contextBanner.textContent =
          "Vui lòng đăng nhập để hoàn tất đặt hàng — toàn bộ sản phẩm trong giỏ hàng của bạn vẫn được giữ nguyên.";
      } else if (safeReturnUrl.indexOf("admin.html") !== -1) {
        contextBanner.textContent =
          "Khu vực Quản trị yêu cầu đăng nhập bằng tài khoản Quản trị viên (Admin).";
      } else {
        contextBanner.textContent = "Vui lòng đăng nhập để tiếp tục truy cập trang yêu cầu.";
      }
    }

    setupLoginForm(safeReturnUrl);
    setupPasswordToggle();
    setupRememberMe();
    setupForgotPassword();
  }

  const REMEMBER_EMAIL_KEY = "hkstore_v1_remembered_email";

  function setupPasswordToggle() {
    const toggleBtn = document.getElementById("btn-toggle-login-password");
    const passInput = document.getElementById("login-password");
    if (!toggleBtn || !passInput) return;

    const eyeOpen = toggleBtn.querySelector(".js-eye-open");
    const eyeClosed = toggleBtn.querySelector(".js-eye-closed");

    toggleBtn.addEventListener("click", () => {
      const isHidden = passInput.type === "password";
      passInput.type = isHidden ? "text" : "password";
      if (eyeOpen) eyeOpen.classList.toggle("hidden", isHidden);
      if (eyeClosed) eyeClosed.classList.toggle("hidden", !isHidden);
      toggleBtn.setAttribute("aria-label", isHidden ? "Ẩn mật khẩu" : "Hiện mật khẩu");
    });
  }

  function setupRememberMe() {
    const emailEl = document.getElementById("login-email");
    const rememberEl = document.getElementById("login-remember");
    if (!emailEl || !rememberEl) return;

    try {
      const savedEmail = localStorage.getItem(REMEMBER_EMAIL_KEY);
      if (savedEmail) {
        emailEl.value = savedEmail;
        rememberEl.checked = true;
      }
    } catch (e) {}
  }

  function setupForgotPassword() {
    const forgotBtn = document.getElementById("btn-forgot-password");
    if (!forgotBtn) return;

    forgotBtn.addEventListener("click", () => {
      const loginEmailEl = document.getElementById("login-email");
      const prefillEmail = loginEmailEl ? loginEmailEl.value.trim() : "";

      let countdownTimer = null;
      let targetEmail = prefillEmail;

      const clearTimer = () => {
        if (countdownTimer) {
          clearInterval(countdownTimer);
          countdownTimer = null;
        }
      };

      const modalHtml = `
        <div id="fp-modal-wrap" style="font-size: 0.9rem; line-height: 1.55;">
          <!-- Bước 1: Nhập Email nhận mã xác minh -->
          <div id="fp-step-1">
            <p class="text-muted" style="font-size: 0.85rem; margin-bottom: 14px;">
              Nhập địa chỉ Gmail bạn đã dùng để đăng ký tài khoản HK Store. Hệ thống sẽ gửi mã xác minh 6 chữ số về hộp thư của bạn.
            </p>
            <div class="form-group">
              <label class="form-label" for="fp-email-input">Địa chỉ Email đã đăng ký <span class="required">*</span></label>
              <input type="email" id="fp-email-input" class="form-control" value="${Storage.escapeHTML(prefillEmail)}" autocomplete="email" />
            </div>
            <div id="fp-step1-error" class="field-error-msg" style="display: none; margin-bottom: 10px;"></div>
            <button type="button" id="fp-btn-send-otp" class="btn btn-primary btn-block" style="margin-top: 8px;">
              GỬI MÃ XÁC MINH VỀ GMAIL
            </button>
          </div>

          <!-- Bước 2: Nhập mã OTP & Đặt mật khẩu mới -->
          <div id="fp-step-2" style="display: none;">
            <div style="background: var(--color-bg); border: 1px solid var(--color-border); border-radius: 4px; padding: 10px 12px; margin-bottom: 14px; font-size: 0.83rem;">
              Mã xác minh 6 số đã được gửi tới <strong id="fp-display-email"></strong>.
              <div style="margin-top: 4px; display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                <span class="text-muted">Hiệu lực còn: <strong id="fp-timer" class="tabular-nums">05:00</strong></span>
                <button type="button" id="fp-btn-resend" style="font-size: 0.78rem; font-weight: 700; text-decoration: underline; color: var(--color-primary);" disabled>
                  Gửi lại mã
                </button>
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="fp-otp-input">Mã xác minh 6 chữ số <span class="required">*</span></label>
              <input
                type="text"
                id="fp-otp-input"
                class="form-control tabular-nums"
                inputmode="numeric"
                maxlength="6"
                autocomplete="one-time-code"
                style="letter-spacing: 0.35em; font-weight: 800; font-size: 1.1rem; text-align: center;"
              />
            </div>

            <div class="form-group">
              <label class="form-label" for="fp-new-password">Mật khẩu mới (tối thiểu 8 ký tự) <span class="required">*</span></label>
              <input type="password" id="fp-new-password" class="form-control" autocomplete="new-password" />
            </div>

            <div class="form-group">
              <label class="form-label" for="fp-confirm-password">Xác nhận mật khẩu mới <span class="required">*</span></label>
              <input type="password" id="fp-confirm-password" class="form-control" autocomplete="new-password" />
            </div>

            <div id="fp-step2-error" class="field-error-msg" style="display: none; margin-bottom: 10px;"></div>

            <div style="display: flex; gap: 8px; margin-top: 10px;">
              <button type="button" id="fp-btn-back" class="btn btn-secondary btn-sm">Quay lại</button>
              <button type="button" id="fp-btn-confirm-reset" class="btn btn-primary" style="flex: 1;">
                XÁC NHẬN ĐẶT LẠI MẬT KHẨU
              </button>
            </div>
          </div>
        </div>
      `;

      const modal = UI.showModal({
        title: "QUÊN MẬT KHẨU",
        content: modalHtml,
        showFooter: false,
        onCancel: clearTimer
      });

      const root = modal.element;
      if (!root) return;

      const step1El = root.querySelector("#fp-step-1");
      const step2El = root.querySelector("#fp-step-2");
      const emailInput = root.querySelector("#fp-email-input");
      const step1Err = root.querySelector("#fp-step1-error");
      const sendBtn = root.querySelector("#fp-btn-send-otp");

      const displayEmailEl = root.querySelector("#fp-display-email");
      const timerEl = root.querySelector("#fp-timer");
      const resendBtn = root.querySelector("#fp-btn-resend");
      const otpInput = root.querySelector("#fp-otp-input");
      const newPassInput = root.querySelector("#fp-new-password");
      const confirmPassInput = root.querySelector("#fp-confirm-password");
      const step2Err = root.querySelector("#fp-step2-error");
      const backBtn = root.querySelector("#fp-btn-back");
      const confirmBtn = root.querySelector("#fp-btn-confirm-reset");

      const showErr = (el, msg) => {
        if (!el) return;
        el.textContent = msg || "";
        el.style.display = msg ? "block" : "none";
      };

      const startCountdown = (minutes) => {
        clearTimer();
        let secs = Math.max(60, Math.round((Number(minutes) || 5) * 60));
        if (resendBtn) resendBtn.disabled = true;

        const renderTick = () => {
          const m = String(Math.floor(secs / 60)).padStart(2, "0");
          const s = String(secs % 60).padStart(2, "0");
          if (timerEl) timerEl.textContent = `${m}:${s}`;
        };
        renderTick();

        countdownTimer = setInterval(() => {
          if (!document.body.contains(root)) {
            clearTimer();
            return;
          }
          secs -= 1;
          if (secs <= 0) {
            clearTimer();
            if (timerEl) timerEl.textContent = "00:00 (Hết hạn)";
            if (resendBtn) resendBtn.disabled = false;
          } else {
            renderTick();
            if (secs <= (Number(minutes) || 5) * 60 - 30 && resendBtn) {
              resendBtn.disabled = false;
            }
          }
        }, 1000);
      };

      const requestOtp = async (triggerBtn, defaultLabel) => {
        showErr(step1Err, "");
        showErr(step2Err, "");

        const val = (emailInput ? emailInput.value : targetEmail).trim();
        if (!val || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
          showErr(step1Err, "Vui lòng nhập địa chỉ Gmail hợp lệ.");
          if (emailInput) emailInput.focus();
          return;
        }

        targetEmail = val.toLowerCase();
        if (triggerBtn) {
          triggerBtn.disabled = true;
          triggerBtn.textContent = "ĐANG GỬI MÃ VỀ GMAIL...";
        }

        const res = await Auth.requestPasswordResetAsync(targetEmail);

        if (triggerBtn) {
          triggerBtn.disabled = false;
          triggerBtn.textContent = defaultLabel;
        }

        if (!res.success) {
          const errTarget = step2El.style.display === "block" ? step2Err : step1Err;
          showErr(errTarget, res.message);
          UI.showToast(res.message, "error");
          return;
        }

        UI.showToast(res.message, "success", 5000);
        if (displayEmailEl) displayEmailEl.textContent = targetEmail;
        if (step1El) step1El.style.display = "none";
        if (step2El) step2El.style.display = "block";
        startCountdown(res.expiresInMinutes || 5);
        if (otpInput) {
          otpInput.value = "";
          setTimeout(() => otpInput.focus(), 100);
        }
      };

      if (sendBtn) {
        sendBtn.addEventListener("click", () => requestOtp(sendBtn, "GỬI MÃ XÁC MINH VỀ GMAIL"));
      }
      if (emailInput) {
        emailInput.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            requestOtp(sendBtn, "GỬI MÃ XÁC MINH VỀ GMAIL");
          }
        });
      }
      if (resendBtn) {
        resendBtn.addEventListener("click", () => requestOtp(resendBtn, "Gửi lại mã"));
      }
      if (backBtn) {
        backBtn.addEventListener("click", () => {
          clearTimer();
          showErr(step2Err, "");
          if (step2El) step2El.style.display = "none";
          if (step1El) step1El.style.display = "block";
        });
      }
      if (otpInput) {
        otpInput.addEventListener("input", () => {
          otpInput.value = otpInput.value.replace(/\D/g, "").slice(0, 6);
        });
      }

      if (confirmBtn) {
        confirmBtn.addEventListener("click", async () => {
          showErr(step2Err, "");
          const otp = otpInput ? otpInput.value.trim() : "";
          const newPassword = newPassInput ? newPassInput.value : "";
          const confirmPassword = confirmPassInput ? confirmPassInput.value : "";

          if (!/^\d{6}$/.test(otp)) {
            showErr(step2Err, "Vui lòng nhập đủ 6 chữ số mã xác minh đã gửi về Gmail.");
            if (otpInput) otpInput.focus();
            return;
          }
          if (newPassword.length < 8) {
            showErr(step2Err, "Mật khẩu mới phải có tối thiểu 8 ký tự.");
            if (newPassInput) newPassInput.focus();
            return;
          }
          if (newPassword !== confirmPassword) {
            showErr(step2Err, "Mật khẩu xác nhận không khớp.");
            if (confirmPassInput) confirmPassInput.focus();
            return;
          }

          confirmBtn.disabled = true;
          confirmBtn.textContent = "ĐANG CẬP NHẬT MẬT KHẨU...";

          const res = await Auth.resetPasswordAsync({
            email: targetEmail,
            otp,
            newPassword
          });

          confirmBtn.disabled = false;
          confirmBtn.textContent = "XÁC NHẬN ĐẶT LẠI MẬT KHẨU";

          if (!res.success) {
            showErr(step2Err, res.message);
            UI.showToast(res.message, "error");
            return;
          }

          clearTimer();
          modal.close();
          if (loginEmailEl) loginEmailEl.value = targetEmail;
          const loginPassEl = document.getElementById("login-password");
          if (loginPassEl) {
            loginPassEl.value = "";
            loginPassEl.focus();
          }
          UI.showToast(res.message || "Đặt lại mật khẩu thành công! Vui lòng đăng nhập lại.", "success", 5000);
        });
      }
    });
  }

  function setupLoginForm(returnUrl) {
    const form = document.getElementById("login-form");
    if (!form) return;

    form.addEventListener("submit", async (e) => {
      e.preventDefault();

      const emailEl = document.getElementById("login-email");
      const passEl = document.getElementById("login-password");
      const email = emailEl ? emailEl.value.trim() : "";
      const password = passEl ? passEl.value : "";

      [emailEl, passEl].forEach((el) => UI.clearFieldError && UI.clearFieldError(el));

      let firstInvalid = null;
      if (!email) {
        UI.setFieldError(emailEl, "Vui lòng nhập địa chỉ email của bạn.");
        firstInvalid = firstInvalid || emailEl;
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        UI.setFieldError(emailEl, "Định dạng email chưa hợp lệ (ví dụ: ten@email.com).");
        firstInvalid = firstInvalid || emailEl;
      }
      if (!password) {
        UI.setFieldError(passEl, "Vui lòng nhập mật khẩu đăng nhập.");
        firstInvalid = firstInvalid || passEl;
      }

      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
      }
      const res = Auth.loginAsync ? await Auth.loginAsync(email, password) : Auth.login(email, password);
      if (submitBtn) {
        submitBtn.disabled = false;
      }

      if (res.success) {
        const rememberEl = document.getElementById("login-remember");
        try {
          if (rememberEl && rememberEl.checked) {
            localStorage.setItem(REMEMBER_EMAIL_KEY, email);
          } else {
            localStorage.removeItem(REMEMBER_EMAIL_KEY);
          }
        } catch (err) {}

        UI.showToast(`Xin chào ${res.user.fullName}!`, "success");
        setTimeout(() => {
          if (returnUrl) {
            window.location.href = returnUrl;
          } else if (res.user.role === "admin") {
            window.location.href = "admin.html";
          } else {
            window.location.href = "index.html";
          }
        }, 400);
      } else {
        UI.setFieldError(passEl, res.message);
        UI.showToast(res.message, "error");
      }
    });
  }

  document.addEventListener("DOMContentLoaded", initLoginPage);
})();
