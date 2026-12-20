(function () {
  "use strict";

  const Storage = HKStore.Storage;
  const Auth = HKStore.Auth;
  const Products = HKStore.Products;
  const Orders = HKStore.Orders;
  const UI = HKStore.UI;

  const TAB_ORDER = ["overview", "products", "orders", "users", "cms", "promos"];
  const SIDEBAR_COLLAPSE_KEY = "hkstore_admin_sidebar_collapsed";
  let currentTab = "";

  async function initAdminPage() {
    if (HKStore.MySQL && HKStore.MySQL.ready) {
      await HKStore.MySQL.ready;
    }

    if (!Auth.requireAdmin()) return;

    UI.initToastContainer();
    UI.setupGlobalEvents();
    setupSidebar();
    switchTab("overview", true);

    window.addEventListener("hkstore:mysql-synced", () => {
      if (currentTab === "overview") renderOverviewTab();
      else if (currentTab === "products") renderProductsTab();
      else if (currentTab === "orders") renderOrdersTab();
      else if (currentTab === "users") renderUsersTab();
      else if (currentTab === "cms") renderCmsTab();
      else if (currentTab === "promos") renderPromosTab();
    });

    const mysqlDbBtn = document.getElementById("btn-mysql-db-config");
    if (mysqlDbBtn) {
      mysqlDbBtn.addEventListener("click", () => {
        if (HKStore.MySQL && typeof HKStore.MySQL.openConfigModal === "function") {
          HKStore.MySQL.openConfigModal();
        }
      });
    }
    if (HKStore.MySQL && typeof HKStore.MySQL.updateStatusBadge === "function") {
      HKStore.MySQL.updateStatusBadge(HKStore.MySQL.isOnline ? true : null);
    }
  }

  function positionActiveNavPill(instant = false) {
    const navEl = document.getElementById("admin-sidebar-nav");
    const pillEl = document.getElementById("admin-nav-active-pill");
    if (!navEl || !pillEl) return;

    const activeItem = navEl.querySelector(".js-admin-nav-item.active");
    if (!activeItem) {
      pillEl.classList.remove("is-ready");
      return;
    }

    const navRect = navEl.getBoundingClientRect();
    const itemRect = activeItem.getBoundingClientRect();
    const top = itemRect.top - navRect.top + navEl.scrollTop;
    const height = itemRect.height;

    if (instant) {
      pillEl.classList.add("no-transition");
    } else {
      pillEl.classList.remove("no-transition");
    }

    pillEl.style.height = `${height}px`;
    pillEl.style.transform = `translateY(${top}px)`;
    pillEl.classList.add("is-ready");

    if (instant) {
      void pillEl.offsetHeight;
      pillEl.classList.remove("no-transition");
    }
  }

  function setupSidebar() {
    const sidebarEl = document.getElementById("admin-sidebar");
    const headerEl = document.getElementById("admin-sidebar-header");
    const toggleBtn = document.getElementById("btn-sidebar-toggle");
    const navEl = document.getElementById("admin-sidebar-nav");
    const navItems = document.querySelectorAll(".js-admin-nav-item");

    const applyCollapsedState = (collapsed, persist = true) => {
      if (!sidebarEl) return;
      const isCollapsed = Boolean(collapsed);
      sidebarEl.setAttribute("data-collapsed", isCollapsed ? "true" : "false");

      if (toggleBtn) {
        toggleBtn.setAttribute("aria-expanded", isCollapsed ? "false" : "true");
        toggleBtn.setAttribute("aria-label", isCollapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng");
      }

      if (headerEl) {
        if (isCollapsed) {
          headerEl.setAttribute("role", "button");
          headerEl.setAttribute("tabindex", "0");
          headerEl.setAttribute("aria-label", "Mở rộng thanh điều hướng");
          headerEl.setAttribute("title", "Mở rộng thanh điều hướng");
        } else {
          headerEl.removeAttribute("role");
          headerEl.removeAttribute("tabindex");
          headerEl.removeAttribute("aria-label");
          headerEl.removeAttribute("title");
        }
      }

      navItems.forEach((item) => {
        const label = item.getAttribute("data-label") || "";
        if (isCollapsed && label) {
          item.setAttribute("title", label);
        } else {
          item.removeAttribute("title");
        }
      });

      if (persist) {
        try {
          window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, isCollapsed ? "1" : "0");
        } catch (err) {}
      }

      window.requestAnimationFrame(() => positionActiveNavPill(true));
    };

    let savedCollapsed = false;
    try {
      savedCollapsed = window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === "1";
    } catch (err) {}
    applyCollapsedState(savedCollapsed, false);

    if (toggleBtn) {
      toggleBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        const isCurrentlyCollapsed = sidebarEl && sidebarEl.getAttribute("data-collapsed") === "true";
        applyCollapsedState(!isCurrentlyCollapsed, true);
      });
    }

    if (headerEl) {
      headerEl.addEventListener("click", () => {
        if (sidebarEl && sidebarEl.getAttribute("data-collapsed") === "true") {
          applyCollapsedState(false, true);
        }
      });
      headerEl.addEventListener("keydown", (e) => {
        if (
          sidebarEl &&
          sidebarEl.getAttribute("data-collapsed") === "true" &&
          (e.key === "Enter" || e.key === " ")
        ) {
          e.preventDefault();
          applyCollapsedState(false, true);
        }
      });
    }

    if (navEl) {
      let scrollTimer = null;
      navEl.addEventListener(
        "scroll",
        () => {
          navEl.classList.add("is-scrolling");
          if (scrollTimer) window.clearTimeout(scrollTimer);
          scrollTimer = window.setTimeout(() => {
            navEl.classList.remove("is-scrolling");
          }, 650);
        },
        { passive: true }
      );
    }

    window.addEventListener("resize", () => {
      positionActiveNavPill(true);
    });

    navItems.forEach((item) => {
      item.addEventListener("click", () => {
        const tab = item.getAttribute("data-tab");
        if (tab !== currentTab) switchTab(tab, false);
      });
    });

    const logoutBtn = document.getElementById("btn-admin-logout");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => {
        Auth.logout("index.html");
      });
    }
  }

  function switchTab(tabKey, isInitial = false) {
    currentTab = tabKey;

    document.querySelectorAll(".js-admin-nav-item").forEach((item) => {
      if (item.getAttribute("data-tab") === tabKey) {
        item.classList.add("active");
        item.setAttribute("aria-current", "page");
      } else {
        item.classList.remove("active");
        item.removeAttribute("aria-current");
      }
    });

    positionActiveNavPill(isInitial);
    if (!isInitial) {
      window.scrollTo(0, 0);
    }

    const titleEl = document.getElementById("admin-header-title");
    if (titleEl) {
      if (tabKey === "overview") titleEl.textContent = "Tổng quan hệ thống";
      if (tabKey === "products") titleEl.textContent = "Sản phẩm & Tồn kho";
      if (tabKey === "orders") titleEl.textContent = "Quản lý đơn hàng";
      if (tabKey === "users") titleEl.textContent = "Dữ liệu người dùng";
      if (tabKey === "cms") titleEl.textContent = "Quản lý Banner & Lookbook";
      if (tabKey === "promos") titleEl.textContent = "Flash Sale, Trưng bày & Voucher";
    }

    const renderTabData = () => {
      if (tabKey === "overview") renderOverviewTab();
      if (tabKey === "products") renderProductsTab();
      if (tabKey === "orders") renderOrdersTab();
      if (tabKey === "users") renderUsersTab();
      if (tabKey === "cms") renderCmsTab();
      if (tabKey === "promos") renderPromosTab();
    };

    const allPanes = document.querySelectorAll(".js-admin-tab-content");
    const activePane = document.getElementById(`admin-pane-${tabKey}`);

    allPanes.forEach((pane) => {
      pane.classList.remove("aui-panel-leaving", "aui-panel-entering", "active");
      pane.style.display = pane === activePane ? "block" : "none";
      pane.inert = false;
    });
    renderTabData();
    if (activePane && UI.initScrollReveals) UI.initScrollReveals(activePane);
  }

  function renderOverviewTab() {
    const stats = Orders.getStatistics();

    const statProducts = document.getElementById("stat-products");
    const statOrders = document.getElementById("stat-orders");
    const statPending = document.getElementById("stat-pending");
    const statRevenue = document.getElementById("stat-revenue");

    if (statProducts) statProducts.textContent = stats.totalActiveProducts;
    if (statOrders) statOrders.textContent = stats.totalOrders;
    if (statPending) statPending.textContent = stats.pendingOrders;
    if (statRevenue) {
      if (UI.animateNumberCounter) {
        UI.animateNumberCounter(statRevenue, stats.revenue, 900);
      } else {
        statRevenue.textContent = Storage.formatCurrency(stats.revenue);
      }
    }

    const lowStockTbody = document.getElementById("tbody-low-stock");
    if (lowStockTbody) {
      if (stats.lowStockVariants.length === 0) {
        lowStockTbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted">Không có biến thể nào sắp hết hàng.</td></tr>`;
      } else {
        lowStockTbody.innerHTML = stats.lowStockVariants
          .map(
            (v) => `
          <tr>
            <td><strong>${Storage.escapeHTML(v.productName)}</strong></td>
            <td><code>${Storage.escapeHTML(v.sku)}</code></td>
            <td>${Storage.escapeHTML(v.size)}</td>
            <td>${Storage.escapeHTML(v.colorName)}</td>
            <td><span class="badge badge-hot">Còn ${v.stock}</span></td>
          </tr>
        `
          )
          .join("");
      }
    }

    const outStockTbody = document.getElementById("tbody-out-of-stock");
    if (outStockTbody) {
      if (stats.outOfStockVariants.length === 0) {
        outStockTbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted">Tất cả sản phẩm đều đang còn hàng.</td></tr>`;
      } else {
        outStockTbody.innerHTML = stats.outOfStockVariants
          .map(
            (v) => `
          <tr>
            <td><strong>${Storage.escapeHTML(v.productName)}</strong></td>
            <td><code>${Storage.escapeHTML(v.sku)}</code></td>
            <td>${Storage.escapeHTML(v.size)}</td>
            <td>${Storage.escapeHTML(v.colorName)}</td>
            <td><span class="badge" style="background:#FEF2F2; color:#B91C1C; border:1px solid #FECACA;">Hết hàng (0)</span></td>
          </tr>
        `
          )
          .join("");
      }
    }
  }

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
          Storage.setRaw("hkstore_v1_categories", list, { silentCache: true });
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

  function renderProductsTab() {
    renderCollectionsMediaCard();
    if (HKStore.MySQL && typeof HKStore.MySQL.fetchCategories === "function") {
      HKStore.MySQL.fetchCategories().then((res) => {
        if (res && res.ok && Array.isArray(res.data.categories)) {
          Storage.setRaw("hkstore_v1_categories", res.data.categories, { silentCache: true });
          if (currentTab === "products") renderCollectionsMediaCard();
        }
      });
    }
    const allStored = Storage.get(Storage.KEYS.PRODUCTS, []);
    const cleanList = allStored.filter((p) => p.status !== "archived");
    if (cleanList.length !== allStored.length) {
      Storage.set(Storage.KEYS.PRODUCTS, cleanList, { silentCache: true });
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
                <img src="${(p.images && p.images[0]) || "assets/images/error-404.svg"}" alt="" style="width: 40px; aspect-ratio: 3/4; object-fit: cover; border-radius: 2px;" onerror="this.src='assets/images/error-404.svg'" />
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
              ${totalStock === 0 ? '<span class="badge" style="background:#FEF2F2; color:#B91C1C; border:1px solid #FECACA; margin-left: 4px;">Hết</span>' : ""}
            </td>
            <td>
              ${
                isArchived
                  ? '<span class="badge" style="background: #F4F4F5; color: #52525B; border: 1px solid #E4E4E7;">Lưu trữ</span>'
                  : '<span class="badge" style="background: #ECFDF5; color: #065F46; border: 1px solid #A7F3D0;">Đang bán</span>'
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
        btn.addEventListener("click", () => openProductModal(btn.getAttribute("data-id")));
      });

      tbody.querySelectorAll(".js-delete-product").forEach((btn) => {
        btn.addEventListener("click", () => {
          const id = btn.getAttribute("data-id");
          UI.showConfirm(
            "Bạn có chắc chắn muốn xóa vĩnh viễn sản phẩm này? Sản phẩm sẽ bị xóa hoàn toàn khỏi hệ thống (các đơn hàng cũ đã từng mua sản phẩm này vẫn được giữ nguyên đầy đủ giá trị và sẽ hiển thị chi tiết sản phẩm dưới dạng Data ẩn).",
            async () => {
              const res = Products.deleteProductAsync
                ? await Products.deleteProductAsync(id)
                : Products.deleteProduct(id);
              if (res.success) {
                UI.showToast(res.message || "Đã xóa sản phẩm", "success");
                renderProductsTab();
                renderOverviewTab();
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
      addBtn.onclick = () => openProductModal(null);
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

        UI.showToast("Đã lưu sản phẩm", "success");
      };
    }

    filterAndRender();
  }

  function openProductModal(productId = null) {
    const isEdit = !!productId;
    const prod = isEdit ? Products.getById(productId) : null;

    const categories = [
      { id: "ao-thun", name: "Áo thun" },
      { id: "hoodie-sweater", name: "Hoodie & Sweater" },
      { id: "quan", name: "Quần" },
      { id: "ao-khoac", name: "Áo khoác" },
      { id: "phu-kien", name: "Phụ kiện" }
    ];

    const currentVariants = prod ? JSON.parse(JSON.stringify(prod.variants || [])) : [
      { id: Storage.generateId("var"), sku: "", size: "M", colorName: "", colorCode: "", stock: "" }
    ];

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
        currentVariants[idx].id = row.getAttribute("data-variant-id") || currentVariants[idx].id || Storage.generateId("var");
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
              onerror="this.src='assets/images/error-404.svg'"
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

    if (
      isEdit &&
      prod &&
      (prod.hasMoreImages || (Number(prod.imageCount) || 0) > (prod.images || []).length) &&
      HKStore.MySQL &&
      typeof HKStore.MySQL.fetchProductDetail === "function"
    ) {
      const confirmBtn = modal && modal.element ? modal.element.querySelector(".js-modal-confirm") : null;
      if (confirmBtn) {
        confirmBtn.disabled = true;
        confirmBtn.textContent = "Đang tải đủ ảnh...";
      }
      if (uploadStatusEl) {
        uploadStatusEl.textContent = "Đang tải đầy đủ bộ ảnh sản phẩm từ máy chủ...";
        uploadStatusEl.style.color = "#475569";
      }
      HKStore.MySQL.fetchProductDetail(prod.id, true).then((res) => {
        if (res && res.ok && res.data && res.data.product && Array.isArray(res.data.product.images)) {
          setImagesArrayToTextarea(res.data.product.images);
          if (uploadStatusEl) {
            uploadStatusEl.textContent = `Đã tải đủ ${res.data.product.images.length} ảnh gốc của sản phẩm.`;
            uploadStatusEl.style.color = "#1B6E32";
          }
          if (confirmBtn) {
            confirmBtn.disabled = false;
            confirmBtn.textContent = "Lưu sản phẩm";
          }
        } else {
          if (uploadStatusEl) {
            uploadStatusEl.textContent = "Không tải được đủ ảnh gốc, vui lòng đóng và mở lại để tránh mất ảnh.";
            uploadStatusEl.style.color = "#C62828";
          }
        }
      });
    }
  }

  async function saveProductFromModal(existingId, modal) {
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

    const res = Products.saveProductAsync
      ? await Products.saveProductAsync(productPayload)
      : Products.saveProduct(productPayload);
    if (res.success) {
      UI.showToast("Đã lưu sản phẩm vào cơ sở dữ liệu!", "success");
      modal.close();
      renderProductsTab();
      renderOverviewTab();
    } else {
      UI.showToast(res.message, "error");
    }
  }

  function renderOrdersTab() {
    const list = Orders.getAll();
    const tbody = document.getElementById("tbody-orders-list");
    const searchInput = document.getElementById("admin-order-search");
    const statusSelect = document.getElementById("admin-order-status-filter");
    const paymentSelect = document.getElementById("admin-order-payment-filter");

    const statusNames = {
      pending: "Chờ xác nhận",
      confirmed: "Đã xác nhận",
      shipping: "Đang giao",
      delivered: "Đã giao",
      cancelled: "Đã hủy"
    };

    const paymentStatusNames = {
      pending: "Chờ thanh toán",
      paid: "Đã thanh toán",
      refund_pending: "Chờ hoàn tiền",
      refunded: "Đã hoàn tiền"
    };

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
                ${statusNames[ord.orderStatus] || ord.orderStatus}
              </span>
              ${ord.trackingCode ? `<div style="margin-top: 4px; font-size: 0.73rem; color: var(--color-text-muted);">Mã VĐ: <strong style="color: var(--color-primary); font-family: monospace;">${Storage.escapeHTML(ord.trackingCode)}</strong></div>` : ""}
            </td>
            <td>
              <span class="badge badge-payment-${ord.paymentStatus}">
                ${paymentStatusNames[ord.paymentStatus] || ord.paymentStatus}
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
        btn.addEventListener("click", () => openAdminOrderModal(btn.getAttribute("data-id")));
      });
    }

    if (searchInput) searchInput.oninput = filterAndRender;
    if (statusSelect) statusSelect.onchange = filterAndRender;
    if (paymentSelect) paymentSelect.onchange = filterAndRender;

    filterAndRender();
  }

  function openAdminOrderModal(orderId) {
    const order = Orders.getById(orderId);
    if (!order) return;

    const statusNames = {
      pending: "Chờ xác nhận",
      confirmed: "Đã xác nhận",
      shipping: "Đang giao",
      delivered: "Đã giao",
      cancelled: "Đã hủy"
    };

    const paymentStatusNames = {
      pending: "Chờ thanh toán",
      paid: "Đã thanh toán",
      refund_pending: "Chờ hoàn tiền",
      refunded: "Đã hoàn tiền"
    };

    const carriers = Orders.getCarriers ? Orders.getCarriers() : [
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
                      <img src="${i.image}" alt="" style="width: 32px; aspect-ratio: 3/4; object-fit: cover; border-radius: 2px;" onerror="this.src='assets/images/error-404.svg'" />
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
            <span>Trạng thái hiện tại: <span class="badge badge-status-${order.orderStatus}">${statusNames[order.orderStatus]}</span></span>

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
            <span>Trạng thái: <span class="badge badge-payment-${order.paymentStatus}">${paymentStatusNames[order.paymentStatus] || order.paymentStatus}</span></span>
            ${order.paymentRef ? `<span class="text-muted" style="font-size: 0.8rem;">Mã phiên QR: <code>${Storage.escapeHTML(order.paymentRef)}</code></span>` : ""}

            ${
              order.paymentMethod === "banking" && order.paymentStatus === "pending"
                ? `<button type="button" class="btn btn-secondary btn-sm js-confirm-banking">Xác nhận đã nhận tiền chuyển khoản</button>`
                : ""
            }

            ${
              order.paymentStatus === "refund_pending"
                ? `<button type="button" class="btn btn-danger btn-sm js-confirm-refund">Hoàn tiền qua cổng thanh toán</button>`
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

        const res = Orders.updateTrackingInfoAsync
          ? await Orders.updateTrackingInfoAsync(order.id, { shippingCarrier, trackingCode })
          : Orders.updateTrackingInfo(order.id, { shippingCarrier, trackingCode });
        if (res.success) {
          UI.showToast(res.message, "success");
          modal.close();
          renderOrdersTab();
          openAdminOrderModal(order.id);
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
              const res = Orders.cancelOrderAsync
                ? await Orders.cancelOrderAsync(order.id, "Admin hủy đơn")
                : Orders.cancelOrder(order.id, "Admin hủy đơn");
              modal.close();
              UI.showToast(res.message, res.success ? "success" : "error");
              renderOrdersTab();
              renderOverviewTab();
            }
          );
        } else {
          const carrierEl = document.getElementById("admin-shipping-carrier");
          const codeEl = document.getElementById("admin-tracking-code");
          const extraData = {};
          if (carrierEl && carrierEl.value) extraData.shippingCarrier = carrierEl.value;
          if (codeEl && codeEl.value.trim()) extraData.trackingCode = codeEl.value.trim();

          const res = Orders.updateOrderStatusAsync
            ? await Orders.updateOrderStatusAsync(order.id, nextStatus, extraData)
            : Orders.updateOrderStatus(order.id, nextStatus, extraData);
          modal.close();
          UI.showToast(res.message, res.success ? "success" : "error");
          renderOrdersTab();
          renderOverviewTab();

          if (res.success && nextStatus === "shipping" && !extraData.trackingCode) {
            openAdminOrderModal(order.id);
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
          const res = Orders.confirmCodDeliveredWithCashAsync
            ? await Orders.confirmCodDeliveredWithCashAsync(order.id)
            : Orders.confirmCodDeliveredWithCash(order.id);
          modal.close();
          UI.showToast(res.message, res.success ? "success" : "error");
          renderOrdersTab();
          renderOverviewTab();
        });
      });
    }

    const bankingBtn = document.querySelector(".js-confirm-banking");
    if (bankingBtn) {
      bankingBtn.addEventListener("click", async () => {
        const res = Orders.confirmBankTransferAsync
          ? await Orders.confirmBankTransferAsync(order.id)
          : Orders.confirmBankTransfer(order.id);
        modal.close();
        UI.showToast(res.message, res.success ? "success" : "error");
        renderOrdersTab();
        renderOverviewTab();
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
        const res = Orders.confirmRefundAsync
          ? await Orders.confirmRefundAsync(order.id)
          : Orders.confirmRefund(order.id);
        modal.close();
        UI.showToast(res.message, res.success ? "success" : "error");
        renderOrdersTab();
        renderOverviewTab();
      });
    }
  }

  function renderUsersTab() {
    const users = Auth.getAllUsers ? Auth.getAllUsers() : Storage.get(Storage.KEYS.USERS, []);
    const allOrders = Orders.getAll();

    const tbody = document.getElementById("tbody-users-list");
    const searchInput = document.getElementById("admin-user-search");
    const roleFilter = document.getElementById("admin-user-role-filter");
    const exportCsvBtn = document.getElementById("btn-export-users-csv");

    const ordersByUser = {};
    allOrders.forEach((ord) => {
      const uid = ord.userId;
      if (!uid) return;
      if (!ordersByUser[uid]) {
        ordersByUser[uid] = { count: 0, validSpent: 0, orders: [] };
      }
      ordersByUser[uid].count += 1;
      if (ord.orderStatus !== "cancelled") {
        ordersByUser[uid].validSpent += Number(ord.total) || 0;
      }
      ordersByUser[uid].orders.push(ord);
    });

    const totalUsers = users.length;
    const customerUsers = users.filter((u) => u.role !== "admin");
    const verifiedUsers = users.filter((u) => u.isEmailVerified || u.role === "admin").length;
    const buyersCount = customerUsers.filter((u) => ordersByUser[u.id] && ordersByUser[u.id].count > 0).length;
    const conversionRate =
      customerUsers.length > 0 ? Math.round((buyersCount / customerUsers.length) * 100) : 0;

    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const recentUsers = users.filter((u) => {
      if (!u.createdAt) return false;
      const ts = new Date(u.createdAt).getTime();
      return !isNaN(ts) && ts >= sevenDaysAgo;
    }).length;

    const statTotalEl = document.getElementById("stat-users-total");
    const statVerifiedEl = document.getElementById("stat-users-verified");
    const statBuyersEl = document.getElementById("stat-users-buyers");
    const statConversionEl = document.getElementById("stat-users-conversion");
    const statRecentEl = document.getElementById("stat-users-recent");

    if (statTotalEl) statTotalEl.textContent = totalUsers;
    if (statVerifiedEl) statVerifiedEl.textContent = verifiedUsers;
    if (statBuyersEl) statBuyersEl.textContent = buyersCount;
    if (statConversionEl) statConversionEl.textContent = `Tỷ lệ mua hàng: ${conversionRate}% khách đăng ký`;
    if (statRecentEl) statRecentEl.textContent = recentUsers;

    function filterAndRenderUsers() {
      const q = searchInput ? Storage.normalizeText(searchInput.value) : "";
      const filterVal = roleFilter ? roleFilter.value : "all";

      let filtered = users.slice();

      if (q) {
        filtered = filtered.filter(
          (u) =>
            Storage.normalizeText(u.id || "").includes(q) ||
            Storage.normalizeText(u.fullName || "").includes(q) ||
            Storage.normalizeText(u.email || "").includes(q) ||
            Storage.normalizeText(u.phone || "").includes(q) ||
            Storage.normalizeText(u.address || "").includes(q)
        );
      }

      if (filterVal === "customer") {
        filtered = filtered.filter((u) => u.role !== "admin");
      } else if (filterVal === "admin") {
        filtered = filtered.filter((u) => u.role === "admin");
      } else if (filterVal === "verified") {
        filtered = filtered.filter((u) => u.isEmailVerified);
      } else if (filterVal === "buyers") {
        filtered = filtered.filter((u) => ordersByUser[u.id] && ordersByUser[u.id].count > 0);
      }

      if (!tbody) return;

      if (filtered.length === 0) {
        tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted">Không tìm thấy người dùng nào phù hợp.</td></tr>`;
        return;
      }

      tbody.innerHTML = filtered
        .map((u) => {
          const uStats = ordersByUser[u.id] || { count: 0, validSpent: 0 };
          const isAdmin = u.role === "admin";
          const createdStr = u.createdAt ? Storage.formatDate(u.createdAt) : "Tài khoản khởi tạo";
          const lastLoginStr = u.lastLoginAt
            ? Storage.formatDate(u.lastLoginAt)
            : u.createdAt
            ? Storage.formatDate(u.createdAt)
            : "—";

          return `
            <tr>
              <td>
                <strong>${Storage.escapeHTML(u.fullName || "Chưa đặt tên")}</strong>
                <div><small class="text-muted">ID: <code>${Storage.escapeHTML(u.id)}</code></small></div>
              </td>
              <td>
                <div style="font-weight: 600;">${Storage.escapeHTML(u.email)}</div>
                <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-top: 2px;">
                  ${
                    u.isEmailVerified
                      ? `<span style="font-size: 0.68rem; background: #EEF7F0; color: #1B6E32; padding: 1px 6px; border-radius: 2px; font-weight: 700;">✓ Đã xác thực Gmail</span>`
                      : ""
                  }
                  <small class="text-muted">${u.phone ? `SĐT: ${Storage.escapeHTML(u.phone)}` : "Chưa cập nhật SĐT"}</small>
                </div>
              </td>
              <td><small>${createdStr}</small></td>
              <td>
                <small>${lastLoginStr}</small>
                ${
                  u.loginCount
                    ? `<div><small class="text-muted">${u.loginCount} lần đăng nhập</small></div>`
                    : ""
                }
              </td>
              <td>
                <strong>${uStats.count} đơn hàng</strong>
                <div class="tabular-nums" style="font-size: 0.8rem; color: var(--color-text-muted);">
                  Chi tiêu: <strong style="color: var(--color-primary);">${Storage.formatCurrency(uStats.validSpent)}</strong>
                </div>
              </td>
              <td>
                ${
                  isAdmin
                    ? `<span class="badge badge-admin">Quản trị viên</span>`
                    : `<span class="badge badge-status-confirmed">Khách hàng</span>`
                }
              </td>
              <td>
                <button type="button" class="btn btn-secondary btn-sm js-view-admin-user" data-id="${Storage.escapeHTML(u.id)}">
                  Chi tiết
                </button>
              </td>
            </tr>
          `;
        })
        .join("");

      tbody.querySelectorAll(".js-view-admin-user").forEach((btn) => {
        btn.addEventListener("click", () => {
          openAdminUserModal(btn.getAttribute("data-id"), ordersByUser);
        });
      });
    }

    if (searchInput) searchInput.oninput = filterAndRenderUsers;
    if (roleFilter) roleFilter.onchange = filterAndRenderUsers;

    if (exportCsvBtn) {
      exportCsvBtn.onclick = () => {
        const headers = [
          "Mã người dùng",
          "Họ và tên",
          "Gmail",
          "Xác thực Gmail (OTP)",
          "Số điện thoại",
          "Địa chỉ",
          "Vai trò",
          "Thời điểm đăng ký",
          "Đăng nhập gần nhất",
          "Số lần đăng nhập",
          "Số đơn hàng",
          "Tổng chi tiêu (VND)"
        ];

        const escapeCsv = (val) => {
          const str = String(val === undefined || val === null ? "" : val).replace(/"/g, '""');
          return `"${str}"`;
        };

        const rows = users.map((u) => {
          const st = ordersByUser[u.id] || { count: 0, validSpent: 0 };
          return [
            u.id,
            u.fullName || "",
            u.email || "",
            u.isEmailVerified ? "Đã xác thực OTP" : "Chưa xác thực",
            u.phone || "",
            u.address || "",
            u.role === "admin" ? "Quản trị viên" : "Khách hàng",
            u.createdAt ? Storage.formatDate(u.createdAt) : "",
            u.lastLoginAt ? Storage.formatDate(u.lastLoginAt) : "",
            u.loginCount || 1,
            st.count,
            st.validSpent
          ]
            .map(escapeCsv)
            .join(",");
        });

        const csvContent = "\uFEFF" + [headers.map(escapeCsv).join(","), ...rows].join("\r\n");
        const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `du-lieu-nguoi-dung-hkstore-${new Date().toISOString().slice(0, 10)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        UI.showToast("Đã tải xuống file Excel (CSV) dữ liệu người dùng!", "success");
      };
    }

    filterAndRenderUsers();
  }

  function openAdminUserModal(userId, ordersByUserMap) {
    const user = Auth.getUserById ? Auth.getUserById(userId) : null;
    if (!user) return;

    const uStats = (ordersByUserMap && ordersByUserMap[user.id]) || {
      count: 0,
      validSpent: 0,
      orders: Orders.getByUserId(user.id)
    };

    const statusNames = {
      pending: "Chờ xác nhận",
      confirmed: "Đã xác nhận",
      shipping: "Đang giao",
      delivered: "Đã giao",
      cancelled: "Đã hủy"
    };

    const currentUser = Auth.getCurrentUser();
    const canDelete = user.role !== "admin" && (!currentUser || currentUser.id !== user.id);

    const modalContent = `
      <div style="display: flex; flex-direction: column; gap: 14px;">
        <div style="background-color: var(--color-bg); padding: 14px; border-radius: 4px; border: 1px solid var(--color-border);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; flex-wrap: wrap; gap: 6px;">
            <div>
              <strong style="font-size: 1.05rem;">${Storage.escapeHTML(user.fullName)}</strong>
              <span class="text-muted" style="font-size: 0.8rem; margin-left: 6px;">(${Storage.escapeHTML(user.id)})</span>
            </div>
            <div>
              ${
                user.role === "admin"
                  ? `<span class="badge badge-admin">Quản trị viên</span>`
                  : `<span class="badge badge-status-confirmed">Khách hàng</span>`
              }
            </div>
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 0.86rem; line-height: 1.5;">
            <div><strong>Gmail:</strong> ${Storage.escapeHTML(user.email)}</div>
            <div><strong>Số điện thoại:</strong> ${Storage.escapeHTML(user.phone || "Chưa cập nhật")}</div>
            <div><strong>Thời gian đăng ký:</strong> ${user.createdAt ? Storage.formatDate(user.createdAt) : "Tài khoản khởi tạo"}</div>
            <div>
              <strong>Xác thực Gmail:</strong>
              ${
                user.isEmailVerified
                  ? `<span style="color: #1B6E32; font-weight: 700;">✓ Đã xác thực OTP${
                      user.emailVerifiedAt ? ` (${Storage.formatDate(user.emailVerifiedAt)})` : ""
                    }</span>`
                  : `<span class="text-muted">Tài khoản tạo trước khi bật OTP</span>`
              }
            </div>
            <div><strong>Đăng nhập gần nhất:</strong> ${user.lastLoginAt ? Storage.formatDate(user.lastLoginAt) : "Chưa ghi nhận"}</div>
            <div><strong>Số lượt đăng nhập:</strong> ${user.loginCount || 1} lần</div>
          </div>

          <div style="margin-top: 8px; font-size: 0.86rem;">
            <strong>Địa chỉ giao hàng mặc định:</strong> ${Storage.escapeHTML(user.address || "Chưa cập nhật địa chỉ")}
          </div>
        </div>

        <div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
            <h4 style="font-size: 0.85rem; margin: 0; text-transform: uppercase;">
              Lịch sử đặt hàng của người dùng (${uStats.count} đơn):
            </h4>
            <span class="tabular-nums" style="font-size: 0.86rem; font-weight: 800;">
              Tổng chi tiêu hợp lệ: ${Storage.formatCurrency(uStats.validSpent)}
            </span>
          </div>

          ${
            uStats.orders && uStats.orders.length > 0
              ? `
              <div style="max-height: 200px; overflow-y: auto; border: 1px solid var(--color-border); border-radius: 3px;">
                ${uStats.orders
                  .map(
                    (ord) => `
                  <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; border-bottom: 1px solid var(--color-border); font-size: 0.84rem;">
                    <div>
                      <strong>${Storage.escapeHTML(ord.id)}</strong>
                      <span class="text-muted" style="margin-left: 8px;">${Storage.formatDate(ord.createdAt)}</span>
                      ${
                        ord.trackingCode
                          ? `<div style="font-size: 0.75rem; color: var(--color-text-muted);">Mã VĐ: <code>${Storage.escapeHTML(ord.trackingCode)}</code></div>`
                          : ""
                      }
                    </div>
                    <div style="display: flex; gap: 8px; align-items: center;">
                      <span class="badge badge-status-${ord.orderStatus}">${statusNames[ord.orderStatus] || ord.orderStatus}</span>
                      <strong class="tabular-nums">${Storage.formatCurrency(ord.total)}</strong>
                      <button type="button" class="btn btn-secondary btn-sm js-open-order-from-user" data-order-id="${Storage.escapeHTML(ord.id)}" style="padding: 2px 8px; font-size: 0.74rem;">
                        Xem đơn
                      </button>
                    </div>
                  </div>
                `
                  )
                  .join("")}
              </div>
            `
              : `<div class="text-muted" style="padding: 12px; border: 1px dashed var(--color-border); border-radius: 3px; text-align: center; font-size: 0.85rem;">Người dùng này chưa đặt đơn hàng nào.</div>`
          }
        </div>

        ${
          canDelete
            ? `
            <div style="border-top: 1px solid var(--color-border); padding-top: 10px; display: flex; justify-content: flex-end;">
              <button type="button" class="btn btn-danger btn-sm js-delete-user-account" data-id="${Storage.escapeHTML(user.id)}">
                Xóa tài khoản người dùng này
              </button>
            </div>
          `
            : ""
        }
      </div>
    `;

    const modal = UI.showModal({
      title: `Hồ sơ Người dùng: ${user.fullName}`,
      content: modalContent,
      confirmText: "Đóng",
      showCancel: false
    });

    document.querySelectorAll(".js-open-order-from-user").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ordId = btn.getAttribute("data-order-id");
        modal.close();
        openAdminOrderModal(ordId);
      });
    });

    const delBtn = document.querySelector(".js-delete-user-account");
    if (delBtn) {
      delBtn.addEventListener("click", () => {
        UI.showConfirm(
          `Bạn có chắc chắn muốn xóa tài khoản "${user.fullName}" (${user.email}) khỏi hệ thống?`,
          async () => {
            const res = Auth.deleteUserAsync
              ? await Auth.deleteUserAsync(user.id)
              : Auth.deleteUser(user.id);
            modal.close();
            UI.showToast(res.message, res.success ? "success" : "error");
            renderUsersTab();
          }
        );
      });
    }
  }

  const POSITION_LABELS = {
    hero_banner: "Hero Banner (Đầu trang)",
    lookbook: "Lookbook (Phối đồ)",
    promo_bar: "Thanh thông báo (Promo Bar)"
  };

  let cmsEventsBound = false;

  async function renderCmsTab() {
    const CMS = HKStore.CMS;
    if (!CMS) return;

    if (!cmsEventsBound) {
      cmsEventsBound = true;
      const addBannerBtn = document.getElementById("btn-cms-add-banner");
      if (addBannerBtn) addBannerBtn.addEventListener("click", () => openCmsBannerModal(null));
    }

    renderCmsTables();
    const synced = await CMS.refreshFromServer(true);
    if (synced && currentTab === "cms") {
      renderCmsTables();
    }
  }

  function renderCmsTables() {
    const CMS = HKStore.CMS;
    if (!CMS) return;

    const bannerTbody = document.getElementById("tbody-cms-banners");
    if (bannerTbody) {
      const banners = CMS.getBanners(false);
      if (!banners.length) {
        bannerTbody.innerHTML = `<tr><td colspan="6" class="text-center text-muted" style="padding:20px;">Chưa có Banner nào.</td></tr>`;
      } else {
        bannerTbody.innerHTML = banners
          .map(
            (b) => `
            <tr>
              <td>
                ${
                  b.imageUrl
                    ? `<img src="${Storage.escapeHTML(b.imageUrl)}" alt="" style="width:76px; height:46px; object-fit:cover; border-radius:6px; border:1px solid #e2e8f0;" onerror="this.src='assets/images/error-404.svg'" />`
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
            UI.showToast(res.success ? "Đã cập nhật trạng thái Banner!" : res.message || "Lỗi cập nhật", res.success ? "success" : "error");
            renderCmsTables();
          });
        });

        bannerTbody.querySelectorAll(".js-cms-edit-banner").forEach((btn) => {
          btn.addEventListener("click", () => {
            const id = btn.getAttribute("data-id");
            const target = CMS.getBanners(false).find((x) => String(x.id) === String(id));
            if (target) openCmsBannerModal(target);
          });
        });

        bannerTbody.querySelectorAll(".js-cms-del-banner").forEach((btn) => {
          btn.addEventListener("click", () => {
            const id = btn.getAttribute("data-id");
            UI.showConfirm("Bạn có chắc chắn muốn xóa Banner này?", async () => {
              const res = await CMS.deleteBannerAsync(id);
              UI.showToast(res.success ? "Đã xóa Banner!" : res.message || "Lỗi xóa", res.success ? "success" : "error");
              renderCmsTables();
            });
          });
        });
      }
    }
  }

  function openCmsBannerModal(banner) {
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
        UI.showToast(res.success ? "Đã lưu Banner lên MySQL thành công!" : res.message || "Lỗi lưu Banner", res.success ? "success" : "error");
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

  let promosEventsBound = false;
  let adminFlashSalesCache = [];
  let adminVouchersCache = [];
  let adminShowcasesCache = [];

  function toDatetimeLocalValue(isoStr, fallbackOffsetHours = 0) {
    const d = isoStr ? new Date(isoStr) : new Date(Date.now() + fallbackOffsetHours * 3600 * 1000);
    if (isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  async function renderPromosTab() {
    if (!promosEventsBound) {
      promosEventsBound = true;
      const addFsBtn = document.getElementById("btn-admin-add-flash-sale");
      if (addFsBtn) addFsBtn.addEventListener("click", () => openFlashSaleModal(null));
      const addNewBtn = document.getElementById("btn-admin-add-new-arrival");
      if (addNewBtn) addNewBtn.addEventListener("click", () => openHomeShowcaseModal("new_arrivals", null));
      const addBestBtn = document.getElementById("btn-admin-add-best-seller");
      if (addBestBtn) addBestBtn.addEventListener("click", () => openHomeShowcaseModal("best_sellers", null));
      const addVchBtn = document.getElementById("btn-admin-add-voucher");
      if (addVchBtn) addVchBtn.addEventListener("click", () => openVoucherModal(null));
    }

    if (!HKStore.MySQL) return;

    const [fsRes, hsRes, vchRes] = await Promise.all([
      HKStore.MySQL.adminFetchFlashSales(),
      HKStore.MySQL.adminFetchHomeShowcases(),
      HKStore.MySQL.adminFetchVouchers()
    ]);

    if (fsRes && fsRes.ok && fsRes.data && Array.isArray(fsRes.data.flashSales)) {
      adminFlashSalesCache = fsRes.data.flashSales;
    }
    if (hsRes && hsRes.ok && hsRes.data && Array.isArray(hsRes.data.items)) {
      adminShowcasesCache = hsRes.data.items;
    }
    if (vchRes && vchRes.ok && vchRes.data && Array.isArray(vchRes.data.vouchers)) {
      adminVouchersCache = vchRes.data.vouchers;
    }

    renderFlashSalesTable();
    renderHomeShowcaseTable("new_arrivals", "tbody-admin-new-arrivals");
    renderHomeShowcaseTable("best_sellers", "tbody-admin-best-sellers");
    renderVouchersTable();
  }

  function renderHomeShowcaseTable(section, tbodyId) {
    const tbody = document.getElementById(tbodyId);
    if (!tbody) return;

    const items = adminShowcasesCache.filter((x) => x.section === section);
    const sectionLabel = section === "best_sellers" ? "Sản phẩm bán chạy nhất" : "Sản phẩm mới về";

    if (!items.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted" style="padding:20px;">Chưa chọn sản phẩm thủ công cho mục ${sectionLabel} (Trang chủ đang hiển thị tự động).</td></tr>`;
      return;
    }

    tbody.innerHTML = items
      .map((item) => {
        const activeFs =
          HKStore.MySQL && typeof HKStore.MySQL.getActiveFlashSaleForProduct === "function"
            ? HKStore.MySQL.getActiveFlashSaleForProduct(item.productId)
            : null;
        const isFs = Boolean(activeFs && activeFs.salePrice < item.price);
        const curPrice = isFs ? Number(activeFs.salePrice) : Number(item.price);
        const origPrice = isFs
          ? Number(item.price)
          : item.originalPrice && item.originalPrice > item.price
          ? Number(item.originalPrice)
          : null;
        const hasSale = Boolean(origPrice && origPrice > curPrice);

        return `
          <tr>
            <td>
              <div style="display:flex; gap:8px; align-items:center;">
                <img src="${Storage.escapeHTML(item.image || "assets/images/error-404.svg")}" alt="" style="width:40px; height:52px; object-fit:cover; border-radius:4px; border:1px solid #e5e7eb;" onerror="this.onerror=null;this.src='assets/images/error-404.svg'" />
                <div>
                  <strong>${Storage.escapeHTML(item.productName || `SP #${item.productId}`)}</strong>
                  <div><small class="text-muted">ID SP: ${Storage.escapeHTML(item.productId)}</small></div>
                </div>
              </div>
            </td>
            <td>
              <div class="card-price-row" style="margin:0;">
                <span class="card-price ${hasSale ? "is-sale" : ""}" style="font-size:0.92rem;">${Storage.formatCurrency(curPrice)}</span>
                ${hasSale ? `<span class="card-price-original">${Storage.formatCurrency(origPrice)}</span>` : ""}
              </div>
            </td>
            <td><strong>#${Number(item.sortOrder || 0)}</strong></td>
            <td>
              <button type="button" class="btn btn-sm js-toggle-showcase" data-id="${Storage.escapeHTML(item.id)}" style="padding:4px 10px; font-size:0.74rem; background:${item.isActive ? "#dcfce7" : "#f1f5f9"}; color:${item.isActive ? "#166534" : "#64748b"}; border:1px solid ${item.isActive ? "#86efac" : "#cbd5e1"};">
                ${item.isActive ? "Đang hiện" : "Đang ẩn"}
              </button>
            </td>
            <td>
              <div style="display:flex; gap:6px;">
                <button type="button" class="btn btn-secondary btn-sm js-edit-showcase" data-id="${Storage.escapeHTML(item.id)}">Sửa</button>
                <button type="button" class="btn btn-danger btn-sm js-del-showcase" data-id="${Storage.escapeHTML(item.id)}">Gỡ</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll(".js-toggle-showcase").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-id");
        const target = adminShowcasesCache.find((x) => String(x.id) === String(id));
        if (!target) return;
        const res = await HKStore.MySQL.adminSaveHomeShowcase({ ...target, isActive: !target.isActive });
        if (res && res.ok) {
          UI.showToast("Đã cập nhật trạng thái hiển thị!", "success");
          await HKStore.MySQL.fetchHomeShowcases();
          renderPromosTab();
        } else {
          UI.showToast((res && res.data && res.data.message) || "Không thể cập nhật.", "error");
        }
      });
    });

    tbody.querySelectorAll(".js-edit-showcase").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const target = adminShowcasesCache.find((x) => String(x.id) === String(id));
        if (target) openHomeShowcaseModal(target.section, target);
      });
    });

    tbody.querySelectorAll(".js-del-showcase").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        UI.showConfirm(`Gỡ sản phẩm này khỏi mục "${sectionLabel}" trên Trang chủ?`, async () => {
          const res = await HKStore.MySQL.adminDeleteHomeShowcase(id);
          if (res && res.ok) {
            UI.showToast("Đã gỡ sản phẩm khỏi mục trưng bày!", "success");
            await HKStore.MySQL.fetchHomeShowcases();
            renderPromosTab();
          } else {
            UI.showToast((res && res.data && res.data.message) || "Không thể gỡ sản phẩm.", "error");
          }
        });
      });
    });
  }

  function openHomeShowcaseModal(section, existingItem) {
    const isEdit = Boolean(existingItem);
    const sectionLabel = section === "best_sellers" ? "Sản phẩm bán chạy nhất" : "Sản phẩm mới về";
    const activeProds = Products.getAll(false);
    const sameSectionCount = adminShowcasesCache.filter((x) => x.section === section).length;
    const item = existingItem || {
      section,
      productId: activeProds[0] ? activeProds[0].id : "",
      sortOrder: sameSectionCount + 1,
      isActive: true
    };

    const modalHtml = `
      <form id="admin-showcase-form" style="display:flex; flex-direction:column; gap:12px;">
        <div class="form-group">
          <label class="form-label">Mục hiển thị trên Trang chủ</label>
          <select id="hs-section" class="form-control">
            <option value="new_arrivals" ${item.section === "new_arrivals" ? "selected" : ""}>Sản phẩm mới về</option>
            <option value="best_sellers" ${item.section === "best_sellers" ? "selected" : ""}>Sản phẩm bán chạy nhất</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Chọn sản phẩm trưng bày <span class="required">*</span></label>
          <select id="hs-product-id" class="form-control">
            ${activeProds
              .map(
                (p) =>
                  `<option value="${Storage.escapeHTML(p.id)}" ${String(item.productId) === String(p.id) ? "selected" : ""}>${Storage.escapeHTML(p.name)} (${Storage.formatCurrency(p.price)})</option>`
              )
              .join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Thứ tự hiển thị (số nhỏ đứng trước)</label>
          <input type="number" id="hs-sort-order" class="form-control" min="0" step="1" value="${Number(item.sortOrder || 0)}" />
        </div>
        <label style="display:flex; align-items:center; gap:8px; font-size:0.86rem; font-weight:600; cursor:pointer;">
          <input type="checkbox" id="hs-is-active" ${item.isActive !== false ? "checked" : ""} />
          Hiển thị ngay trên Trang chủ
        </label>
      </form>
    `;

    const modal = UI.showModal({
      title: isEdit ? `Chỉnh sửa: ${sectionLabel}` : `Thêm sản phẩm vào "${sectionLabel}"`,
      content: modalHtml,
      confirmText: isEdit ? "Lưu thay đổi" : "Thêm vào Trang chủ",
      onConfirm: async () => {
        const nextSection = document.getElementById("hs-section").value;
        const productId = document.getElementById("hs-product-id").value;
        const sortOrder = parseInt(document.getElementById("hs-sort-order").value, 10) || 0;
        const isActive = document.getElementById("hs-is-active").checked;

        if (!productId) {
          UI.showToast("Vui lòng chọn sản phẩm.", "error");
          return false;
        }

        const payload = {
          ...(isEdit ? { id: item.id } : {}),
          section: nextSection,
          productId,
          sortOrder,
          isActive
        };

        const res = await HKStore.MySQL.adminSaveHomeShowcase(payload);
        if (res && !res.networkError && res.ok) {
          UI.showToast(res.data.message || "Đã lưu cấu hình trưng bày!", "success");
          await HKStore.MySQL.fetchHomeShowcases();
          modal.close();
          renderPromosTab();
        } else {
          UI.showToast((res && res.data && res.data.message) || "Không thể lưu sản phẩm trưng bày.", "error");
          return false;
        }
      }
    });
  }

  function renderFlashSalesTable() {
    const tbody = document.getElementById("tbody-admin-flash-sales");
    if (!tbody) return;

    if (!adminFlashSalesCache.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center text-muted" style="padding:20px;">Chưa có sản phẩm nào trong sự kiện Flash Sale.</td></tr>`;
      return;
    }

    const now = Date.now();
    tbody.innerHTML = adminFlashSalesCache
      .map((fs) => {
        const startTs = fs.startsAt ? new Date(fs.startsAt).getTime() : 0;
        const endTs = fs.endsAt ? new Date(fs.endsAt).getTime() : 0;
        const isExpired = endTs && now > endTs;
        const isUpcoming = startTs && now < startTs;
        const statusLabel = !fs.isActive
          ? "Đang tắt"
          : isExpired
          ? "Đã kết thúc"
          : isUpcoming
          ? "Sắp diễn ra"
          : "Đang chạy";
        const statusStyle =
          fs.isActive && !isExpired && !isUpcoming
            ? "background:#dcfce7; color:#166534; border:1px solid #86efac;"
            : "background:#f1f5f9; color:#64748b; border:1px solid #cbd5e1;";

        return `
          <tr>
            <td>
              <div style="display:flex; gap:8px; align-items:center;">
                <img src="${Storage.escapeHTML(fs.image || "assets/images/error-404.svg")}" alt="" style="width:40px; height:52px; object-fit:cover; border-radius:4px; border:1px solid #e5e7eb;" onerror="this.onerror=null;this.src='assets/images/error-404.svg'" />
                <div>
                  <strong>${Storage.escapeHTML(fs.productName || `SP #${fs.productId}`)}</strong>
                  <div><small class="text-muted">ID SP: ${Storage.escapeHTML(fs.productId)}</small></div>
                </div>
              </div>
            </td>
            <td><strong>${Storage.escapeHTML(fs.title)}</strong></td>
            <td>
              <div class="card-price-row" style="margin:0;">
                <span class="card-price is-sale">${Storage.formatCurrency(fs.salePrice)}</span>
                <span class="card-price-original">${Storage.formatCurrency(fs.originalPrice)}</span>
              </div>
            </td>
            <td>
              <strong>${fs.flashSoldCount}/${fs.flashStockLimit}</strong> suất
              <div><small class="text-muted">Còn ${fs.remaining} suất</small></div>
            </td>
            <td>
              <div style="font-size:0.78rem;">Từ: ${fs.startsAt ? Storage.formatDate(fs.startsAt) : "—"}</div>
              <div style="font-size:0.78rem;">Đến: ${fs.endsAt ? Storage.formatDate(fs.endsAt) : "—"}</div>
            </td>
            <td>
              <button type="button" class="btn btn-sm js-toggle-flash-sale" data-id="${Storage.escapeHTML(fs.id)}" style="padding:4px 10px; font-size:0.74rem; ${statusStyle}">
                ${statusLabel}
              </button>
            </td>
            <td>
              <div style="display:flex; gap:6px;">
                <button type="button" class="btn btn-secondary btn-sm js-edit-flash-sale" data-id="${Storage.escapeHTML(fs.id)}">Sửa</button>
                <button type="button" class="btn btn-danger btn-sm js-del-flash-sale" data-id="${Storage.escapeHTML(fs.id)}">Xóa</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll(".js-toggle-flash-sale").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-id");
        const target = adminFlashSalesCache.find((x) => String(x.id) === String(id));
        if (!target) return;
        const res = await HKStore.MySQL.adminSaveFlashSale({ ...target, isActive: !target.isActive });
        if (res && res.ok) {
          UI.showToast("Đã cập nhật trạng thái Flash Sale!", "success");
          await HKStore.MySQL.fetchActiveFlashSales();
          renderPromosTab();
        } else {
          UI.showToast((res && res.data && res.data.message) || "Không thể cập nhật Flash Sale.", "error");
        }
      });
    });

    tbody.querySelectorAll(".js-edit-flash-sale").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const target = adminFlashSalesCache.find((x) => String(x.id) === String(id));
        if (target) openFlashSaleModal(target);
      });
    });

    tbody.querySelectorAll(".js-del-flash-sale").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        UI.showConfirm("Bạn có chắc chắn muốn xóa sản phẩm này khỏi Flash Sale?", async () => {
          const res = await HKStore.MySQL.adminDeleteFlashSale(id);
          if (res && res.ok) {
            UI.showToast("Đã xóa chương trình Flash Sale!", "success");
            await HKStore.MySQL.fetchActiveFlashSales();
            renderPromosTab();
          } else {
            UI.showToast((res && res.data && res.data.message) || "Không thể xóa Flash Sale.", "error");
          }
        });
      });
    });
  }

  function openFlashSaleModal(fsItem) {
    const isEdit = Boolean(fsItem);
    const activeProds = Products.getAll(false);
    const fs = fsItem || {
      productId: activeProds[0] ? activeProds[0].id : "",
      title: "FLASH SALE KHUNG GIỜ VÀNG",
      salePrice: "",
      flashStockLimit: 20,
      flashSoldCount: 0,
      startsAt: null,
      endsAt: null,
      isActive: true
    };

    const modalHtml = `
      <form id="admin-flash-sale-form" style="display:flex; flex-direction:column; gap:12px;">
        <div class="form-group">
          <label class="form-label">Chọn sản phẩm áp dụng Flash Sale <span class="required">*</span></label>
          <select id="fs-product-id" class="form-control">
            ${activeProds
              .map(
                (p) =>
                  `<option value="${Storage.escapeHTML(p.id)}" data-price="${p.price}" ${String(fs.productId) === String(p.id) ? "selected" : ""}>${Storage.escapeHTML(p.name)} (Giá gốc: ${Storage.formatCurrency(p.price)})</option>`
              )
              .join("")}
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Tên đợt sự kiện Flash Sale</label>
          <input type="text" id="fs-title" class="form-control" value="${Storage.escapeHTML(fs.title || "FLASH SALE KHUNG GIỜ VÀNG")}" placeholder="VD: FLASH SALE 12.12 SIÊU HỜI" />
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div class="form-group">
            <label class="form-label">Giá Flash Sale (VND) <span class="required">*</span></label>
            <input type="number" id="fs-sale-price" class="form-control" min="1000" step="1000" value="${fs.salePrice || ""}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Giới hạn số suất Flash Sale <span class="required">*</span></label>
            <input type="number" id="fs-stock-limit" class="form-control" min="1" step="1" value="${fs.flashStockLimit || 20}" required />
          </div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div class="form-group">
            <label class="form-label">Bắt đầu lúc <span class="required">*</span></label>
            <input type="datetime-local" id="fs-starts-at" class="form-control" value="${toDatetimeLocalValue(fs.startsAt, 0)}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Kết thúc lúc <span class="required">*</span></label>
            <input type="datetime-local" id="fs-ends-at" class="form-control" value="${toDatetimeLocalValue(fs.endsAt, 48)}" required />
          </div>
        </div>
        <label style="display:flex; align-items:center; gap:8px; font-size:0.86rem; font-weight:600; cursor:pointer;">
          <input type="checkbox" id="fs-is-active" ${fs.isActive !== false ? "checked" : ""} />
          Kích hoạt chạy chương trình Flash Sale này
        </label>
      </form>
    `;

    const modal = UI.showModal({
      title: isEdit ? "Chỉnh sửa sự kiện Flash Sale" : "Thêm sản phẩm vào Flash Sale",
      content: modalHtml,
      confirmText: isEdit ? "Lưu thay đổi" : "Tạo Flash Sale",
      onConfirm: async () => {
        const productId = document.getElementById("fs-product-id").value;
        const title = document.getElementById("fs-title").value.trim() || "FLASH SALE SỰ KIỆN";
        const salePrice = Number(document.getElementById("fs-sale-price").value);
        const flashStockLimit = parseInt(document.getElementById("fs-stock-limit").value, 10);
        const startsAtVal = document.getElementById("fs-starts-at").value;
        const endsAtVal = document.getElementById("fs-ends-at").value;
        const isActive = document.getElementById("fs-is-active").checked;

        if (!productId || !salePrice || !flashStockLimit || !endsAtVal) {
          UI.showToast("Vui lòng nhập đầy đủ sản phẩm, giá sale, số suất và thời gian kết thúc.", "error");
          return false;
        }

        const payload = {
          ...(isEdit ? { id: fs.id } : {}),
          productId,
          title,
          salePrice,
          flashStockLimit,
          startsAt: startsAtVal ? new Date(startsAtVal).toISOString() : new Date().toISOString(),
          endsAt: new Date(endsAtVal).toISOString(),
          isActive
        };

        const res = await HKStore.MySQL.adminSaveFlashSale(payload);
        if (res && !res.networkError && res.ok) {
          UI.showToast(res.data.message || "Đã lưu Flash Sale!", "success");
          await HKStore.MySQL.fetchActiveFlashSales();
          modal.close();
          renderPromosTab();
        } else {
          UI.showToast((res && res.data && res.data.message) || "Không thể lưu Flash Sale.", "error");
          return false;
        }
      }
    });
  }

  function renderVouchersTable() {
    const tbody = document.getElementById("tbody-admin-vouchers");
    if (!tbody) return;

    if (!adminVouchersCache.length) {
      tbody.innerHTML = `<tr><td colspan="8" class="text-center text-muted" style="padding:20px;">Chưa có mã Voucher nào.</td></tr>`;
      return;
    }

    tbody.innerHTML = adminVouchersCache
      .map((v) => {
        const discountDesc =
          v.discountType === "percent"
            ? `Giảm ${v.discountValue}%${v.maxDiscount ? ` (tối đa ${Storage.formatCurrency(v.maxDiscount)})` : ""}`
            : v.discountType === "freeship"
            ? `Freeship (${Storage.formatCurrency(v.discountValue)})`
            : `Giảm ${Storage.formatCurrency(v.discountValue)}`;

        return `
          <tr>
            <td><code style="font-weight:800; font-size:0.86rem; background:#f3f4f6; padding:3px 7px; border-radius:4px;">${Storage.escapeHTML(v.code)}</code></td>
            <td>${Storage.escapeHTML(v.title)}</td>
            <td><strong>${discountDesc}</strong></td>
            <td class="tabular-nums">${Storage.formatCurrency(v.minOrderAmount)}</td>
            <td><strong>${v.usedCount}/${v.usageLimit}</strong></td>
            <td>
              <div style="font-size:0.76rem;">Từ: ${v.startsAt ? Storage.formatDate(v.startsAt) : "Luôn mở"}</div>
              <div style="font-size:0.76rem;">Đến: ${v.endsAt ? Storage.formatDate(v.endsAt) : "Không giới hạn"}</div>
            </td>
            <td>
              <button type="button" class="btn btn-sm js-toggle-voucher" data-id="${Storage.escapeHTML(v.id)}" style="padding:4px 10px; font-size:0.74rem; background:${v.isActive ? "#dcfce7" : "#f1f5f9"}; color:${v.isActive ? "#166534" : "#64748b"}; border:1px solid ${v.isActive ? "#86efac" : "#cbd5e1"};">
                ${v.isActive ? "Đang bật" : "Đang tắt"}
              </button>
            </td>
            <td>
              <div style="display:flex; gap:6px;">
                <button type="button" class="btn btn-secondary btn-sm js-edit-voucher" data-id="${Storage.escapeHTML(v.id)}">Sửa</button>
                <button type="button" class="btn btn-danger btn-sm js-del-voucher" data-id="${Storage.escapeHTML(v.id)}">Xóa</button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll(".js-toggle-voucher").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-id");
        const target = adminVouchersCache.find((x) => String(x.id) === String(id));
        if (!target) return;
        const res = await HKStore.MySQL.adminSaveVoucher({ ...target, isActive: !target.isActive });
        if (res && res.ok) {
          UI.showToast("Đã cập nhật trạng thái Voucher!", "success");
          renderPromosTab();
        } else {
          UI.showToast((res && res.data && res.data.message) || "Không thể cập nhật Voucher.", "error");
        }
      });
    });

    tbody.querySelectorAll(".js-edit-voucher").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const target = adminVouchersCache.find((x) => String(x.id) === String(id));
        if (target) openVoucherModal(target);
      });
    });

    tbody.querySelectorAll(".js-del-voucher").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        UI.showConfirm("Bạn có chắc chắn muốn xóa mã Voucher này?", async () => {
          const res = await HKStore.MySQL.adminDeleteVoucher(id);
          if (res && res.ok) {
            UI.showToast("Đã xóa mã Voucher!", "success");
            renderPromosTab();
          } else {
            UI.showToast((res && res.data && res.data.message) || "Không thể xóa Voucher.", "error");
          }
        });
      });
    });
  }

  function openVoucherModal(vItem) {
    const isEdit = Boolean(vItem);
    const v = vItem || {
      code: "",
      title: "",
      discountType: "percent",
      discountValue: 10,
      maxDiscount: 100000,
      minOrderAmount: 300000,
      usageLimit: 100,
      startsAt: null,
      endsAt: null,
      isActive: true
    };

    const modalHtml = `
      <form id="admin-voucher-form" style="display:flex; flex-direction:column; gap:12px;">
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div class="form-group">
            <label class="form-label">Mã Voucher <span class="required">*</span></label>
            <input type="text" id="vch-code" class="form-control" style="text-transform:uppercase; font-family:monospace; font-weight:700;" value="${Storage.escapeHTML(v.code)}" placeholder="VD: SALE2026" required />
          </div>
          <div class="form-group">
            <label class="form-label">Loại giảm giá <span class="required">*</span></label>
            <select id="vch-type" class="form-control">
              <option value="percent" ${v.discountType === "percent" ? "selected" : ""}>Giảm theo phần trăm (%)</option>
              <option value="fixed" ${v.discountType === "fixed" ? "selected" : ""}>Giảm số tiền cố định (VND)</option>
              <option value="freeship" ${v.discountType === "freeship" ? "selected" : ""}>Miễn phí vận chuyển (VND)</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Mô tả ngắn hiển thị cho khách</label>
          <input type="text" id="vch-title" class="form-control" value="${Storage.escapeHTML(v.title)}" placeholder="VD: Giảm 15% tối đa 100K cho đơn từ 400K" />
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px;">
          <div class="form-group">
            <label class="form-label">Giá trị giảm <span class="required">*</span></label>
            <input type="number" id="vch-value" class="form-control" min="1" value="${v.discountValue || ""}" required />
          </div>
          <div class="form-group">
            <label class="form-label">Giảm tối đa (VND)</label>
            <input type="number" id="vch-max" class="form-control" min="0" step="1000" value="${v.maxDiscount !== null && v.maxDiscount !== undefined ? v.maxDiscount : ""}" placeholder="Bỏ trống nếu không giới hạn" />
          </div>
          <div class="form-group">
            <label class="form-label">Đơn tối thiểu (VND)</label>
            <input type="number" id="vch-min" class="form-control" min="0" step="1000" value="${v.minOrderAmount || 0}" />
          </div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:10px;">
          <div class="form-group">
            <label class="form-label">Giới hạn lượt dùng</label>
            <input type="number" id="vch-limit" class="form-control" min="1" value="${v.usageLimit || 100}" />
          </div>
          <div class="form-group">
            <label class="form-label">Bắt đầu</label>
            <input type="datetime-local" id="vch-starts" class="form-control" value="${toDatetimeLocalValue(v.startsAt, 0)}" />
          </div>
          <div class="form-group">
            <label class="form-label">Kết thúc</label>
            <input type="datetime-local" id="vch-ends" class="form-control" value="${toDatetimeLocalValue(v.endsAt, 24 * 30)}" />
          </div>
        </div>
        <label style="display:flex; align-items:center; gap:8px; font-size:0.86rem; font-weight:600; cursor:pointer;">
          <input type="checkbox" id="vch-active" ${v.isActive !== false ? "checked" : ""} />
          Kích hoạt mã Voucher ngay
        </label>
      </form>
    `;

    const modal = UI.showModal({
      title: isEdit ? `Chỉnh sửa Voucher: ${v.code}` : "Tạo mã Voucher mới",
      content: modalHtml,
      confirmText: isEdit ? "Lưu thay đổi" : "Tạo mã Voucher",
      onConfirm: async () => {
        const code = document.getElementById("vch-code").value.trim().toUpperCase();
        const discountType = document.getElementById("vch-type").value;
        const title = document.getElementById("vch-title").value.trim();
        const discountValue = Number(document.getElementById("vch-value").value);
        const maxVal = document.getElementById("vch-max").value.trim();
        const maxDiscount = maxVal !== "" ? Number(maxVal) : null;
        const minOrderAmount = Number(document.getElementById("vch-min").value) || 0;
        const usageLimit = parseInt(document.getElementById("vch-limit").value, 10) || 100;
        const startsVal = document.getElementById("vch-starts").value;
        const endsVal = document.getElementById("vch-ends").value;
        const isActive = document.getElementById("vch-active").checked;

        if (!code || code.length < 3 || !discountValue) {
          UI.showToast("Vui lòng nhập mã Voucher (>= 3 ký tự) và giá trị giảm hợp lệ.", "error");
          return false;
        }

        const payload = {
          ...(isEdit ? { id: v.id } : {}),
          code,
          title,
          discountType,
          discountValue,
          maxDiscount,
          minOrderAmount,
          usageLimit,
          startsAt: startsVal ? new Date(startsVal).toISOString() : null,
          endsAt: endsVal ? new Date(endsVal).toISOString() : null,
          isActive
        };

        const res = await HKStore.MySQL.adminSaveVoucher(payload);
        if (res && !res.networkError && res.ok) {
          UI.showToast(res.data.message || "Đã lưu mã Voucher!", "success");
          modal.close();
          renderPromosTab();
        } else {
          UI.showToast((res && res.data && res.data.message) || "Không thể lưu mã Voucher.", "error");
          return false;
        }
      }
    });
  }

  document.addEventListener("DOMContentLoaded", initAdminPage);
})();
