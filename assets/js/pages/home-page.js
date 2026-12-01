/**
 * HK STORE - STREETWEAR MINIMALIST
 * Logic Trang chủ (Home Page)
 */
(function () {
  "use strict";

  const Storage = HKStore.Storage;
  const Products = HKStore.Products;
  const UI = HKStore.UI;

  async function initHomePage() {
    if (HKStore.MySQL && HKStore.MySQL.ready) {
      await HKStore.MySQL.ready;
    }
    UI.initCommonUI("home");

    applyCmsBanners();
    applyCollectionImages();
    initHeroScrollAnimation();
    renderNewArrivals();
    renderLookbook();
    renderBestSellers();
    loadActiveFlashSales();

    // Luôn đồng bộ nền cấu hình Banner & Ảnh Bộ sưu tập mới nhất từ MySQL (không chặn giao diện)
    if (HKStore.CMS && typeof HKStore.CMS.refreshFromServer === "function") {
      HKStore.CMS.refreshFromServer(false).then((ok) => {
        if (ok) applyCmsBanners();
      });
    }
    if (HKStore.MySQL && typeof HKStore.MySQL.fetchCategories === "function") {
      HKStore.MySQL.fetchCategories().then((res) => {
        if (res && res.ok && Array.isArray(res.data.categories)) {
          Storage.setRaw("hkstore_v1_categories", res.data.categories);
          applyCollectionImages();
        }
      });
    }
    if (HKStore.MySQL && typeof HKStore.MySQL.fetchHomeShowcases === "function") {
      HKStore.MySQL.fetchHomeShowcases().then((res) => {
        if (res && res.ok) {
          renderNewArrivals();
          renderBestSellers();
        }
      });
    }

    // Đồng bộ tức thì nếu Admin vừa lưu Banner hoặc Ảnh Bộ sưu tập ở tab khác cùng trình duyệt
    window.addEventListener("storage", (e) => {
      if (e && e.key === "hkstore_v1_cms_banners") {
        applyCmsBanners();
      } else if (e && e.key === "hkstore_v1_categories") {
        applyCollectionImages();
      }
    });

    // Khi dữ liệu MySQL chạy nền đồng bộ xong và có thay đổi, cập nhật lại nội dung & sản phẩm mượt mà
    window.addEventListener("hkstore:mysql-synced", (e) => {
      if (e && e.detail && e.detail.changed) {
        applyCmsBanners();
        applyCollectionImages();
        renderNewArrivals();
        renderLookbook();
        renderBestSellers();
      }
    });
  }

  // Áp dụng ảnh đại diện 5 Bộ Sưu Tập động từ MySQL (Admin -> Sản phẩm & Tồn kho)
  function applyCollectionImages() {
    const cats = Storage.get("hkstore_v1_categories", []);
    if (!Array.isArray(cats) || cats.length === 0) return;

    const imgBySlug = {};
    cats.forEach((c) => {
      if (c && c.slug && c.imageUrl) imgBySlug[c.slug] = c.imageUrl;
    });

    document.querySelectorAll(".categories-showcase .category-card").forEach((card) => {
      const href = card.getAttribute("href") || "";
      const match = href.match(/category=([^&]+)/);
      if (!match) return;
      const slug = decodeURIComponent(match[1]);
      const customImg = imgBySlug[slug];
      if (!customImg) return;
      const imgEl = card.querySelector(".category-card-bg");
      if (imgEl && imgEl.getAttribute("src") !== customImg) {
        imgEl.src = customImg;
      }
    });
  }

  let heroCarouselTimer = null;
  let heroCurrentSlide = 0;
  let heroSlideCount = 1;

  // Áp dụng cấu hình Hero Banner Carousel, Lookbook & Promo Bar động từ CMS (MySQL)
  function applyCmsBanners() {
    const CMS = HKStore.CMS;
    if (!CMS) return;

    // 1. Xây dựng Hero Banner Carousel (hiển thị chính xác các ảnh hero_banner mà Admin đã cấu hình)
    const activeHeroes = CMS.getBanners(true).filter((b) => b.position === "hero_banner" && b.imageUrl);
    const slides = activeHeroes.length
      ? activeHeroes.slice()
      : [
          {
            title: "HK STORE EDITORIAL COLLECTION",
            imageUrl: "assets/images/hero-streetwear-1.jpg",
            linkUrl: "products.html"
          }
        ];

    // Nếu CMS chỉ có 1 slide Hero, tự bổ sung thêm 1 slide Editorial phụ để nút mũi tên hoạt động mượt mà
    if (slides.length === 1) {
      slides.push({
        title: "CITY WANDERER STREETWEAR COLLECTION",
        imageUrl: "assets/images/hero-streetwear-2.jpg",
        linkUrl: "products.html?sort=newest"
      });
    }

    const track = document.getElementById("hero-carousel-track");
    const dotsEl = document.getElementById("hero-carousel-dots");
    if (track) {
      heroSlideCount = slides.length;
      if (heroCurrentSlide >= heroSlideCount) heroCurrentSlide = 0;

      track.innerHTML = slides
        .map(
          (s, idx) => `
          <a href="${Storage.escapeHTML(s.linkUrl || "products.html")}" class="hero-slide ${idx === heroCurrentSlide ? "is-active" : ""}" data-slide-index="${idx}">
            <img
              src="${Storage.escapeHTML(s.imageUrl)}"
              alt="${Storage.escapeHTML(s.title || "Banner HK Store")}"
              class="hero-banner-img"
              ${idx === 0 ? 'fetchpriority="high" decoding="sync"' : 'loading="lazy"'}
              onerror="this.onerror=null;this.src='assets/images/hero-streetwear-1.jpg'"
            />
          </a>`
        )
        .join("");

      if (dotsEl) {
        dotsEl.innerHTML = slides
          .map(
            (_, idx) =>
              `<button type="button" class="hero-dot-btn ${idx === heroCurrentSlide ? "is-active" : ""}" data-slide-index="${idx}" aria-label="Slide ${idx + 1}"></button>`
          )
          .join("");
      }

      bindHeroCarouselControls();
    }

    // 2. Lookbook (hiển thị chính xác ảnh & nội dung Admin đã lưu)
    const lookbook = CMS.getActiveBannerByPosition("lookbook");
    if (lookbook) {
      const lbImg = document.querySelector(".lookbook-banner-img");
      const lbTitle = document.querySelector(".lookbook-title");
      const lbDesc = document.querySelector(".lookbook-desc");
      const lbBtn = document.querySelector(".lookbook-section .btn-hero-light");

      if (lbImg && lookbook.imageUrl && lbImg.getAttribute("src") !== lookbook.imageUrl) {
        lbImg.src = lookbook.imageUrl;
      }
      if (lbTitle && lookbook.title) lbTitle.textContent = lookbook.title;
      if (lbDesc && lookbook.subtitle) lbDesc.textContent = lookbook.subtitle;
      if (lbBtn) {
        if (lookbook.ctaText) lbBtn.textContent = lookbook.ctaText;
        if (lookbook.linkUrl) lbBtn.setAttribute("href", lookbook.linkUrl);
      }
    }

    // 3. Thanh thông báo chiến dịch (promo_bar) nếu Admin có bật
    const promo = CMS.getActiveBannerByPosition("promo_bar");
    let promoBar = document.getElementById("hk-cms-promo-bar");
    if (promo && promo.title) {
      if (!promoBar) {
        promoBar = document.createElement("div");
        promoBar.id = "hk-cms-promo-bar";
        promoBar.className = "cms-promo-bar";
        const mainEl = document.querySelector("main");
        if (mainEl && mainEl.parentNode) {
          mainEl.parentNode.insertBefore(promoBar, mainEl);
        }
      }
      promoBar.innerHTML = `
        <a href="${Storage.escapeHTML(promo.linkUrl || "products.html")}" class="cms-promo-link">
          <span class="cms-promo-tag">MỚI</span>
          <span>${Storage.escapeHTML(promo.title)}${promo.subtitle ? " — " + Storage.escapeHTML(promo.subtitle) : ""}</span>
          <span aria-hidden="true">&rarr;</span>
        </a>
      `;
    } else if (promoBar) {
      promoBar.remove();
    }
  }

  let heroControlsBound = false;
  function goToHeroSlide(index) {
    const slides = document.querySelectorAll("#hero-carousel-track .hero-slide");
    const dots = document.querySelectorAll("#hero-carousel-dots .hero-dot-btn");
    if (!slides.length) return;
    heroCurrentSlide = (index + slides.length) % slides.length;
    slides.forEach((el, i) => el.classList.toggle("is-active", i === heroCurrentSlide));
    dots.forEach((el, i) => el.classList.toggle("is-active", i === heroCurrentSlide));
  }

  function resetHeroAutoplay() {
    if (heroCarouselTimer) clearInterval(heroCarouselTimer);
    if (heroSlideCount > 1) {
      heroCarouselTimer = setInterval(() => goToHeroSlide(heroCurrentSlide + 1), 6500);
    }
  }

  function bindHeroCarouselControls() {
    const dots = document.querySelectorAll("#hero-carousel-dots .hero-dot-btn");
    dots.forEach((btn) => {
      btn.addEventListener("click", () => {
        goToHeroSlide(parseInt(btn.getAttribute("data-slide-index"), 10) || 0);
        resetHeroAutoplay();
      });
    });

    if (!heroControlsBound) {
      heroControlsBound = true;
      const prevBtn = document.getElementById("hero-prev-btn");
      const nextBtn = document.getElementById("hero-next-btn");
      if (prevBtn) {
        prevBtn.addEventListener("click", () => {
          goToHeroSlide(heroCurrentSlide - 1);
          resetHeroAutoplay();
        });
      }
      if (nextBtn) {
        nextBtn.addEventListener("click", () => {
          goToHeroSlide(heroCurrentSlide + 1);
          resetHeroAutoplay();
        });
      }
    }
    resetHeroAutoplay();
  }

  // Hiệu ứng Animation lướt cuộn Parallax, thu phóng điện ảnh, vệt sáng & chiều sâu cho Hero Banner và Lookbook (Smooth Lerp 60fps)
  function initHeroScrollAnimation() {
    const heroBanner = document.querySelector(".hero-banner");
    const heroImg = document.querySelector(".hero-banner-img");
    const lookbookWrap = document.querySelector(".lookbook-image-wrap");
    const lookbookImg = document.querySelector(".lookbook-banner-img");

    if (!heroImg && !lookbookImg) return;

    const prefersReducedMotion =
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) return;

    const canHover =
      window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    // 1. Hiệu ứng mở màn rèm Editorial cho ảnh Lookbook khi cuộn tới
    if (lookbookWrap) {
      lookbookWrap.classList.add("lookbook-reveal-ready");
      if ("IntersectionObserver" in window) {
        const lookbookObserver = new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (entry.isIntersecting) {
                lookbookWrap.classList.add("is-in-view");
                lookbookObserver.unobserve(lookbookWrap);
              }
            });
          },
          { rootMargin: "0px 0px -10% 0px", threshold: 0.12 }
        );
        lookbookObserver.observe(lookbookWrap);
      } else {
        lookbookWrap.classList.add("is-in-view");
      }
    }

    let targetScroll = window.scrollY || window.pageYOffset || 0;
    let currentScroll = targetScroll;
    let rafId = null;

    // Nhịp thu phóng mở màn mượt mà cho Hero Banner (1.105 -> 1.03)
    let introScaleOffset = 0.075;

    // Nội suy chuột chiều sâu (Desktop Pointer Micro-Parallax)
    const heroPtr = { tx: 0, ty: 0, cx: 0, cy: 0 };
    const lookbookPtr = { tx: 0, ty: 0, cx: 0, cy: 0 };

    function requestTick() {
      if (!rafId) {
        rafId = window.requestAnimationFrame(animateFrame);
      }
    }

    if (canHover && heroBanner) {
      heroBanner.addEventListener("pointermove", (e) => {
        const rect = heroBanner.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        heroPtr.tx = -nx * 18;
        heroPtr.ty = -ny * 10;
        requestTick();
      });
      heroBanner.addEventListener("pointerleave", () => {
        heroPtr.tx = 0;
        heroPtr.ty = 0;
        requestTick();
      });
    }

    if (canHover && lookbookWrap) {
      lookbookWrap.addEventListener("pointermove", (e) => {
        const rect = lookbookWrap.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        lookbookPtr.tx = -nx * 18;
        lookbookPtr.ty = -ny * 14;
        requestTick();
      });
      lookbookWrap.addEventListener("pointerleave", () => {
        lookbookPtr.tx = 0;
        lookbookPtr.ty = 0;
        requestTick();
      });
    }

    function animateFrame() {
      // Nội suy mượt (Lerp damping) tạo cảm giác lướt êm có quán tính theo nhịp tay cuộn
      const scrollDiff = targetScroll - currentScroll;
      currentScroll += scrollDiff * 0.09;

      // Nội suy con trỏ mượt cho chiều sâu hover
      heroPtr.cx += (heroPtr.tx - heroPtr.cx) * 0.08;
      heroPtr.cy += (heroPtr.ty - heroPtr.cy) * 0.08;
      lookbookPtr.cx += (lookbookPtr.tx - lookbookPtr.cx) * 0.08;
      lookbookPtr.cy += (lookbookPtr.ty - lookbookPtr.cy) * 0.08;

      // Giảm dần độ thu phóng mở màn về 0
      if (introScaleOffset > 0.0002) {
        introScaleOffset *= 0.935;
      } else {
        introScaleOffset = 0;
      }

      // 1. Animation cho Hero Banner Carousel chính
      if (heroBanner) {
        const activeHeroImgs = heroBanner.querySelectorAll(".hero-banner-img");
        const bannerHeight = heroBanner.offsetHeight || 640;
        const clampedScroll = Math.max(0, Math.min(currentScroll, bannerHeight * 1.45));
        const progress = Math.min(clampedScroll / bannerHeight, 1);

        // Parallax lướt dọc sâu + thu phóng điện ảnh (1.03 -> 1.15) + micro-parallax theo chuột
        const translateY = clampedScroll * 0.28 + heroPtr.cy;
        const translateX = heroPtr.cx;
        const scale = 1.03 + progress * 0.12 + introScaleOffset;
        const tf = `translate3d(${translateX.toFixed(2)}px, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
        activeHeroImgs.forEach((imgEl) => {
          imgEl.style.transform = tf;
        });

        // Màn chiều sâu đậm dần & vệt sáng trượt chéo theo nhịp cuộn
        const veilOpacity = 0.06 + progress * 0.44;
        const sheenX = -40 + progress * 165;
        heroBanner.style.setProperty("--hero-veil-opacity", veilOpacity.toFixed(3));
        heroBanner.style.setProperty("--hero-sheen-x", `${sheenX.toFixed(1)}%`);
      }

      // 2. Animation cho ảnh Lookbook (lướt dọc sâu, thu phóng điện ảnh & vệt sáng trượt)
      if (lookbookWrap && lookbookImg) {
        const actualScroll = window.scrollY || window.pageYOffset || 0;
        const rect = lookbookWrap.getBoundingClientRect();
        const wrapDocTop = rect.top + actualScroll;
        const wrapHeight = rect.height || 560;
        const vh = window.innerHeight || 800;

        // Tiến trình cuộn qua vùng Lookbook theo vị trí nội suy mượt currentScroll (0 -> 1)
        const totalTravel = vh + wrapHeight;
        const rawProgress = (currentScroll + vh - wrapDocTop) / (totalTravel || 1);
        const lookbookProgress = Math.max(0, Math.min(rawProgress, 1));

        // Trượt dọc mượt mà (-44px -> +44px) + thu phóng tinh tế (1.14 -> 1.23) + micro-parallax chuột
        const lookbookTranslateY = (lookbookProgress - 0.5) * 88 + lookbookPtr.cy;
        const lookbookTranslateX = lookbookPtr.cx;
        const lookbookScale = 1.14 + lookbookProgress * 0.09;

        lookbookImg.style.transform = `translate3d(${lookbookTranslateX.toFixed(2)}px, ${lookbookTranslateY.toFixed(2)}px, 0) scale(${lookbookScale.toFixed(4)})`;

        // Vệt sáng Editorial trượt ngang ảnh theo nhịp cuộn
        const lookbookSheenX = -45 + lookbookProgress * 175;
        lookbookWrap.style.setProperty("--lookbook-sheen-x", `${lookbookSheenX.toFixed(1)}%`);
      }

      const ptrMoving =
        Math.abs(heroPtr.tx - heroPtr.cx) > 0.08 ||
        Math.abs(heroPtr.ty - heroPtr.cy) > 0.08 ||
        Math.abs(lookbookPtr.tx - lookbookPtr.cx) > 0.08 ||
        Math.abs(lookbookPtr.ty - lookbookPtr.cy) > 0.08;

      if (Math.abs(scrollDiff) > 0.15 || introScaleOffset > 0 || ptrMoving) {
        rafId = window.requestAnimationFrame(animateFrame);
      } else {
        currentScroll = targetScroll;
        heroPtr.cx = heroPtr.tx;
        heroPtr.cy = heroPtr.ty;
        lookbookPtr.cx = lookbookPtr.tx;
        lookbookPtr.cy = lookbookPtr.ty;
        rafId = null;
      }
    }

    function onScroll() {
      targetScroll = window.scrollY || window.pageYOffset || 0;
      requestTick();
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });

    // Khởi chạy nhịp mở màn ngay khi tải trang
    requestTick();
  }

  // Render thẻ sản phẩm HTML (Sử dụng chuẩn Design DNA dùng chung từ UI.renderProductCard)
  function renderProductCardHTML(product) {
    return UI.renderProductCard(product);
  }

  // Sản phẩm mới nhất (New Arrivals — ưu tiên danh sách Admin cấu hình, fallback 4 SP mới nhất)
  function renderNewArrivals() {
    const container = document.getElementById("new-arrivals-grid");
    if (!container) return;

    const all = Products.getAll(false);
    const byId = new Map(all.map((p) => [String(p.id), p]));
    const configuredIds =
      HKStore.MySQL && typeof HKStore.MySQL.getHomeShowcaseProductIds === "function"
        ? HKStore.MySQL.getHomeShowcaseProductIds("new_arrivals")
        : [];

    let items = configuredIds.map((id) => byId.get(String(id))).filter(Boolean);
    if (items.length === 0) {
      const res = Products.filterAndSort({
        sortBy: "newest",
        pageSize: 4
      });
      items = res.items;
    }

    if (items.length === 0) {
      container.innerHTML = `<p class="text-muted">Chưa có sản phẩm mới nào.</p>`;
      return;
    }

    container.innerHTML = items.map(renderProductCardHTML).join("");
    UI.initNumberCounters(container);
    UI.initScrollReveals(container);
  }

  // Sản phẩm bán chạy (Best Sellers — ưu tiên danh sách Admin cấu hình, fallback theo badge/rating)
  function renderBestSellers() {
    const container = document.getElementById("best-sellers-grid");
    if (!container) return;

    const all = Products.getAll(false);
    const byId = new Map(all.map((p) => [String(p.id), p]));
    const configuredIds =
      HKStore.MySQL && typeof HKStore.MySQL.getHomeShowcaseProductIds === "function"
        ? HKStore.MySQL.getHomeShowcaseProductIds("best_sellers")
        : [];

    let bestSellers = configuredIds.map((id) => byId.get(String(id))).filter(Boolean);
    if (bestSellers.length === 0) {
      bestSellers = all
        .filter((p) => p.badge === "Bán chạy" || p.rating >= 4.8)
        .slice(0, 4);
    }

    if (bestSellers.length === 0) {
      container.innerHTML = `<p class="text-muted">Đang cập nhật sản phẩm bán chạy.</p>`;
      return;
    }

    container.innerHTML = bestSellers.map(renderProductCardHTML).join("");
    UI.initNumberCounters(container);
    UI.initScrollReveals(container);
  }

  // Gợi ý phối đồ Lookbook (Được chọn động từ các sản phẩm đang có sẵn trong kho)
  function renderLookbook() {
    const container = document.getElementById("lookbook-items-list");
    if (!container) return;

    const all = Products.getAll(false);
    if (all.length === 0) {
      container.innerHTML = `<p class="text-muted" style="padding: 12px 0;">Chưa có sản phẩm nào trong cửa hàng.</p>`;
      return;
    }

    // Tự động tìm sản phẩm hợp lệ: 1 Áo (Áo thun/Hoodie/Áo khoác), 1 Quần, 1 Phụ kiện
    const topItem = all.find((p) => ["ao-thun", "hoodie-sweater", "ao-khoac"].includes(p.category)) || all[0];
    const bottomItem =
      all.find((p) => p.category === "quan" && p.id !== (topItem && topItem.id)) ||
      all.find((p) => p.id !== (topItem && topItem.id)) ||
      all[0];
    const accItem =
      all.find((p) => p.category === "phu-kien" && p.id !== (topItem && topItem.id) && p.id !== (bottomItem && bottomItem.id)) ||
      all.find((p) => p.id !== (topItem && topItem.id) && p.id !== (bottomItem && bottomItem.id)) ||
      all[0];

    const rawItems = [topItem, bottomItem, accItem].filter(Boolean);
    // Lọc trùng lặp phòng trường hợp kho có ít hơn 3 sản phẩm
    const selectedItems = [];
    const seenIds = new Set();
    for (const item of rawItems) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        selectedItems.push(item);
      }
    }

    container.innerHTML = selectedItems
      .map((p) => {
        const thumb = (Array.isArray(p.images) && p.images[0]) || "assets/images/error-404.svg";
        const specText = [p.categoryName, p.fit || p.material].filter(Boolean).join(" · ");
        return `
      <a href="product.html?id=${encodeURIComponent(p.id)}" class="lookbook-item-row">
        <img src="${thumb}" alt="${Storage.escapeHTML(p.name)}" class="lookbook-item-thumb" loading="lazy" onerror="this.src='assets/images/error-404.svg'" />
        <div class="lookbook-item-meta">
          <div class="lookbook-item-title">${Storage.escapeHTML(p.name)}</div>
          <div class="lookbook-item-spec">${Storage.escapeHTML(specText)}</div>
        </div>
        <span class="lookbook-item-arrow" aria-hidden="true">&rarr;</span>
      </a>
    `;
      })
      .join("");
    UI.initScrollReveals(container);
  }

  let flashSaleTimer = null;

  async function loadActiveFlashSales() {
    const section = document.getElementById("flash-sale-section");
    const grid = document.getElementById("flash-sale-grid");
    const countdownEl = document.getElementById("flash-sale-countdown");
    if (!section || !grid) return;
    if (!HKStore.MySQL || typeof HKStore.MySQL.fetchActiveFlashSales !== "function") return;

    try {
      const res = await HKStore.MySQL.fetchActiveFlashSales();
      const list = res && res.ok && res.data && Array.isArray(res.data.flashSales) ? res.data.flashSales : [];
      if (list.length === 0) {
        section.style.display = "none";
        return;
      }

      section.style.display = "block";
      grid.innerHTML = list
        .map((fs) => {
          const pct = fs.flashStockLimit > 0 ? Math.min(100, Math.round((fs.flashSoldCount / fs.flashStockLimit) * 100)) : 0;
          const discountPct =
            fs.originalPrice > fs.salePrice
              ? Math.round(((fs.originalPrice - fs.salePrice) / fs.originalPrice) * 100)
              : 0;
          return `
            <article class="product-card">
              <div class="card-image-wrap">
                <a href="product.html?id=${encodeURIComponent(fs.productId)}" class="card-image-link">
                  <img
                    src="${Storage.escapeHTML(fs.image || "assets/images/error-404.svg")}"
                    alt="${Storage.escapeHTML(fs.productName)}"
                    class="card-image"
                    loading="lazy"
                    onerror="this.onerror=null;this.src='assets/images/error-404.svg'"
                  />
                </a>
                <div class="card-badges-stack">
                  <span class="badge badge-sale card-badge">FLASH SALE${discountPct ? ` -${discountPct}%` : ""}</span>
                </div>
              </div>
              <div class="card-body">
                <div class="card-meta-top">
                  <span class="card-category">${Storage.escapeHTML(fs.title || "FLASH SALE")}</span>
                </div>
                <h3 class="card-title">
                  <a href="product.html?id=${encodeURIComponent(fs.productId)}">${Storage.escapeHTML(fs.productName)}</a>
                </h3>
                <div class="card-price-row">
                  <span class="card-price is-sale">${Storage.formatCurrency(fs.salePrice)}</span>
                  <span class="card-price-original">${Storage.formatCurrency(fs.originalPrice)}</span>
                </div>
                <div style="margin-top: 8px;">
                  <div style="height: 6px; background: #eee; border-radius: 999px; overflow: hidden;">
                    <div style="height: 100%; width: ${pct}%; background: #C62828;"></div>
                  </div>
                  <div style="display: flex; justify-content: space-between; font-size: 0.72rem; color: var(--color-muted); margin-top: 4px;">
                    <span>Đã bán ${fs.flashSoldCount}/${fs.flashStockLimit} suất</span>
                    <strong style="color: ${fs.remaining > 0 ? "#111" : "#C62828"};">${fs.remaining > 0 ? `Còn ${fs.remaining}` : "Hết suất"}</strong>
                  </div>
                </div>
              </div>
            </article>
          `;
        })
        .join("");

      const nearestEnd = list
        .map((x) => new Date(x.endsAt).getTime())
        .filter((t) => !isNaN(t) && t > Date.now())
        .sort((a, b) => a - b)[0];

      if (countdownEl && nearestEnd) {
        const updateClock = () => {
          const diff = Math.max(0, Math.floor((nearestEnd - Date.now()) / 1000));
          const hrs = String(Math.floor(diff / 3600)).padStart(2, "0");
          const mins = String(Math.floor((diff % 3600) / 60)).padStart(2, "0");
          const secs = String(diff % 60).padStart(2, "0");
          countdownEl.textContent = `Kết thúc sau ${hrs}:${mins}:${secs}`;
          if (diff === 0 && flashSaleTimer) clearInterval(flashSaleTimer);
        };
        if (flashSaleTimer) clearInterval(flashSaleTimer);
        updateClock();
        flashSaleTimer = setInterval(updateClock, 1000);
      }
    } catch (e) {}
  }

  document.addEventListener("DOMContentLoaded", initHomePage);
})();
