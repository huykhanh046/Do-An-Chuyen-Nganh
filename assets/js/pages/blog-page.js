/**
 * HK STORE - STREETWEAR MINIMALIST
 * Logic Trang Blog & Chi tiết Bài viết (CMS)
 */
(function () {
  "use strict";

  const Storage = HKStore.Storage;
  const Products = HKStore.Products;
  const CMS = HKStore.CMS;
  const UI = HKStore.UI;

  let activeCategory = "all";

  async function initBlogPage() {
    if (HKStore.MySQL && HKStore.MySQL.ready) {
      await HKStore.MySQL.ready;
    }
    UI.initCommonUI("blog");
    renderCurrentView();

    window.addEventListener("hkstore:mysql-synced", (e) => {
      if (e && e.detail && e.detail.changed) {
        renderCurrentView();
      }
    });
  }

  function renderCurrentView() {
    const slug = Storage.getUrlParam("slug") || Storage.getUrlParam("id");
    if (slug) {
      const post = CMS.getPostByIdentifier(slug);
      if (post && post.status !== "draft") {
        renderPostDetail(post);
        return;
      }
    }
    renderPostList();
  }

  function renderPostList() {
    const listView = document.getElementById("blog-list-view");
    const detailView = document.getElementById("blog-detail-view");
    if (listView) listView.style.display = "block";
    if (detailView) detailView.style.display = "none";

    const allPosts = CMS.getPosts(true);
    const categories = ["all", ...Array.from(new Set(allPosts.map((p) => p.category).filter(Boolean)))];

    const pillsContainer = document.getElementById("blog-category-pills");
    if (pillsContainer) {
      pillsContainer.innerHTML = categories
        .map(
          (cat) => `
          <button
            type="button"
            class="blog-cat-pill ${activeCategory === cat ? "active" : ""}"
            data-cat="${Storage.escapeHTML(cat)}"
          >
            ${cat === "all" ? "Tất cả bài viết" : Storage.escapeHTML(cat)}
          </button>`
        )
        .join("");

      pillsContainer.querySelectorAll(".blog-cat-pill").forEach((btn) => {
        btn.addEventListener("click", () => {
          activeCategory = btn.getAttribute("data-cat") || "all";
          renderPostList();
        });
      });
    }

    const filtered = activeCategory === "all" ? allPosts : allPosts.filter((p) => p.category === activeCategory);
    const grid = document.getElementById("blog-all-grid");
    if (!grid) return;

    if (!filtered.length) {
      grid.innerHTML = `<p class="text-muted">Chưa có bài viết nào trong chuyên mục này.</p>`;
      return;
    }

    grid.innerHTML = filtered
      .map((post) => {
        const dateStr = post.publishedAt ? new Date(post.publishedAt).toLocaleDateString("vi-VN") : "";
        return `
          <a href="blog.html?slug=${encodeURIComponent(post.slug || post.id)}" class="blog-card">
            <div class="blog-card-media">
              <img
                src="${Storage.escapeHTML(post.coverImage || "assets/images/placeholder.svg")}"
                alt="${Storage.escapeHTML(post.title)}"
                class="blog-card-img"
                loading="lazy"
                onerror="this.src='assets/images/placeholder.svg'"
              />
              <span class="blog-card-cat">${Storage.escapeHTML(post.category || "Blog")}</span>
            </div>
            <div class="blog-card-body">
              <div class="blog-card-meta">${Storage.escapeHTML(post.authorName || "HK Store")} ${dateStr ? "· " + dateStr : ""}</div>
              <h2 class="blog-card-title">${Storage.escapeHTML(post.title)}</h2>
              <p class="blog-card-excerpt">${Storage.escapeHTML(post.excerpt || "")}</p>
              <span class="blog-card-more">Đọc bài viết &rarr;</span>
            </div>
          </a>
        `;
      })
      .join("");
    UI.initScrollReveals(grid);
  }

  function renderPostDetail(post) {
    const listView = document.getElementById("blog-list-view");
    const detailView = document.getElementById("blog-detail-view");
    if (listView) listView.style.display = "none";
    if (!detailView) return;
    detailView.style.display = "block";
    document.title = `${post.title} | HK Store Blog`;

    const dateStr = post.publishedAt ? new Date(post.publishedAt).toLocaleDateString("vi-VN") : "";
    const paragraphs = String(post.content || "")
      .split(/\n{2,}/)
      .map((para) => `<p>${Storage.escapeHTML(para).replace(/\n/g, "<br/>")}</p>`)
      .join("");

    // Shop the Look — Sản phẩm liên quan
    const allProducts = Products ? Products.getAll(false) : [];
    const relIds = Array.isArray(post.relatedProductIds) ? post.relatedProductIds.map(String) : [];
    let relatedProducts = allProducts.filter((p) => relIds.includes(String(p.id)) || relIds.includes(String(p.slug)));
    if (!relatedProducts.length) {
      relatedProducts = allProducts.slice(0, 3);
    }

    const relatedHtml = relatedProducts.length
      ? `
        <section class="blog-related-products">
          <div class="section-header">
            <h2 class="section-title">SHOP THE LOOK — SẢN PHẨM GỢI Ý</h2>
            <a href="products.html" class="section-link">Xem tất cả &rarr;</a>
          </div>
          <div class="products-grid">
            ${relatedProducts.slice(0, 4).map((p) => UI.renderProductCard(p)).join("")}
          </div>
        </section>
      `
      : "";

    detailView.innerHTML = `
      <div class="blog-detail-header">
        <a href="blog.html" class="blog-back-link">&larr; Quay lại Tạp chí HK Store</a>
        <div class="blog-detail-meta">
          <span class="blog-card-cat" style="position:static;">${Storage.escapeHTML(post.category || "Blog")}</span>
          <span>${Storage.escapeHTML(post.authorName || "HK Store Editorial")}</span>
          ${dateStr ? `<span>· ${dateStr}</span>` : ""}
        </div>
        <h1 class="blog-detail-title">${Storage.escapeHTML(post.title)}</h1>
        ${post.excerpt ? `<p class="blog-detail-lead">${Storage.escapeHTML(post.excerpt)}</p>` : ""}
      </div>

      <div class="blog-detail-cover">
        <img
          src="${Storage.escapeHTML(post.coverImage || "assets/images/placeholder.svg")}"
          alt="${Storage.escapeHTML(post.title)}"
          onerror="this.src='assets/images/placeholder.svg'"
        />
      </div>

      <div class="blog-detail-content">
        ${paragraphs}
      </div>

      ${relatedHtml}
    `;
    UI.initScrollReveals(detailView);
  }

  document.addEventListener("DOMContentLoaded", initBlogPage);
})();
