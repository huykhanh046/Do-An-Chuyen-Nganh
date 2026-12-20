(function () {
  "use strict";

  const Storage = HKStore.Storage;
  const Products = HKStore.Products;
  const Cart = HKStore.Cart;
  const UI = HKStore.UI;

  let currentProduct = null;
  let selectedSize = null;
  let selectedColor = null;
  let currentQuantity = 1;
  let stickyBarRef = null;

  async function initProductPage() {
    if (HKStore.MySQL && HKStore.MySQL.ready) {
      await HKStore.MySQL.ready;
    }
    UI.initCommonUI("products");

    const productId = Storage.getUrlParam("id");
    if (!productId) {
      renderNotFound("Không tìm thấy mã sản phẩm yêu cầu.");
      return;
    }

    function loadAndRenderProduct() {
      currentProduct = Products.getById(productId);
      if (!currentProduct || currentProduct.status === "archived") {
        renderNotFound("Sản phẩm không tồn tại hoặc đã ngừng kinh doanh.");
        return;
      }

      if (HKStore.Features && HKStore.Features.recordRecentlyViewed) {
        HKStore.Features.recordRecentlyViewed(currentProduct.id);
      }

      renderProductDetail();
      renderRelatedProducts();

      const needsFullImages =
        currentProduct &&
        (currentProduct.hasMoreImages ||
          (Number(currentProduct.imageCount) || 0) > (currentProduct.images || []).length);
      if (needsFullImages && HKStore.MySQL && typeof HKStore.MySQL.fetchProductDetail === "function") {
        const targetId = currentProduct.id;
        HKStore.MySQL.fetchProductDetail(targetId).then((res) => {
          if (res && res.ok && res.data && res.data.product && currentProduct && String(currentProduct.id) === String(targetId)) {
            const fullImages = Array.isArray(res.data.product.images) ? res.data.product.images : [];
            if (fullImages.length > (currentProduct.images || []).length) {
              currentProduct = { ...currentProduct, images: fullImages, hasMoreImages: false };
              const thumbsWrap = document.getElementById("detail-thumbs-wrap");
              if (thumbsWrap) {
                thumbsWrap.innerHTML = fullImages
                  .map(
                    (img, idx) => `
                  <button type="button" class="thumb-item ${idx === 0 ? "active" : ""}" data-img="${img}" aria-label="Xem ảnh ${idx + 1}" aria-pressed="${idx === 0 ? "true" : "false"}">
                    <img src="${img}" alt="${Storage.escapeHTML(currentProduct.name)} - Ảnh ${idx + 1}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='assets/images/error-404.svg'" />
                  </button>`
                  )
                  .join("");
                thumbsWrap.querySelectorAll(".thumb-item").forEach((thumb) => {
                  thumb.addEventListener("click", () => {
                    const nextSrc = thumb.getAttribute("data-img");
                    if (thumb.classList.contains("active")) return;
                    swapMainGalleryImage(nextSrc);
                  });
                });
              }
            }
          }
        });
      }
    }

    loadAndRenderProduct();

    window.addEventListener("hkstore:mysql-synced", (e) => {
      if (!currentProduct || (e && e.detail && e.detail.changed)) {
        loadAndRenderProduct();
      }
    });
  }

  function renderNotFound(message) {
    const layout = document.getElementById("product-detail-layout");
    if (layout) {
      const activeProducts = Products.getAll(false).slice(0, 4);

      layout.innerHTML = `
        <div class="empty-state" style="grid-column: 1 / -1; padding: 48px 20px;">
          <h1 style="font-size: 1.5rem; font-weight: 800; text-transform: uppercase;">Sản phẩm không còn trên hệ thống</h1>
          <p class="text-muted" style="margin-top: 8px; max-width: 500px; margin-left: auto; margin-right: auto;">
            ${Storage.escapeHTML(message)} Sản phẩm này có thể đã bị xóa hoặc ngừng kinh doanh trong hệ thống quản trị.
          </p>
          <a href="products.html" class="btn btn-primary" style="margin-top: 20px;">Xem tất cả sản phẩm đang bán</a>
        </div>

        ${
          activeProducts.length > 0
            ? `
          <div style="grid-column: 1 / -1; margin-top: 24px;">
            <h2 class="section-title" style="font-size: 1.2rem; margin-bottom: 16px;">GỢI Ý CÁC SẢN PHẨM KHÁC ĐANG CÓ SẴN</h2>
            <div class="products-grid">
              ${activeProducts.map((p) => UI.renderProductCard(p)).join("")}
            </div>
          </div>
        `
            : ""
        }
      `;
      UI.initNumberCounters(layout);
      UI.initScrollReveals(layout);
    }
  }

  function swapMainGalleryImage(nextSrc) {
    const mainImg = document.getElementById("detail-main-img");
    const thumbsWrap = document.getElementById("detail-thumbs-wrap");
    if (!mainImg || !nextSrc || mainImg.getAttribute("src") === nextSrc) return;

    if (thumbsWrap) {
      thumbsWrap.querySelectorAll(".thumb-item").forEach((t) => {
        const isMatch = t.getAttribute("data-img") === nextSrc;
        t.classList.toggle("active", isMatch);
        t.setAttribute("aria-pressed", isMatch ? "true" : "false");
      });
    }

    if (UI.shouldReduceMotion && UI.shouldReduceMotion()) {
      mainImg.src = nextSrc;
    } else {
      mainImg.classList.add("img-swapping");
      setTimeout(() => {
        mainImg.src = nextSrc;
        requestAnimationFrame(() => {
          mainImg.classList.remove("img-swapping");
        });
      }, 85);
    }
  }

  function getCareInstruction(product) {
    const mat = Storage.normalizeText(product.material || "");
    if (product.category === "phu-kien" || mat.includes("da") || mat.includes("pu") || mat.includes("kim loai") || mat.includes("canvas")) {
      return "Lau nhẹ bề mặt bằng khăn ẩm mềm, tránh ngâm nước hoặc giặt máy, bảo quản nơi khô thoáng.";
    }
    if (mat.includes("denim") || mat.includes("jean") || mat.includes("wash")) {
      return "Giặt riêng ở 1–2 lần đầu với nước lạnh, lộn trái sản phẩm và phơi bóng râm để giữ hiệu ứng wash bền màu.";
    }
    if (product.category === "ao-khoac" || mat.includes("du") || mat.includes("nylon") || mat.includes("parachute")) {
      return "Giặt tay hoặc giặt máy chế độ nhẹ trong túi giặt, kéo kín khóa kéo, không ủi trực tiếp ở nhiệt độ cao.";
    }
    return "Giặt nhẹ dưới 30°C, lộn trái khi giặt, không dùng thuốc tẩy mạnh và không sấy nhiệt cao để giữ form đứng chuẩn.";
  }

  function renderProductDetail() {
    const p = currentProduct;

    document.title = `${p.name} | HK Store`;

    const breadcrumbTitle = document.getElementById("breadcrumb-product-name");
    const breadcrumbCat = document.getElementById("breadcrumb-category-link");
    if (breadcrumbTitle) breadcrumbTitle.textContent = p.name;
    if (breadcrumbCat) {
      breadcrumbCat.textContent = p.categoryName;
      breadcrumbCat.href = `products.html?category=${p.category}`;
    }

    const mainImg = document.getElementById("detail-main-img");
    const thumbsWrap = document.getElementById("detail-thumbs-wrap");
    const images = p.images && p.images.length > 0 ? p.images : ["assets/images/error-404.svg"];

    if (mainImg) {
      mainImg.src = images[0];
      mainImg.alt = p.name;
    }

    if (thumbsWrap) {
      thumbsWrap.innerHTML = images
        .map(
          (img, idx) => `
        <button type="button" class="thumb-item ${idx === 0 ? "active" : ""}" data-img="${img}" aria-label="Xem ảnh ${idx + 1}" aria-pressed="${idx === 0 ? "true" : "false"}">
          <img src="${img}" alt="${Storage.escapeHTML(p.name)} - Ảnh ${idx + 1}" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='assets/images/error-404.svg'" />
        </button>`
        )
        .join("");

      thumbsWrap.querySelectorAll(".thumb-item").forEach((thumb) => {
        thumb.addEventListener("click", () => {
          const nextSrc = thumb.getAttribute("data-img");
          if (thumb.classList.contains("active")) return;
          swapMainGalleryImage(nextSrc);
        });
      });
    }

    const mainImgWrap = document.getElementById("detail-main-img-wrap");
    if (mainImgWrap) {
      mainImgWrap.addEventListener("click", () => {
        if (!mainImg) return;
        UI.showModal({
          title: p.name,
          content: `<img src="${mainImg.src}" alt="${Storage.escapeHTML(p.name)}" class="hk-lightbox-img" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='assets/images/error-404.svg'" />`,
          showFooter: false,
          extraClass: "hk-lightbox-modal"
        });
      });
    }

    const titleEl = document.getElementById("detail-title");
    const priceEl = document.getElementById("detail-price");
    const originalPriceEl = document.getElementById("detail-price-original");
    const descEl = document.getElementById("detail-desc");
    const materialEl = document.getElementById("detail-material");
    const fitEl = document.getElementById("detail-fit");
    const careEl = document.getElementById("detail-care");
    const ratingEl = document.getElementById("detail-rating");

    function applyProductPriceUI(productObj) {
      const activeFs =
        HKStore.MySQL && typeof HKStore.MySQL.getActiveFlashSaleForProduct === "function"
          ? HKStore.MySQL.getActiveFlashSaleForProduct(productObj.id)
          : null;
      const isFlashSale = Boolean(activeFs && activeFs.salePrice < productObj.price);
      const displayPrice = isFlashSale ? Number(activeFs.salePrice) : Number(productObj.price);
      const displayOriginal = isFlashSale
        ? Number(productObj.price)
        : productObj.originalPrice && productObj.originalPrice > productObj.price
        ? Number(productObj.originalPrice)
        : null;
      const hasDiscount = Boolean(displayOriginal && displayOriginal > displayPrice);

      if (priceEl) {
        priceEl.classList.toggle("is-sale", hasDiscount);
        priceEl.setAttribute("data-counter", displayPrice);
        UI.animateNumberCounter(priceEl, displayPrice, 650);
      }
      if (originalPriceEl) {
        if (hasDiscount) {
          originalPriceEl.textContent = Storage.formatCurrency(displayOriginal);
          originalPriceEl.style.display = "inline";
        } else {
          originalPriceEl.style.display = "none";
        }
      }

      const priceBox = priceEl ? priceEl.closest(".detail-price-box") : null;
      if (priceBox) {
        let fsBadge = priceBox.querySelector(".js-detail-flash-pill");
        if (isFlashSale) {
          const discPct = Math.round(((displayOriginal - displayPrice) / displayOriginal) * 100);
          if (!fsBadge) {
            fsBadge = document.createElement("span");
            fsBadge.className = "detail-flash-pill js-detail-flash-pill";
            priceBox.appendChild(fsBadge);
          }
          fsBadge.textContent = `FLASH SALE -${discPct}% · Còn ${activeFs.remaining}/${activeFs.flashStockLimit} suất`;
        } else if (fsBadge) {
          fsBadge.remove();
        }
      }

      return { displayPrice, displayOriginal };
    }

    if (titleEl) titleEl.textContent = p.name;
    const initialPricing = applyProductPriceUI(p);
    if (HKStore.MySQL && typeof HKStore.MySQL.fetchActiveFlashSales === "function") {
      HKStore.MySQL.fetchActiveFlashSales().then(() => {
        if (currentProduct && String(currentProduct.id) === String(p.id)) {
          applyProductPriceUI(currentProduct);
        }
      });
    }
    if (descEl) descEl.textContent = p.description;
    if (materialEl) materialEl.textContent = p.material || "100% Cotton cao cấp";
    if (fitEl) fitEl.textContent = p.fit || "Standard Oversize";
    if (careEl) careEl.textContent = getCareInstruction(p);
    if (ratingEl) {
      ratingEl.innerHTML = `<span class="star" aria-hidden="true">★</span> ${p.rating || "5.0"} <span class="text-muted">(${p.reviewCount || 0} đánh giá)</span>`;
    }

    setupVariantPickers();

    setupQuantityControl();

    setupActionButtons();

    const sizeGuideLink = document.getElementById("btn-size-guide");
    if (sizeGuideLink) {
      sizeGuideLink.addEventListener("click", (e) => {
        e.preventDefault();
        UI.showPolicyModal("guide");
      });
    }

    if (HKStore.Features) {
      if (HKStore.Features.mountProductSizeAdvisor) {
        HKStore.Features.mountProductSizeAdvisor(p, (recommendedSz) => {
          const btn = document.querySelector(`.js-size-btn[data-size="${recommendedSz}"]`);
          if (btn) btn.click();
        });
      }
      if (HKStore.Features.mountProductStickyBar) {
        const effectiveProd = {
          ...p,
          price: initialPricing.displayPrice,
          originalPrice: initialPricing.displayOriginal || p.originalPrice
        };
        stickyBarRef = HKStore.Features.mountProductStickyBar(effectiveProd, () => ({
          size: selectedSize,
          color: selectedColor
        }));
      }
    }
  }

  function setupVariantPickers() {
    const p = currentProduct;
    const variants = p.variants || [];

    const sizeSet = new Set();
    const colorMap = new Map();

    variants.forEach((v) => {
      sizeSet.add(v.size);
      if (!colorMap.has(v.colorName)) {
        colorMap.set(v.colorName, v.colorCode || "#111111");
      }
    });

    const sizes = Array.from(sizeSet);
    const colors = Array.from(colorMap.entries()).map(([name, code]) => ({ name, code }));

    const firstInStockVariant = variants.find((v) => Number(v.stock) > 0) || variants[0];
    if (firstInStockVariant) {
      selectedSize = firstInStockVariant.size;
      selectedColor = firstInStockVariant.colorName;
    }

    const sizeContainer = document.getElementById("size-picker-container");
    if (sizeContainer) {
      sizeContainer.innerHTML = sizes
        .map(
          (s) => `<button type="button" class="variant-btn js-size-btn ${s === selectedSize ? "active" : ""}" data-size="${s}">${s}</button>`
        )
        .join("");

      sizeContainer.querySelectorAll(".js-size-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          sizeContainer.querySelectorAll(".js-size-btn").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          selectedSize = btn.getAttribute("data-size");
          updateVariantStockStatus();
        });
      });
    }

    const colorContainer = document.getElementById("color-picker-container");
    if (colorContainer) {
      colorContainer.innerHTML = colors
        .map(
          (c, cIdx) => `
        <button type="button" class="variant-btn js-color-btn ${c.name === selectedColor ? "active" : ""}" data-color="${Storage.escapeHTML(c.name)}" data-color-idx="${cIdx}">
          <span class="color-swatch-circle" style="background-color: ${Storage.escapeHTML(c.code)};"></span>
          ${Storage.escapeHTML(c.name)}
        </button>`
        )
        .join("");

      colorContainer.querySelectorAll(".js-color-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          colorContainer.querySelectorAll(".js-color-btn").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          selectedColor = btn.getAttribute("data-color");

          const cIdx = Number(btn.getAttribute("data-color-idx")) || 0;
          if (Array.isArray(p.images) && p.images[cIdx]) {
            swapMainGalleryImage(p.images[cIdx]);
          }
          updateVariantStockStatus();
        });
      });
    }

    updateVariantStockStatus();
  }

  function updateVariantStockStatus() {
    const p = currentProduct;
    const variants = p.variants || [];

    document.querySelectorAll(".js-size-btn").forEach((btn) => {
      const sz = btn.getAttribute("data-size");
      const v = variants.find((item) => item.size === sz && item.colorName === selectedColor);
      const out = !v || (Number(v.stock) || 0) <= 0;
      btn.classList.toggle("is-unavailable", out);
    });

    document.querySelectorAll(".js-color-btn").forEach((btn) => {
      const cl = btn.getAttribute("data-color");
      const v = variants.find((item) => item.size === selectedSize && item.colorName === cl);
      const out = !v || (Number(v.stock) || 0) <= 0;
      btn.classList.toggle("is-unavailable", out);
    });

    const matchedVariant = variants.find(
      (v) => v.size === selectedSize && v.colorName === selectedColor
    );

    const stockIndicator = document.getElementById("variant-stock-indicator");
    const addCartBtn = document.getElementById("btn-add-to-cart");
    const buyNowBtn = document.getElementById("btn-buy-now");
    const qtyInput = document.getElementById("input-qty");

    if (!matchedVariant) {
      if (stockIndicator) {
        stockIndicator.textContent = "Tổ hợp size và màu này hiện không có sẵn.";
        stockIndicator.className = "stock-indicator text-danger";
      }
      if (addCartBtn) addCartBtn.disabled = true;
      if (buyNowBtn) buyNowBtn.disabled = true;
      if (stickyBarRef) stickyBarRef.sync();
      return null;
    }

    const stock = Number(matchedVariant.stock) || 0;
    if (stock > 0 && currentQuantity > stock) {
      currentQuantity = stock;
      if (qtyInput) qtyInput.value = stock;
    }

    if (stock <= 0) {
      if (stockIndicator) {
        stockIndicator.textContent = "Hết hàng (Vui lòng chọn size hoặc màu khác)";
        stockIndicator.className = "stock-indicator text-danger";
      }
      if (addCartBtn) addCartBtn.disabled = true;
      if (buyNowBtn) buyNowBtn.disabled = true;
    } else if (stock <= 5) {
      if (stockIndicator) {
        stockIndicator.textContent = `Chỉ còn ${stock} sản phẩm trong kho (Sắp hết)`;
        stockIndicator.className = "stock-indicator text-warning";
      }
      if (addCartBtn) addCartBtn.disabled = false;
      if (buyNowBtn) buyNowBtn.disabled = false;
    } else {
      if (stockIndicator) {
        stockIndicator.textContent = `Còn hàng (${stock} sản phẩm có sẵn)`;
        stockIndicator.className = "stock-indicator text-success";
      }
      if (addCartBtn) addCartBtn.disabled = false;
      if (buyNowBtn) buyNowBtn.disabled = false;
    }

    if (stickyBarRef) stickyBarRef.sync();
    return matchedVariant;
  }

  function setupQuantityControl() {
    const minusBtn = document.getElementById("btn-qty-minus");
    const plusBtn = document.getElementById("btn-qty-plus");
    const input = document.getElementById("input-qty");

    if (!input) return;

    if (minusBtn) {
      minusBtn.addEventListener("click", () => {
        let val = parseInt(input.value, 10) || 1;
        if (val > 1) {
          val--;
          input.value = val;
          currentQuantity = val;
        }
      });
    }

    if (plusBtn) {
      plusBtn.addEventListener("click", () => {
        const variant = updateVariantStockStatus();
        const maxStock = variant ? Number(variant.stock) || 0 : 99;
        let val = parseInt(input.value, 10) || 1;
        if (val < maxStock) {
          val++;
          input.value = val;
          currentQuantity = val;
        } else {
          UI.showToast(`Bạn chỉ có thể đặt tối đa ${maxStock} sản phẩm`, "info");
        }
      });
    }

    input.addEventListener("change", () => {
      const variant = updateVariantStockStatus();
      const maxStock = variant ? Number(variant.stock) || 0 : 99;
      let val = parseInt(input.value, 10);
      if (isNaN(val) || val < 1) val = 1;
      if (val > maxStock) val = maxStock;
      input.value = val;
      currentQuantity = val;
    });
  }

  function setupActionButtons() {
    const addCartBtn = document.getElementById("btn-add-to-cart");
    const buyNowBtn = document.getElementById("btn-buy-now");
    const actionsWrap = document.querySelector(".detail-actions");

    if (
      actionsWrap &&
      HKStore.Features &&
      (!window.HK_FEATURE_FLAGS || window.HK_FEATURE_FLAGS.wishlist !== false) &&
      !actionsWrap.querySelector(".detail-wishlist-btn")
    ) {
      const saved = HKStore.Features.isWishlisted(currentProduct.id);
      const wishBtn = document.createElement("button");
      wishBtn.type = "button";
      wishBtn.className = `btn detail-wishlist-btn js-toggle-wishlist ${saved ? "is-active" : ""}`;
      wishBtn.setAttribute("data-product-id", currentProduct.id);
      wishBtn.setAttribute("aria-label", saved ? "Bỏ khỏi yêu thích" : "Thêm vào yêu thích");
      wishBtn.setAttribute("aria-pressed", saved ? "true" : "false");
      wishBtn.title = "Lưu vào danh sách yêu thích";
      wishBtn.innerHTML = `<svg style="width: 22px; height: 22px;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`;
      actionsWrap.appendChild(wishBtn);
    }

    if (addCartBtn) {
      addCartBtn.addEventListener("click", () => {
        const variant = updateVariantStockStatus();
        if (!variant || Number(variant.stock) <= 0) {
          UI.showToast("Biến thể này hiện đã hết hàng.", "error");
          return;
        }

        const res = Cart.addToCart(currentProduct.id, variant.id, currentQuantity);
        if (res.success) {
          if (
            HKStore.Features &&
            HKStore.Features.openMiniCart &&
            (!window.HK_FEATURE_FLAGS || window.HK_FEATURE_FLAGS.miniCartDrawer !== false)
          ) {
            HKStore.Features.openMiniCart();
          } else {
            UI.showToast(res.message, "success");
          }
        } else {
          UI.showToast(res.message, "error");
        }
      });
    }

    if (buyNowBtn) {
      buyNowBtn.addEventListener("click", () => {
        const variant = updateVariantStockStatus();
        if (!variant || Number(variant.stock) <= 0) {
          UI.showToast("Biến thể này hiện đã hết hàng.", "error");
          return;
        }

        const res = Cart.addToCart(currentProduct.id, variant.id, currentQuantity);
        if (res.success) {
          window.location.href = "checkout.html";
        } else {
          UI.showToast(res.message, "error");
        }
      });
    }
  }

  function renderRelatedProducts() {
    const container = document.getElementById("related-products-grid");
    if (!container) return;

    const all = Products.getAll(false);
    const related = all
      .filter((p) => p.category === currentProduct.category && p.id !== currentProduct.id)
      .slice(0, 4);

    if (related.length === 0) {
      container.parentElement.style.display = "none";
      return;
    }

    container.innerHTML = related.map((p) => UI.renderProductCard(p)).join("");

    UI.initNumberCounters(container);
    UI.initScrollReveals(container);
  }

  document.addEventListener("DOMContentLoaded", initProductPage);
})();
