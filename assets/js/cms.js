/**
 * HK STORE - STREETWEAR MINIMALIST
 * Mô-đun CMS Quản lý Banner & Lookbook (Storefront + Admin + MySQL Sync)
 */
window.HKStore = window.HKStore || {};

(function (HK) {
  "use strict";

  const BANNERS_KEY = "hkstore_v1_cms_banners";

  const DEFAULT_BANNERS = [
    {
      id: "1",
      position: "hero_banner",
      title: "HK STORE EDITORIAL COLLECTION",
      subtitle: "Bộ sưu tập Streetwear tối giản mới nhất 2026",
      imageUrl: "assets/images/hero-streetwear-1.jpg",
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
      imageUrl: "assets/images/lookbook-streetwear.jpg",
      linkUrl: "products.html",
      ctaText: "Khám phá trọn bộ sưu tập",
      isActive: true,
      sortOrder: 1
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

  const CMS = {
    BANNERS_KEY,

    getBanners: function (onlyActive = true) {
      const list = readList(BANNERS_KEY, DEFAULT_BANNERS);
      const filtered = onlyActive ? list.filter((b) => b.isActive !== false) : list;
      return filtered.sort((a, b) => {
        const orderDiff = (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0);
        if (orderDiff !== 0) return orderDiff;
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      });
    },

    getActiveBannerByPosition: function (position) {
      const active = CMS.getBanners(true).filter((b) => b.position === position);
      return active[0] || null;
    },

    refreshFromServer: async function (includeAll = false) {
      if (!HK.MySQL || !HK.MySQL.fetchCmsBanners) return false;
      const bRes = await HK.MySQL.fetchCmsBanners(includeAll);
      if (bRes && bRes.ok && Array.isArray(bRes.data.banners)) {
        saveList(BANNERS_KEY, bRes.data.banners);
        return true;
      }
      return false;
    },

    saveBannerAsync: async function (bannerData) {
      const isEdit = Boolean(bannerData && bannerData.id);
      try {
        sessionStorage.removeItem("hkstore_v1_last_sync_at");
      } catch (e) {}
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
    }
  };

  HK.CMS = CMS;
})(window.HKStore);
