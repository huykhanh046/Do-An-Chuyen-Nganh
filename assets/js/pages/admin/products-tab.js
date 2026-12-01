/**
 * HK STORE - ADMIN MODULE: PRODUCTS & COLLECTIONS TAB
 * Quản lý sản phẩm, biến thể tồn kho và ảnh 5 bộ sưu tập trang chủ.
 */
(function () {
  "use strict";

  window.HKStore = window.HKStore || {};
  window.HKStore.AdminModules = window.HKStore.AdminModules || {};

  const DEFAULT_COLLECTIONS_META = [
    {
      slug: "ao-thun",
      label: "ÁO THUN",
      defaultImage: "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=900&q=85"
    },
    {
      slug: "hoodie-sweater",
      label: "HOODIE & SWEATER",
      defaultImage: "https://images.unsplash.com/photo-1556821840-3a63f95609a7?w=900&q=85"
    },
    {
      slug: "quan",
      label: "QUẦN CARGO & DENIM",
      defaultImage: "https://images.unsplash.com/photo-1542272604-787c3835535d?w=900&q=85"
    },
    {
      slug: "ao-khoac",
      label: "ÁO KHOÁC",
      defaultImage: "https://images.unsplash.com/photo-1591047139829-d91aecb6caea?w=900&q=85"
    },
    {
      slug: "phu-kien",
      label: "PHỤ KIỆN",
      defaultImage: "https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=900&q=85"
    }
  ];

  function compressCollectionImageFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Tệp ảnh không hợp lệ."));
        img.onload = () => {
          const maxW = 900;
          const maxH = 1125;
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
          resolve(dataUrl);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function renderCollectionsMediaCard() {
    const Storage = HKStore.Storage;
    const UI = HKStore.UI;
    const grid = document.getElementById("admin-collections-media-grid");
    if (!grid) return;

    const storedCats = Storage.get("hkstore_v1_categories", []);
    const catMap = {};
    if (Array.isArray(storedCats)) {
      storedCats.forEach((c) => {
        if (c && c.slug) catMap[c.slug] = c;
      });
    }

    grid.innerHTML = DEFAULT_COLLECTIONS_META.map((col) => {
      const saved = catMap[col.slug];
      const imgSrc = (saved && saved.imageUrl) || col.defaultImage;
      return `
        <div style="border: 1px solid var(--color-border); border-radius: 8px; padding: 8px 10px; background: #fff; display: flex; align-items: center; gap: 10px; min-width: 0;">
          <img
            src="${Storage.escapeHTML(imgSrc)}"
            alt="${Storage.escapeHTML(col.label)}"
            style="width: 46px; height: 58px; object-fit: cover; border-radius: 6px; border: 1px solid #e5e7eb; flex-shrink: 0; display: block;"
            onerror="this.onerror=null;this.src='assets/images/error-404.svg'"
          />
          <div style="min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 5px;">
            <div style="font-size: 0.74rem; font-weight: 600; color: var(--color-primary); line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${Storage.escapeHTML(col.label)}">${Storage.escapeHTML(col.label)}</div>
            <div>
              <input type="file" class="js-col-file-input" data-slug="${Storage.escapeHTML(col.slug)}" accept="image/*" style="display: none;" />
              <button
                type="button"
                class="btn btn-primary btn-sm js-col-upload-btn"
                data-slug="${Storage.escapeHTML(col.slug)}"
                style="padding: 4px 8px; font-size: 0.7rem;"
              >
                📤 Đổi ảnh
              </button>
            </div>
          </div>
        </div>
      `;
    }).join("");

    grid.querySelectorAll(".js-col-upload-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slug = btn.getAttribute("data-slug");
        const input = grid.querySelector(`.js-col-file-input[data-slug="${slug}"]`);
        if (input) input.click();
      });
    });

    grid.querySelectorAll(".js-col-file-input").forEach((input) => {
      input.addEventListener("change", async () => {
        const slug = input.getAttribute("data-slug");
        const file = input.files && input.files[0];
        input.value = "";
        if (!file || !slug) return;
        if (!file.type || !file.type.startsWith("image/")) {
          UI.showToast("Vui lòng chọn tệp hình ảnh hợp lệ (JPG, PNG, WEBP, AVIF).", "error");
          return;
        }

        const btn = grid.querySelector(`.js-col-upload-btn[data-slug="${slug}"]`);
        if (btn) {
          btn.disabled = true;
          btn.textContent = "Đang lưu...";
        }

        try {
          const dataUrl = await compressCollectionImageFile(file);

          if (!HKStore.MySQL || typeof HKStore.MySQL.updateCategoryImage !== "function") {
            throw new Error("Không thể kết nối máy chủ Backend MySQL để lưu ảnh Bộ sưu tập.");
          }

          const res = await HKStore.MySQL.updateCategoryImage(slug, dataUrl);
          if (!res || res.networkError) {
            throw new Error(
              "Mất kết nối tới máy chủ Backend MySQL. Không thể lưu ảnh Bộ sưu tập để tránh sai lệch dữ liệu."
            );
          }
          if (!res.ok) {
            throw new Error((res.data && res.data.message) || "Không thể lưu ảnh Bộ sưu tập.");
          }

          // Chỉ cập nhật bộ nhớ đệm đọc sau khi Backend MySQL xác nhận thành công
          const list = Array.isArray(Storage.get("hkstore_v1_categories", []))
            ? Storage.get("hkstore_v1_categories", [])
            : [];
          const idx = list.findIndex((c) => c && c.slug === slug);
          if (idx !== -1) {
            list[idx] = { ...list[idx], imageUrl: dataUrl };
          } else {
            const meta = DEFAULT_COLLECTIONS_META.find((m) => m.slug === slug);
            list.push({ id: slug, slug, name: (meta && meta.label) || slug, imageUrl: dataUrl });
          }
          Storage.setRaw("hkstore_v1_categories", list);
          try {
            sessionStorage.removeItem("hkstore_v1_last_sync_at");
          } catch (e) {}

          UI.showToast("Đã lưu ảnh Bộ sưu tập lên MySQL thành công!", "success");
          renderCollectionsMediaCard();
        } catch (err) {
          UI.showToast(err.message || "Lỗi xử lý ảnh.", "error");
          if (btn) {
            btn.disabled = false;
            btn.textContent = "📤 Đổi ảnh";
          }
        }
      });
    });
  }

  function render() {
    const Storage = HKStore.Storage;
    const Products = HKStore.Products;
    const UI = HKStore.UI;

    renderCollectionsMediaCard();
    if (HKStore.MySQL && typeof HKStore.MySQL.fetchCategories === "function") {
      HKStore.MySQL.fetchCategories().then((res) => {
        if (res && res.ok && Array.isArray(res.data.categories)) {
          Storage.setRaw("hkstore_v1_categories", res.data.categories);
          if (HKStore.Admin && HKStore.Admin.getCurrentTab() === "products") {
            renderCollectionsMediaCard();
          }
        }
      });
    }

    const allStored = Storage.get(Storage.KEYS.PRODUCTS, []);
    const cleanList = allStored.filter((p) => p.status !== "archived");
    if (cleanList.length !== allStored.length) {
      Storage.set(Storage.KEYS.PRODUCTS, cleanList);
    }

    const list = cleanList;
    const tbody = document.getElementById("tbody-products-list");
    const searchInput = document.getElementById("admin-prod-search");
    const catSelect = document.getElementById("admin-prod-cat-filter");

    function filterAndRender() {
      const q = searchInput ? Storage.normalizeText(searchInput.value) : "";
      const cat = catSelect ? catSelect.value : "all";

      let filtered = list;

      if (q) {
        filtered = filtered.filter(
          (p) =>
            Storage.normalizeText(p.name).includes(q) ||
            (p.variants || []).some((v) => Storage.normalizeText(v.sku).includes(q))
        );
      }

      if (cat !== "all") {
        filtered = filtered.filter((p) => p.category === cat);
      }

      if (!tbody) return;

      if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted">Không tìm thấy sản phẩm nào.</td></tr>`;
        return;
      }

      tbody.innerHTML = filtered
        .map((p) => {
          const totalStock = (p.variants || []).reduce((sum, v) => sum + (Number(v.stock) || 0), 0);
          const isArchived = p.status === "archived";

          return `
          <tr style="${isArchived ? "opacity: 0.6; background-color: #F9F9F9;" : ""}">
            <td>
              <div style="display: flex; gap: 8px; align-items: center;">
                <img src="${(p.images && p.images[0]) || "assets/images/error-404.svg"}" alt="" style="width: 40px; aspect-ratio: 3/4; object-fit: cover; border-radius: 2px;" onerror="this.onerror=null;this.src='assets/images/error-404.svg'" />
                <div>
                  <strong>${Storage.escapeHTML(p.name)}</strong>
                  <div><small class="text-muted">ID: ${p.id}</small></div>
                </div>
              </div>
            </td>
            <td>${Storage.escapeHTML(p.categoryName)}</td>
            <td class="font-bold">${Storage.formatCurrency(p.price)}</td>
            <td>${(p.variants || []).length} biến thể</td>
            <td>
              <strong>${totalStock}</strong> cái
              ${totalStock === 0 ? '<span class="badge" style="background:#000; color:#fff; margin-left: 4px;">Hết</span>' : ""}
            </td>
            <td>
              ${
                isArchived
                  ? '<span class="badge" style="background: #9E9E9E; color: #fff;">Lưu trữ</span>'
                  : '<span class="badge" style="background: #2E7D32; color: #fff;">Đang bán</span>'
              }
            </td>
            <td>
              <div style="display: flex; gap: 4px;">
                <button type="button" class="btn btn-secondary btn-sm js-edit-product" data-id="${p.id}">Sửa</button>
                <button type="button" class="btn btn-danger btn-sm js-delete-product" data-id="${p.id}">Xóa vĩnh viễn</button>
              </div>
            </td>
          </tr>
        `;
        })
        .join("");

      tbody.querySelectorAll(".js-edit-product").forEach((btn) => {
        btn.addEventListener("click", () => openModal(btn.getAttribute("data-id")));
      });

      tbody.querySelectorAll(".js-delete-product").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.getAttribute("data-id");
          UI.showConfirm(
            "Bạn có chắc chắn muốn xóa vĩnh viễn sản phẩm này? Sản phẩm sẽ bị xóa hoàn toàn khỏi hệ thống (các đơn hàng cũ đã từng mua sản phẩm này vẫn được giữ nguyên đầy đủ giá trị và sẽ hiển thị chi tiết sản phẩm dưới dạng Data ẩn).",
            async () => {
              const res = await Products.deleteProductAsync(id);
              if (res.success) {
                UI.showToast(res.message || "Đã xóa sản phẩm", "success");
                render();
                if (HKStore.Admin) HKStore.Admin.refreshOverview();
              } else {
                UI.showToast(res.message, "error");
              }
            }
          );
        });
      });
    }

    if (searchInput) searchInput.oninput = filterAndRender;
    if (catSelect) catSelect.onchange = filterAndRender;

    const addBtn = document.getElementById("btn-add-product");
    if (addBtn) {
      addBtn.onclick = () => openModal(null);
    }

    const exportBtn = document.getElementById("btn-export-seed");
    if (exportBtn) {
      exportBtn.onclick = () => {
        const products = Storage.get(Storage.KEYS.PRODUCTS, []);
        const users = Storage.get(Storage.KEYS.USERS, []);
        const orders = Storage.get(Storage.KEYS.ORDERS, []);

        const fileContent = `/**
 * HK STORE - STREETWEAR MINIMALIST
 * Dữ liệu hạt giống (Seed Data) chuẩn từ Admin Dashboard.
 * Cập nhật lúc: ${new Date().toLocaleString("vi-VN")}
 */
window.HK_SEED_DATA = {
  products: ${JSON.stringify(products, null, 2)},
  users: ${JSON.stringify(users, null, 2)},
  orders: ${JSON.stringify(orders, null, 2)}
};
`;

        const blob = new Blob([fileContent], { type: "application/javascript;charset=utf-8" });
        const downloadUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = downloadUrl;
        a.download = "seed.js";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(downloadUrl);

        UI.showToast("Đã xuất tệp seed.js", "success");
      };
    }

    filterAndRender();
  }

  function openModal(productId = null) {
    const Storage = HKStore.Storage;
    const Products = HKStore.Products;
    const UI = HKStore.UI;

    const isEdit = !!productId;
    const prod = isEdit ? Products.getById(productId) : null;

    const categories = [
      { id: "ao-thun", name: "Áo thun" },
      { id: "hoodie-sweater", name: "Hoodie & Sweater" },
      { id: "quan", name: "Quần" },
      { id: "ao-khoac", name: "Áo khoác" },
      { id: "phu-kien", name: "Phụ kiện" }
    ];

    const currentVariants = prod
      ? JSON.parse(JSON.stringify(prod.variants || []))
      : [{ id: Storage.generateId("var"), sku: "", size: "M", colorName: "", colorCode: "", stock: "" }];

    const modalContent = `
      <form id="admin-product-form" style="display: flex; flex-direction: column; gap: 12px;">
        <div class="form-group">
          <label class="form-label">Tên sản phẩm <span class="required">*</span></label>
          <input type="text" id="m-prod-name" class="form-control" value="${prod ? Storage.escapeHTML(prod.name) : ""}" required />
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div class="form-group">
            <label class="form-label">Danh mục <span class="required">*</span></label>
            <select id="m-prod-cat" class="form-control">
              ${categories
                .map(
                  (c) => `
                <option value="${c.id}" data-name="${c.name}" ${prod && prod.category === c.id ? "selected" : ""}>${c.name}</option>
              `
                )
                .join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Nhãn (Badge)</label>
            <select id="m-prod-badge" class="form-control">
              <option value="" ${!prod || !prod.badge ? "selected" : ""}>Không có</option>
              <option value="Mới" ${prod && prod.badge === "Mới" ? "selected" : ""}>Mới</option>
              <option value="Bán chạy" ${prod && prod.badge === "Bán chạy" ? "selected" : ""}>Bán chạy</option>
              <option value="Giảm giá" ${prod && prod.badge === "Giảm giá" ? "selected" : ""}>Giảm giá</option>
            </select>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div class="form-group">
            <label class="form-label">Giá bán (VND) <span class="required">*</span></label>
            <input type="number" id="m-prod-price" class="form-control" min="0" step="1000" value="${prod ? prod.price : ""}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Giá gốc (VND, nếu có)</label>
            <input type="number" id="m-prod-orig-price" class="form-control" min="0" step="1000" value="${prod && prod.originalPrice ? prod.originalPrice : ""}" />
          </div>
        </div>

        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
          <div class="form-group">
            <label class="form-label">Chất liệu</label>
            <input type="text" id="m-prod-material" class="form-control" value="${prod ? Storage.escapeHTML(prod.material || "") : ""}" />
          </div>
          <div class="form-group">
            <label class="form-label">Form dáng</label>
            <input type="text" id="m-prod-fit" class="form-control" value="${prod ? Storage.escapeHTML(prod.fit || "") : ""}" />
          </div>
        </div>

        <div class="form-group">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 6px;">
            <label class="form-label" style="margin-bottom: 0;">Hình ảnh sản phẩm</label>
            <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
              <input type="file" id="m-prod-file-input" accept="image/*" multiple style="display: none;" />
              <button type="button" class="btn btn-primary btn-sm" id="btn-trigger-cloud-upload" style="padding: 5px 12px; font-size: 0.78rem;">
                📤 Tải ảnh từ máy tính
              </button>
            </div>
          </div>

          <div
            id="m-prod-dropzone"
            style="border: 1.5px dashed var(--color-border-dark); background: var(--color-bg); border-radius: 4px; padding: 12px; text-align: center; cursor: pointer; transition: all 0.2s; margin-bottom: 8px;"
          >
            <div style="font-size: 0.83rem; font-weight: 600; color: var(--color-primary);">
              Bấm vào đây để chọn tệp ảnh từ máy tính hoặc Kéo &amp; Thả nhiều ảnh vào khung này
            </div>
            <div class="text-muted" id="m-prod-upload-status" style="font-size: 0.75rem; margin-top: 3px;">
              Hỗ trợ JPG, PNG, WEBP, AVIF • Tự động tối ưu ảnh tải từ máy tính
            </div>
          </div>

          <div
            id="m-prod-images-preview"
            style="display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 8px; margin-bottom: 8px;"
          ></div>

          <label class="form-label" style="font-size: 0.75rem; color: var(--color-text-muted); margin-bottom: 4px;">
            Danh sách URL Ảnh (tự động điền khi tải ảnh từ máy tính hoặc dán link ảnh, mỗi ảnh 1 dòng):
          </label>
          <textarea id="m-prod-images" class="form-control" rows="2" placeholder="Tải ảnh từ máy tính hoặc dán URL ảnh vào đây...">${prod && prod.images ? prod.images.join("\n") : ""}</textarea>
        </div>

        <div class="form-group">
          <label class="form-label">Mô tả chi tiết</label>
          <textarea id="m-prod-desc" class="form-control" rows="3">${prod ? Storage.escapeHTML(prod.description || "") : ""}</textarea>
        </div>

        <div style="border-top: 1px solid var(--color-border); padding-top: 12px; margin-top: 4px;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
            <label class="form-label" style="margin-bottom: 0;">DANH SÁCH BIẾN THỂ (SKU, Size, Màu, Tồn kho) <span class="required">*</span></label>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-add-variant-row">+ Thêm biến thể</button>
          </div>

          <table class="variants-editor-table">
            <thead>
              <tr>
                <th>Mã SKU <span class="required">*</span></th>
                <th>Size</th>
                <th>Tên Màu</th>
                <th>Mã Màu (HEX)</th>
                <th>Tồn kho</th>
                <th>Xóa</th>
              </tr>
            </thead>
            <tbody id="m-variant-tbody"></tbody>
          </table>
        </div>
      </form>
    `;

    const modal = UI.showModal({
      title: isEdit ? `Chỉnh sửa: ${prod.name}` : "Thêm sản phẩm mới",
      content: modalContent,
      confirmText: "Lưu sản phẩm",
      cancelText: "Hủy bỏ",
      onConfirm: () => {
        saveProductFromModal(isEdit ? prod.id : null, modal);
      }
    });

    const vTbody = document.getElementById("m-variant-tbody");

    function syncVariantsFromDOM() {
      if (!vTbody) return;
      const rows = vTbody.querySelectorAll("tr");
      rows.forEach((row, idx) => {
        if (!currentVariants[idx]) return;
        currentVariants[idx].id =
          row.getAttribute("data-variant-id") || currentVariants[idx].id || Storage.generateId("var");
        currentVariants[idx].sku = row.querySelector(".v-sku").value.trim();
        currentVariants[idx].size = row.querySelector(".v-size").value;
        currentVariants[idx].colorName = row.querySelector(".v-color-name").value.trim();
        currentVariants[idx].colorCode = row.querySelector(".v-color-code").value.trim();
        const stockVal = row.querySelector(".v-stock").value.trim();
        currentVariants[idx].stock = stockVal === "" ? "" : Number(stockVal) || 0;
      });
    }

    function renderVariantRows() {
      if (!vTbody) return;
      vTbody.innerHTML = currentVariants
        .map(
          (v, idx) => `
        <tr data-idx="${idx}" data-variant-id="${Storage.escapeHTML(v.id || "")}">
          <td><input type="text" class="variant-input v-sku" value="${Storage.escapeHTML(v.sku || "")}" required /></td>
          <td>
            <select class="variant-input v-size">
              <option value="S" ${v.size === "S" ? "selected" : ""}>S</option>
              <option value="M" ${v.size === "M" ? "selected" : ""}>M</option>
              <option value="L" ${v.size === "L" ? "selected" : ""}>L</option>
              <option value="XL" ${v.size === "XL" ? "selected" : ""}>XL</option>
              <option value="One size" ${v.size === "One size" ? "selected" : ""}>One size</option>
            </select>
          </td>
          <td><input type="text" class="variant-input v-color-name" value="${Storage.escapeHTML(v.colorName || "")}" required /></td>
          <td><input type="text" class="variant-input v-color-code" value="${Storage.escapeHTML(v.colorCode || "")}" style="max-width: 80px;" /></td>
          <td><input type="number" class="variant-input v-stock" value="${v.stock !== undefined && v.stock !== "" ? v.stock : ""}" min="0" step="1" required /></td>
          <td class="text-center">
            <button type="button" class="btn btn-sm btn-danger js-remove-variant" data-idx="${idx}" aria-label="Xóa biến thể">&times;</button>
          </td>
        </tr>
      `
        )
        .join("");

      vTbody.querySelectorAll(".js-remove-variant").forEach((btn) => {
        btn.addEventListener("click", () => {
          syncVariantsFromDOM();
          const idx = Number(btn.getAttribute("data-idx"));
          if (currentVariants.length <= 1) {
            UI.showToast("Sản phẩm phải có ít nhất 1 biến thể!", "error");
            return;
          }
          currentVariants.splice(idx, 1);
          renderVariantRows();
        });
      });
    }

    const addVRowBtn = document.getElementById("btn-add-variant-row");
    if (addVRowBtn) {
      addVRowBtn.addEventListener("click", () => {
        syncVariantsFromDOM();
        currentVariants.push({
          id: Storage.generateId("var"),
          sku: "",
          size: "L",
          colorName: "",
          colorCode: "",
          stock: ""
        });
        renderVariantRows();
      });
    }

    renderVariantRows();

    const fileInput = document.getElementById("m-prod-file-input");
    const uploadBtn = document.getElementById("btn-trigger-cloud-upload");
    const dropzone = document.getElementById("m-prod-dropzone");
    const uploadStatusEl = document.getElementById("m-prod-upload-status");
    const imagesTextarea = document.getElementById("m-prod-images");
    const previewGrid = document.getElementById("m-prod-images-preview");

    function getImagesArrayFromTextarea() {
      if (!imagesTextarea) return [];
      return imagesTextarea.value
        .split(/\r?\n+/)
        .map((s) => s.trim())
        .filter((s) => s !== "");
    }

    function setImagesArrayToTextarea(arr) {
      if (!imagesTextarea) return;
      imagesTextarea.value = arr.join("\n");
      renderImagesPreviewGrid();
    }

    function renderImagesPreviewGrid() {
      if (!previewGrid) return;
      const urls = getImagesArrayFromTextarea();
      if (urls.length === 0) {
        previewGrid.innerHTML = "";
        return;
      }

      previewGrid.innerHTML = urls
        .map(
          (url, idx) => `
          <div style="position: relative; border: 1px solid ${idx === 0 ? "#111" : "var(--color-border)"}; border-radius: 4px; overflow: hidden; background: #fff;">
            <img
              src="${Storage.escapeHTML(url)}"
              alt="Ảnh ${idx + 1}"
              style="width: 100%; aspect-ratio: 3/4; object-fit: cover; display: block;"
              onerror="this.onerror=null;this.src='assets/images/error-404.svg'"
            />
            <div style="position: absolute; top: 4px; left: 4px; right: 4px; display: flex; justify-content: space-between; align-items: center;">
              ${
                idx === 0
                  ? `<span style="background: #111; color: #fff; font-size: 0.62rem; font-weight: 800; padding: 2px 5px; border-radius: 2px;">ẢNH CHÍNH</span>`
                  : `<button type="button" class="js-set-primary-img" data-idx="${idx}" title="Đặt làm ảnh chính" style="background: rgba(255,255,255,0.92); color: #111; border: 1px solid #ccc; font-size: 0.62rem; font-weight: 700; padding: 1px 5px; border-radius: 2px; cursor: pointer;">Đặt chính</button>`
              }
              <button
                type="button"
                class="js-remove-img-thumb"
                data-idx="${idx}"
                title="Xóa ảnh này"
                style="background: rgba(198, 40, 40, 0.92); color: #fff; border: none; width: 20px; height: 20px; border-radius: 50%; font-size: 0.78rem; font-weight: 800; line-height: 1; cursor: pointer;"
              >&times;</button>
            </div>
          </div>
        `
        )
        .join("");

      previewGrid.querySelectorAll(".js-remove-img-thumb").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const idx = Number(btn.getAttribute("data-idx"));
          const current = getImagesArrayFromTextarea();
          current.splice(idx, 1);
          setImagesArrayToTextarea(current);
        });
      });

      previewGrid.querySelectorAll(".js-set-primary-img").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const idx = Number(btn.getAttribute("data-idx"));
          const current = getImagesArrayFromTextarea();
          if (idx > 0 && idx < current.length) {
            const [picked] = current.splice(idx, 1);
            current.unshift(picked);
            setImagesArrayToTextarea(current);
            UI.showToast("Đã đặt làm ảnh đại diện chính của sản phẩm!", "info");
          }
        });
      });
    }

    async function handleSelectedImageFiles(fileList) {
      if (!fileList || fileList.length === 0) return;
      if (!HKStore.MediaStorage || typeof HKStore.MediaStorage.uploadFiles !== "function") {
        UI.showToast("Mô-đun Cloud Media Storage chưa sẵn sàng.", "error");
        return;
      }

      if (uploadBtn) {
        uploadBtn.disabled = true;
        uploadBtn.textContent = "Đang xử lý ảnh...";
      }

      const res = await HKStore.MediaStorage.uploadFiles(fileList, (statusText) => {
        if (uploadStatusEl) {
          uploadStatusEl.textContent = statusText;
          uploadStatusEl.style.color = "#1B6E32";
          uploadStatusEl.style.fontWeight = "700";
        }
      });

      if (uploadBtn) {
        uploadBtn.disabled = false;
        uploadBtn.textContent = "📤 Tải ảnh từ máy tính";
      }

      if (res.urls && res.urls.length > 0) {
        const existing = getImagesArrayFromTextarea();
        const combined = [...existing, ...res.urls];
        setImagesArrayToTextarea(combined);
        if (uploadStatusEl) {
          uploadStatusEl.textContent = `✓ Đã tải thành công ${res.urls.length} ảnh từ máy tính!`;
        }
        UI.showToast(`Đã tải ${res.urls.length} ảnh từ máy tính thành công!`, "success");
      }

      if (res.errors && res.errors.length > 0) {
        UI.showToast(res.errors[0], "error");
      }
    }

    if (uploadBtn && fileInput) {
      uploadBtn.addEventListener("click", () => fileInput.click());
    }
    if (dropzone && fileInput) {
      dropzone.addEventListener("click", () => fileInput.click());
      dropzone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropzone.style.borderColor = "#111";
        dropzone.style.backgroundColor = "#EFEFEA";
      });
      dropzone.addEventListener("dragleave", () => {
        dropzone.style.borderColor = "var(--color-border-dark)";
        dropzone.style.backgroundColor = "var(--color-bg)";
      });
      dropzone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropzone.style.borderColor = "var(--color-border-dark)";
        dropzone.style.backgroundColor = "var(--color-bg)";
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          handleSelectedImageFiles(e.dataTransfer.files);
        }
      });
    }
    if (fileInput) {
      fileInput.addEventListener("change", () => {
        if (fileInput.files && fileInput.files.length > 0) {
          handleSelectedImageFiles(fileInput.files);
          fileInput.value = "";
        }
      });
    }
    if (imagesTextarea) {
      imagesTextarea.addEventListener("input", renderImagesPreviewGrid);
    }

    renderImagesPreviewGrid();
  }

  async function saveProductFromModal(existingId, modal) {
    const Storage = HKStore.Storage;
    const Products = HKStore.Products;
    const UI = HKStore.UI;

    const name = document.getElementById("m-prod-name").value.trim();
    const catSelect = document.getElementById("m-prod-cat");
    const category = catSelect.value;
    const categoryName = catSelect.options[catSelect.selectedIndex].getAttribute("data-name");
    const badge = document.getElementById("m-prod-badge").value || null;
    const price = Number(document.getElementById("m-prod-price").value);
    const origPriceVal = document.getElementById("m-prod-orig-price").value;
    const originalPrice = origPriceVal !== "" ? Number(origPriceVal) : null;
    const material = document.getElementById("m-prod-material").value.trim();
    const fit = document.getElementById("m-prod-fit").value.trim();
    const desc = document.getElementById("m-prod-desc").value.trim();

    const rawImages = document.getElementById("m-prod-images").value;
    const images = rawImages
      .split(/\r?\n+/)
      .map((s) => s.trim())
      .filter((s) => s !== "");

    const rows = document.querySelectorAll("#m-variant-tbody tr");
    const variants = [];

    rows.forEach((row) => {
      const existingVarId = row.getAttribute("data-variant-id");
      const sku = row.querySelector(".v-sku").value.trim();
      const size = row.querySelector(".v-size").value;
      const colorName = row.querySelector(".v-color-name").value.trim();
      const colorCode = row.querySelector(".v-color-code").value.trim() || "#111111";
      const stock = Number(row.querySelector(".v-stock").value);

      variants.push({
        id: existingVarId || Storage.generateId("var"),
        sku,
        size,
        colorName,
        colorCode,
        stock
      });
    });

    const productPayload = {
      id: existingId,
      name,
      category,
      categoryName,
      badge,
      price,
      originalPrice,
      material,
      fit,
      description: desc,
      images: images.length > 0 ? images : ["assets/images/error-404.svg"],
      variants,
      status: "active"
    };

    const res = await Products.saveProductAsync(productPayload);
    if (res.success) {
      UI.showToast("Đã lưu sản phẩm vào cơ sở dữ liệu!", "success");
      modal.close();
      render();
      if (HKStore.Admin) HKStore.Admin.refreshOverview();
    } else {
      UI.showToast(res.message, "error");
    }
  }

  window.HKStore.AdminModules.Products = { render, openModal };
})();
