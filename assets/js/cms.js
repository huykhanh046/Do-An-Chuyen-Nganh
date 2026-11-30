/**
 * HK STORE - STREETWEAR MINIMALIST
 * Mô-đun CMS Quản lý Banner & Blog (Storefront + Admin + MySQL Sync)
 */
window.HKStore = window.HKStore || {};

(function (HK) {
  "use strict";

  const BANNERS_KEY = "hkstore_v1_cms_banners";
  const POSTS_KEY = "hkstore_v1_cms_posts";

  const DEFAULT_BANNERS = [
    {
      id: "1",
      position: "hero_banner",
      title: "HK STORE EDITORIAL COLLECTION",
      subtitle: "Bộ sưu tập Streetwear tối giản mới nhất 2026",
      imageUrl: "https://6ae2d7c9faf5cc20900f415a.imgix.net/sandbox/Group-photo-editorial.jpg?w=3840&q=100",
      linkUrl: "products.html",
      ctaText: "Khám phá ngay",
      isActive: true,
      sortOrder: 1
    },
    {
      id: "2",
      position: "lookbook",
      title: "CITY WANDERER LOOKBOOK",
      subtitle:
        "Gợi ý bản phối nhiều lớp (Layering) đề cao sự phóng khoáng trong từng chuyển động: kết hợp áo khoác form Boxy, áo thun Cotton Heavyweight và quần ống rộng giúp tôn tỉ lệ cơ thể và thoải mái suốt ngày dài.",
      imageUrl: "https://6ae2d7c9faf5cc20900f415a.imgix.net/sandbox/ig-@mikeysvendetta.jpg?w=3840&q=100",
      linkUrl: "products.html",
      ctaText: "Khám phá trọn bộ sưu tập",
      isActive: true,
      sortOrder: 1
    }
  ];

  const DEFAULT_POSTS = [
    {
      id: "1",
      slug: "bi-quyet-layering-streetwear-toi-gian",
      title: "Bí quyết phối đồ Layering Streetwear tối giản chuẩn tỉ lệ Boxy",
      category: "Phối đồ Streetwear",
      coverImage: "https://6ae2d7c9faf5cc20900f415a.imgix.net/sandbox/ig-@mikeysvendetta.jpg?w=1600&q=85",
      excerpt:
        "Cách kết hợp áo thun Heavyweight, hoodie zip và quần ống rộng giúp tổng thể gọn gàng, tôn dáng mà vẫn thoải mái cả ngày.",
      content:
        "Phong cách Streetwear tối giản không nằm ở việc mặc thật nhiều họa tiết, mà nằm ở phom dáng (silhouette) và chất liệu vải.\n\n1. Bắt đầu bằng lớp nền Cotton Heavyweight 260gsm: Một chiếc áo thun form Boxy có độ dày vừa đủ sẽ giữ phom vai đứng và tạo độ rủ tự nhiên khi mặc kèm áo khoác.\n\n2. Cân bằng tỉ lệ trên - dưới: Nếu bạn chọn áo khoác Bomber hoặc Hoodie Zip dáng lửng ngang hông, hãy phối cùng quần Jean Baggy hoặc Cargo ống suông để kéo dài đôi chân.\n\n3. Giữ bảng màu tối đa 3 tông trung tính: Đen Obsidian, Xám Wash và Trắng Alabaster luôn là bộ ba an toàn nhưng cực kỳ hiện đại.",
      relatedProductIds: ["1", "3", "5"],
      status: "published",
      authorName: "HK Store Editorial",
      publishedAt: "2026-11-12 09:00:00"
    },
    {
      id: "2",
      slug: "chon-size-ao-thun-boxy-oversize",
      title: "Hướng dẫn chọn size áo thun Boxy & Oversize không bị nuốt dáng",
      category: "Cẩm nang chọn Size",
      coverImage: "https://6ae2d7c9faf5cc20900f415a.imgix.net/O1CN01trBCBM1pvKb5lAlyB_!!2211437675422.webp",
      excerpt:
        "Phân biệt rõ form Boxy và Oversize truyền thống để chọn đúng size ngay từ lần đặt hàng đầu tiên.",
      content:
        "Rất nhiều bạn mới chơi Streetwear thường nhầm lẫn giữa áo Boxy và áo Oversize thông thường.\n\n- Form Boxy có bề ngang rộng thoải mái nhưng chiều dài thân áo được cắt gọn vừa chạm hông, cực kỳ hợp với người có chiều cao từ 1m60 đến 1m78.\n\n- Form Oversize có cả bề ngang lẫn chiều dài đều rộng, phù hợp mặc giấu quần hoặc phối layering phủ ngoài.\n\nMẹo nhỏ từ HK Store: Hãy đo chiều ngang ngực của chiếc áo bạn mặc ưng ý nhất tại nhà, sau đó đối chiếu trực tiếp với bảng thông số trên trang chi tiết sản phẩm.",
      relatedProductIds: ["1", "2"],
      status: "published",
      authorName: "HK Store Stylist",
      publishedAt: "2026-11-18 14:30:00"
    },
    {
      id: "3",
      slug: "cach-bao-quan-ao-ni-bong-va-denim-wash",
      title: "5 nguyên tắc bảo quản áo nỉ bông Hoodie & quần Denim Wash bền màu",
      category: "Bảo quản trang phục",
      coverImage: "https://6ae2d7c9faf5cc20900f415a.imgix.net/O1CN01ESr5I61pvKacPdlUo_!!2211437675422.webp",
      excerpt:
        "Giữ độ đứng phom, tránh xù lông và bay màu wash chỉ với vài thói quen giặt giũ đơn giản tại nhà.",
      content:
        "Các sản phẩm vải Heavyweight Cotton, nỉ bông và Denim Acid Wash sẽ bền đẹp nhiều năm nếu bạn áp dụng đúng 5 nguyên tắc sau:\n\n1. Lộn trái sản phẩm trước khi cho vào máy giặt để bảo vệ bề mặt vải và hình in.\n2. Sử dụng nước lạnh dưới 30°C và chế độ giặt nhẹ, tránh nước nóng làm co rút sợi cotton.\n3. Không dùng thuốc tẩy mạnh lên vải đen hoặc vải Acid Wash.\n4. Phơi ngang trên móc vai bản rộng trong bóng râm để áo không bị giãn cổ.\n5. Hạn chế sấy nhiệt cao để giữ bo tay và bo gấu luôn đàn hồi tốt.",
      relatedProductIds: ["4", "5"],
      status: "published",
      authorName: "HK Store Care",
      publishedAt: "2026-11-25 10:15:00"
    }
  ];

  function readList(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return fallback.map((item) => ({ ...item }));
  }

  function saveList(key, list) {
    try {
      localStorage.setItem(key, JSON.stringify(list));
    } catch (e) {}
  }

  function slugify(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || `post-${Date.now()}`;
  }

  const CMS = {
    BANNERS_KEY,
    POSTS_KEY,

    getBanners: function (onlyActive = true) {
      const list = readList(BANNERS_KEY, DEFAULT_BANNERS);
      const filtered = onlyActive ? list.filter((b) => b.isActive !== false) : list;
      return filtered.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    },

    getActiveBannerByPosition: function (position) {
      const active = CMS.getBanners(true).filter((b) => b.position === position);
      return active[0] || null;
    },

    getPosts: function (onlyPublished = true) {
      const list = readList(POSTS_KEY, DEFAULT_POSTS);
      const filtered = onlyPublished ? list.filter((p) => p.status !== "draft") : list;
      return filtered.sort((a, b) => new Date(b.publishedAt || 0) - new Date(a.publishedAt || 0));
    },

    getPostByIdentifier: function (identifier) {
      const ident = String(identifier || "").trim();
      if (!ident) return null;
      const list = readList(POSTS_KEY, DEFAULT_POSTS);
      return list.find((p) => String(p.id) === ident || p.slug === ident) || null;
    },

    refreshFromServer: async function (includeAll = false) {
      if (!HK.MySQL || !HK.MySQL.fetchCmsBanners) return false;
      const [bRes, pRes] = await Promise.all([
        HK.MySQL.fetchCmsBanners(includeAll),
        HK.MySQL.fetchCmsPosts(includeAll)
      ]);
      if (bRes && bRes.ok && Array.isArray(bRes.data.banners)) {
        saveList(BANNERS_KEY, bRes.data.banners);
      }
      if (pRes && pRes.ok && Array.isArray(pRes.data.posts)) {
        saveList(POSTS_KEY, pRes.data.posts);
      }
      return Boolean((bRes && bRes.ok) || (pRes && pRes.ok));
    },

    saveBannerAsync: async function (bannerData) {
      const isEdit = Boolean(bannerData && bannerData.id);
      if (HK.MySQL && HK.MySQL.createCmsBanner) {
        const res = isEdit
          ? await HK.MySQL.updateCmsBanner(bannerData.id, bannerData)
          : await HK.MySQL.createCmsBanner(bannerData);
        if (res && !res.networkError) {
          if (!res.ok) {
            return { success: false, message: (res.data && res.data.message) || "Không thể lưu Banner." };
          }
          await CMS.refreshFromServer(true);
          return { success: true, banner: res.data.banner };
        }
      }

      // Offline fallback
      const list = readList(BANNERS_KEY, DEFAULT_BANNERS);
      if (isEdit) {
        const idx = list.findIndex((b) => String(b.id) === String(bannerData.id));
        if (idx !== -1) list[idx] = { ...list[idx], ...bannerData };
      } else {
        list.unshift({
          ...bannerData,
          id: String(Date.now()),
          isActive: bannerData.isActive !== false,
          sortOrder: Number(bannerData.sortOrder || 0)
        });
      }
      saveList(BANNERS_KEY, list);
      return { success: true };
    },

    deleteBannerAsync: async function (id) {
      if (HK.MySQL && HK.MySQL.deleteCmsBanner) {
        const res = await HK.MySQL.deleteCmsBanner(id);
        if (res && !res.networkError) {
          if (!res.ok) {
            return { success: false, message: (res.data && res.data.message) || "Không thể xóa Banner." };
          }
          await CMS.refreshFromServer(true);
          return { success: true };
        }
      }

      const list = readList(BANNERS_KEY, DEFAULT_BANNERS).filter((b) => String(b.id) !== String(id));
      saveList(BANNERS_KEY, list);
      return { success: true };
    },

    savePostAsync: async function (postData) {
      const isEdit = Boolean(postData && postData.id);
      if (HK.MySQL && HK.MySQL.createCmsPost) {
        const res = isEdit
          ? await HK.MySQL.updateCmsPost(postData.id, postData)
          : await HK.MySQL.createCmsPost(postData);
        if (res && !res.networkError) {
          if (!res.ok) {
            return { success: false, message: (res.data && res.data.message) || "Không thể lưu bài viết." };
          }
          await CMS.refreshFromServer(true);
          return { success: true, post: res.data.post };
        }
      }

      // Offline fallback
      const list = readList(POSTS_KEY, DEFAULT_POSTS);
      if (isEdit) {
        const idx = list.findIndex((p) => String(p.id) === String(postData.id));
        if (idx !== -1) list[idx] = { ...list[idx], ...postData };
      } else {
        list.unshift({
          ...postData,
          id: String(Date.now()),
          slug: slugify(postData.title),
          status: postData.status || "published",
          authorName: postData.authorName || "HK Store Editorial",
          publishedAt: new Date().toISOString()
        });
      }
      saveList(POSTS_KEY, list);
      return { success: true };
    },

    deletePostAsync: async function (id) {
      if (HK.MySQL && HK.MySQL.deleteCmsPost) {
        const res = await HK.MySQL.deleteCmsPost(id);
        if (res && !res.networkError) {
          if (!res.ok) {
            return { success: false, message: (res.data && res.data.message) || "Không thể xóa bài viết." };
          }
          await CMS.refreshFromServer(true);
          return { success: true };
        }
      }

      const list = readList(POSTS_KEY, DEFAULT_POSTS).filter((p) => String(p.id) !== String(id));
      saveList(POSTS_KEY, list);
      return { success: true };
    }
  };

  HK.CMS = CMS;
})(window.HKStore);
