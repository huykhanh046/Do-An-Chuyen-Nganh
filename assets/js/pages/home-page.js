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
    syncActiveFlashSales();

    if (HKStore.MySQL && HKStore.MySQL.syncPromise) {
      HKStore.MySQL.syncPromise.then((ok) => {
        if (!ok) {
          if (HKStore.CMS && typeof HKStore.CMS.refreshFromServer === "function") {
            HKStore.CMS.refreshFromServer(false).then((cmsOk) => {
              if (cmsOk) applyCmsBanners();
            });
          }
          if (HKStore.MySQL && typeof HKStore.MySQL.fetchCategories === "function") {
            HKStore.MySQL.fetchCategories().then((res) => {
              if (res && res.ok && Array.isArray(res.data.categories)) {
                Storage.setRaw("hkstore_v1_categories", res.data.categories, { silentCache: true });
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
        }
      });
    }

    window.addEventListener("storage", (e) => {
      if (e && e.key === "hkstore_v1_cms_banners") {
        applyCmsBanners();
      } else if (e && e.key === "hkstore_v1_categories") {
        applyCollectionImages();
      }
    });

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

  function applyCmsBanners() {
    const CMS = HKStore.CMS;
    if (!CMS) return;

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

    let introScaleOffset = 0.075;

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
      const scrollDiff = targetScroll - currentScroll;
      currentScroll += scrollDiff * 0.09;

      heroPtr.cx += (heroPtr.tx - heroPtr.cx) * 0.08;
      heroPtr.cy += (heroPtr.ty - heroPtr.cy) * 0.08;
      lookbookPtr.cx += (lookbookPtr.tx - lookbookPtr.cx) * 0.08;
      lookbookPtr.cy += (lookbookPtr.ty - lookbookPtr.cy) * 0.08;

      if (introScaleOffset > 0.0002) {
        introScaleOffset *= 0.935;
      } else {
        introScaleOffset = 0;
      }

      if (heroBanner) {
        const activeHeroImgs = heroBanner.querySelectorAll(".hero-banner-img");
        const bannerHeight = heroBanner.offsetHeight || 640;
        const clampedScroll = Math.max(0, Math.min(currentScroll, bannerHeight * 1.45));
        const progress = Math.min(clampedScroll / bannerHeight, 1);

        const translateY = clampedScroll * 0.28 + heroPtr.cy;
        const translateX = heroPtr.cx;
        const scale = 1.03 + progress * 0.12 + introScaleOffset;
        const tf = `translate3d(${translateX.toFixed(2)}px, ${translateY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
        activeHeroImgs.forEach((imgEl) => {
          imgEl.style.transform = tf;
        });

        const veilOpacity = 0.06 + progress * 0.44;
        const sheenX = -40 + progress * 165;
        heroBanner.style.setProperty("--hero-veil-opacity", veilOpacity.toFixed(3));
        heroBanner.style.setProperty("--hero-sheen-x", `${sheenX.toFixed(1)}%`);
      }

      if (lookbookWrap && lookbookImg) {
        const actualScroll = window.scrollY || window.pageYOffset || 0;
        const rect = lookbookWrap.getBoundingClientRect();
        const wrapDocTop = rect.top + actualScroll;
        const wrapHeight = rect.height || 560;
        const vh = window.innerHeight || 800;

        const totalTravel = vh + wrapHeight;
        const rawProgress = (currentScroll + vh - wrapDocTop) / (totalTravel || 1);
        const lookbookProgress = Math.max(0, Math.min(rawProgress, 1));

        const lookbookTranslateY = (lookbookProgress - 0.5) * 88 + lookbookPtr.cy;
        const lookbookTranslateX = lookbookPtr.cx;
        const lookbookScale = 1.14 + lookbookProgress * 0.09;

        lookbookImg.style.transform = `translate3d(${lookbookTranslateX.toFixed(2)}px, ${lookbookTranslateY.toFixed(2)}px, 0) scale(${lookbookScale.toFixed(4)})`;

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

    requestTick();
  }

  function renderProductCardHTML(product) {
    return UI.renderProductCard(product);
  }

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

  function renderLookbook() {
    const container = document.getElementById("lookbook-items-list");
    if (!container) return;

    const all = Products.getAll(false);
    if (all.length === 0) {
      container.innerHTML = `<p class="text-muted" style="padding: 12px 0;">Chưa có sản phẩm nào trong cửa hàng.</p>`;
      return;
    }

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

  async function syncActiveFlashSales() {
    const section = document.getElementById("flash-sale-section");
    if (section) {
      section.style.display = "none";
      section.hidden = true;
    }
    if (!HKStore.MySQL || typeof HKStore.MySQL.fetchActiveFlashSales !== "function") return;

    try {
      const res = await HKStore.MySQL.fetchActiveFlashSales();
      if (res && res.ok) {
        renderNewArrivals();
        renderBestSellers();
      }
    } catch (e) {}
  }

  document.addEventListener("DOMContentLoaded", initHomePage);
})();
