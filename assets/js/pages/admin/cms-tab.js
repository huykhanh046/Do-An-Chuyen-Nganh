/**
 * HK STORE - ADMIN MODULE: CMS BANNERS & LOOKBOOK TAB
 * Quản lý Hero Banner, Lookbook và thanh Promo Bar.
 */
(function () {
  "use strict";

  window.HKStore = window.HKStore || {};
  window.HKStore.AdminModules = window.HKStore.AdminModules || {};

  const POSITION_LABELS = {
    hero_banner: "Hero Banner (Đầu trang)",
    lookbook: "Lookbook (Phối đồ)",
    promo_bar: "Thanh thông báo (Promo Bar)"
  };

  let cmsEventsBound = false;

  async function render() {
    const CMS = HKStore.CMS;
    if (!CMS) return;

    if (!cmsEventsBound) {
      cmsEventsBound = true;
      const addBannerBtn = document.getElementById("btn-cms-add-banner");
      if (addBannerBtn) addBannerBtn.addEventListener("click", () => openModal(null));
    }

    renderCmsTables();
    const synced = await CMS.refreshFromServer(true);
    if (synced && HKStore.Admin && HKStore.Admin.getCurrentTab() === "cms") {
      renderCmsTables();
    }
  }

  function renderCmsTables() {
    const Storage = HKStore.Storage;
    const UI = HKStore.UI;
    const CMS = HKStore.CMS;
    if (!CMS) return;

    const bannerTbody = document.getElementById("tbody-cms-banners");
    if (!bannerTbody) return;

    const banners = CMS.getBanners(false);
    if (!banners.length) {
      bannerTbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding:20px;">Chưa có Banner nào.</td></tr>`;
      return;
    }

    bannerTbody.innerHTML = banners
      .map(
        (b) => `
        <tr>
          <td>
            ${
              b.imageUrl
                ? `<img src="${Storage.escapeHTML(b.imageUrl)}" alt="" style="width:76px; height:46px; object-fit:cover; border-radius:6px; border:1px solid #e2e8f0;" onerror="this.onerror=null;this.src='assets/images/error-404.svg'" />`
                : `<span class="text-muted" style="font-size:0.75rem;">(Văn bản)</span>`
            }
          </td>
          <td><span class="badge" style="background:#f1f5f9; color:#0f172a;">${Storage.escapeHTML(POSITION_LABELS[b.position] || b.position)}</span></td>
          <td>
            <div style="font-weight:700;">${Storage.escapeHTML(b.title)}</div>
            <div style="font-size:0.76rem; color:var(--color-muted);">${Storage.escapeHTML(b.linkUrl || "products.html")}</div>
          </td>
          <td>${Number(b.sortOrder || 0)}</td>
          <td>
            <button type="button" class="btn btn-sm js-cms-toggle-banner" data-id="${Storage.escapeHTML(b.id)}" style="padding:4px 10px; font-size:0.74rem; background:${b.isActive ? "#dcfce7" : "#f1f5f9"}; color:${b.isActive ? "#166534" : "#64748b"}; border:1px solid ${b.isActive ? "#86efac" : "#cbd5e1"};">
              ${b.isActive ? "Đang bật" : "Đang ẩn"}
            </button>
          </td>
          <td>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn btn-secondary btn-sm js-cms-edit-banner" data-id="${Storage.escapeHTML(b.id)}">Sửa</button>
              <button type="button" class="btn btn-danger btn-sm js-cms-del-banner" data-id="${Storage.escapeHTML(b.id)}">Xóa</button>
            </div>
          </td>
        </tr>`
      )
      .join("");

    bannerTbody.querySelectorAll(".js-cms-toggle-banner").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-id");
        const target = CMS.getBanners(false).find((x) => String(x.id) === String(id));
        if (!target) return;
        const res = await CMS.saveBannerAsync({ ...target, isActive: !target.isActive });
        UI.showToast(
          res.success ? "Đã cập nhật trạng thái Banner!" : res.message || "Lỗi cập nhật",
          res.success ? "success" : "error"
        );
        renderCmsTables();
      });
    });

    bannerTbody.querySelectorAll(".js-cms-edit-banner").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const target = CMS.getBanners(false).find((x) => String(x.id) === String(id));
        if (target) openModal(target);
      });
    });

    bannerTbody.querySelectorAll(".js-cms-del-banner").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        UI.showConfirm("Bạn có chắc chắn muốn xóa Banner này?", async () => {
          const res = await CMS.deleteBannerAsync(id);
          UI.showToast(
            res.success ? "Đã xóa Banner!" : res.message || "Lỗi xóa",
            res.success ? "success" : "error"
          );
          renderCmsTables();
        });
      });
    });
  }

  function openModal(banner) {
    const Storage = HKStore.Storage;
    const UI = HKStore.UI;
    const CMS = HKStore.CMS;

    const isEdit = Boolean(banner);
    const b = banner || {
      position: "hero_banner",
      title: "",
      subtitle: "",
      imageUrl: "",
      linkUrl: "products.html",
      ctaText: "Khám phá ngay",
      isActive: true,
      sortOrder: 1
    };

    const modalHtml = `
      <form id="cms-banner-form" style="display:flex; flex-direction:column; gap:12px;">
        <div style="display:grid; grid-template-columns:1fr 120px; gap:10px;">
          <div>
            <label class="form-label">Vị trí hiển thị *</label>
            <select id="cms-b-position" class="form-control">
              <option value="hero_banner" ${b.position === "hero_banner" ? "selected" : ""}>Hero Banner (Đầu trang)</option>
              <option value="lookbook" ${b.position === "lookbook" ? "selected" : ""}>Lookbook (Phối đồ)</option>
              <option value="promo_bar" ${b.position === "promo_bar" ? "selected" : ""}>Thanh thông báo (Promo Bar)</option>
            </select>
          </div>
          <div>
            <label class="form-label">Thứ tự</label>
            <input type="number" id="cms-b-order" class="form-control" value="${Number(b.sortOrder || 0)}" />
          </div>
        </div>
        <div>
          <label class="form-label">Tiêu đề Banner / Chiến dịch *</label>
          <input type="text" id="cms-b-title" class="form-control" value="${Storage.escapeHTML(b.title)}" required placeholder="VD: SALE CUỐI NĂM GIẢM ĐẾN 40%" />
        </div>
        <div>
          <label class="form-label">Mô tả ngắn (hiện ở Lookbook hoặc Promo Bar)</label>
          <textarea id="cms-b-subtitle" class="form-control" rows="2" placeholder="Mô tả chiến dịch hoặc bản phối...">${Storage.escapeHTML(b.subtitle || "")}</textarea>
        </div>
        <div>
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap;">
            <label class="form-label" style="margin-bottom:0;">Hình ảnh Banner / Lookbook</label>
            <div>
              <input type="file" id="cms-b-file-input" accept="image/*" style="display:none;" />
              <button type="button" class="btn btn-primary btn-sm" id="btn-cms-b-upload" style="padding:5px 12px; font-size:0.78rem;">
                📤 Tải ảnh từ máy tính
              </button>
            </div>
          </div>

          <div
            id="cms-b-dropzone"
            style="border:1.5px dashed var(--color-border-dark); background:#FAFAFA; border-radius:8px; padding:10px; text-align:center; cursor:pointer; margin-bottom:8px;"
          >
            <div id="cms-b-preview-wrap" style="margin-bottom:6px; ${b.imageUrl ? "" : "display:none;"}">
              <img
                id="cms-b-preview-img"
                src="${Storage.escapeHTML(b.imageUrl || "")}"
                alt="Xem trước Banner"
                style="max-height:140px; max-width:100%; object-fit:cover; border-radius:6px; border:1px solid #e2e8f0;"
                onerror="this.style.display='none'"
              />
            </div>
            <div style="font-size:0.82rem; font-weight:600; color:var(--color-primary);">
              Bấm vào đây để chọn ảnh từ máy tính hoặc Kéo &amp; Thả ảnh vào khung
            </div>
            <div id="cms-b-upload-status" class="text-muted" style="font-size:0.74rem; margin-top:2px;">
              Hỗ trợ JPG, PNG, WEBP, AVIF • Tự động tối ưu HD &amp; lưu trực tiếp vào MySQL (không bao giờ hết hạn)
            </div>
          </div>

          <label class="form-label" style="font-size:0.75rem; color:var(--color-muted); margin-bottom:4px;">
            Hoặc nhập đường dẫn ảnh (URL / đường dẫn nội bộ):
          </label>
          <input type="text" id="cms-b-image" class="form-control" value="${Storage.escapeHTML(b.imageUrl || "")}" placeholder="Tự động điền khi tải ảnh từ máy tính hoặc dán URL..." />
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div>
            <label class="form-label">Đường dẫn đích khi bấm vào</label>
            <input type="text" id="cms-b-link" class="form-control" value="${Storage.escapeHTML(b.linkUrl || "products.html")}" placeholder="products.html" />
          </div>
          <div>
            <label class="form-label">Chữ nút hành động (CTA)</label>
            <input type="text" id="cms-b-cta" class="form-control" value="${Storage.escapeHTML(b.ctaText || "")}" placeholder="Khám phá ngay" />
          </div>
        </div>
        <label style="display:flex; align-items:center; gap:8px; font-size:0.86rem; font-weight:600; cursor:pointer;">
          <input type="checkbox" id="cms-b-active" ${b.isActive !== false ? "checked" : ""} />
          Kích hoạt hiển thị ngay trên website
        </label>
      </form>
    `;

    const modal = UI.showModal({
      title: isEdit ? "Chỉnh sửa Banner CMS" : "Thêm Banner CMS mới",
      content: modalHtml,
      confirmText: isEdit ? "Lưu thay đổi" : "Tạo Banner",
      onConfirm: async () => {
        const title = document.getElementById("cms-b-title").value.trim();
        const position = document.getElementById("cms-b-position").value;
        const imageUrl = document.getElementById("cms-b-image").value.trim();
        if (!title) {
          UI.showToast("Vui lòng nhập tiêu đề Banner!", "error");
          return false;
        }
        if (position !== "promo_bar" && !imageUrl) {
          UI.showToast("Vui lòng nhập URL ảnh Banner!", "error");
          return false;
        }
        const payload = {
          ...(isEdit ? { id: b.id } : {}),
          position,
          title,
          subtitle: document.getElementById("cms-b-subtitle").value.trim(),
          imageUrl,
          linkUrl: document.getElementById("cms-b-link").value.trim() || "products.html",
          ctaText: document.getElementById("cms-b-cta").value.trim(),
          sortOrder: parseInt(document.getElementById("cms-b-order").value, 10) || 0,
          isActive: document.getElementById("cms-b-active").checked
        };
        const res = await CMS.saveBannerAsync(payload);
        UI.showToast(
          res.success ? "Đã lưu Banner lên MySQL thành công!" : res.message || "Lỗi lưu Banner",
          res.success ? "success" : "error"
        );
        if (res.success) {
          modal.close();
          renderCmsTables();
        }
      }
    });

    const bFileInput = document.getElementById("cms-b-file-input");
    const bUploadBtn = document.getElementById("btn-cms-b-upload");
    const bDropzone = document.getElementById("cms-b-dropzone");
    const bImageInput = document.getElementById("cms-b-image");
    const bPreviewWrap = document.getElementById("cms-b-preview-wrap");
    const bPreviewImg = document.getElementById("cms-b-preview-img");
    const bStatusEl = document.getElementById("cms-b-upload-status");

    function updateBannerPreview(src) {
      if (!bPreviewWrap || !bPreviewImg) return;
      if (src) {
        bPreviewImg.src = src;
        bPreviewImg.style.display = "inline-block";
        bPreviewWrap.style.display = "block";
      } else {
        bPreviewWrap.style.display = "none";
      }
    }

    function compressBannerFile(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh."));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error("Tệp ảnh không hợp lệ."));
          img.onload = () => {
            const pos = (document.getElementById("cms-b-position") || {}).value || "hero_banner";
            const maxW = pos === "hero_banner" ? 1920 : 1280;
            const maxH = pos === "hero_banner" ? 1080 : 1600;
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            const ratio = Math.min(1, maxW / w, maxH / h);
            w = Math.max(1, Math.round(w * ratio));
            h = Math.max(1, Math.round(h * ratio));

            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(img, 0, 0, w, h);

            let dataUrl = "";
            try {
              dataUrl = canvas.toDataURL("image/webp", 0.84);
            } catch (e) {}
            if (!dataUrl || !dataUrl.startsWith("data:image/webp")) {
              dataUrl = canvas.toDataURL("image/jpeg", 0.85);
            }
            resolve({ dataUrl, width: w, height: h });
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
    }

    async function handleBannerFile(file) {
      if (!file) return;
      if (!file.type || !file.type.startsWith("image/")) {
        UI.showToast("Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WEBP, AVIF).", "error");
        return;
      }
      if (bStatusEl) bStatusEl.textContent = "Đang nén & tối ưu ảnh HD...";
      try {
        const { dataUrl, width, height } = await compressBannerFile(file);
        if (bImageInput) bImageInput.value = dataUrl;
        updateBannerPreview(dataUrl);
        const kb = Math.round((dataUrl.length * 3) / 4 / 1024);
        if (bStatusEl) {
          bStatusEl.textContent = `✓ Đã tải ảnh từ máy tính (${width}×${height}px · ~${kb} KB). Nhấn Lưu để áp dụng ngay!`;
        }
        UI.showToast("Đã tải ảnh từ máy tính thành công!", "success");
      } catch (err) {
        if (bStatusEl) bStatusEl.textContent = "Không thể xử lý ảnh. Vui lòng thử lại ảnh khác.";
        UI.showToast(err.message || "Lỗi xử lý ảnh.", "error");
      }
    }

    if (bUploadBtn && bFileInput) {
      bUploadBtn.addEventListener("click", () => bFileInput.click());
    }
    if (bDropzone && bFileInput) {
      bDropzone.addEventListener("click", () => bFileInput.click());
      bDropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        bDropzone.style.borderColor = "#111111";
        bDropzone.style.background = "#F1F5F9";
      });
      bDropzone.addEventListener("dragleave", () => {
        bDropzone.style.borderColor = "var(--color-border-dark)";
        bDropzone.style.background = "#FAFAFA";
      });
      bDropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        bDropzone.style.borderColor = "var(--color-border-dark)";
        bDropzone.style.background = "#FAFAFA";
        const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) handleBannerFile(file);
      });
    }
    if (bFileInput) {
      bFileInput.addEventListener("change", () => {
        const file = bFileInput.files && bFileInput.files[0];
        if (file) handleBannerFile(file);
        bFileInput.value = "";
      });
    }
    if (bImageInput) {
      bImageInput.addEventListener("input", () => updateBannerPreview(bImageInput.value.trim()));
    }
  }

  window.HKStore.AdminModules.CMS = { render, openModal };
})();
