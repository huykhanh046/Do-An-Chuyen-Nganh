window.HKStore = window.HKStore || {};

(function (HK) {
  "use strict";

  const PREFIX = "hkstore_v1_";
  const KEYS = {
    PRODUCTS: PREFIX + "products",
    USERS: PREFIX + "users",
    ORDERS: PREFIX + "orders",
    SESSION: PREFIX + "session",
    INITIALIZED: PREFIX + "initialized",
    SEED_HASH: PREFIX + "seed_hash",
    GUEST_CART: PREFIX + "cart_guest",
    USER_CART_PREFIX: PREFIX + "cart_"
  };

  const EVICTABLE_CACHE_KEYS = [
    "hkstore_v1_cms_banners",
    "hkstore_v1_categories",
    KEYS.PRODUCTS,
    "hkstore_v1_reviews",
    KEYS.ORDERS,
    KEYS.USERS,
    "hkstore_v1_flash_sales",
    "hkstore_v1_home_showcases"
  ];

  const memoryCache = new Map();

  function isQuotaError(err) {
    return Boolean(
      err &&
        (err.name === "QuotaExceededError" ||
          err.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
          err.code === 22 ||
          err.code === 1014)
    );
  }

  function isEvictableKey(key) {
    return EVICTABLE_CACHE_KEYS.includes(key);
  }

  const Storage = {
    KEYS: KEYS,

    getRawString: function (key) {
      if (memoryCache.has(key)) {
        return memoryCache.get(key);
      }
      try {
        return localStorage.getItem(key);
      } catch (err) {
        return null;
      }
    },

    freeCacheSpace: function (exceptKey) {
      let freed = false;
      EVICTABLE_CACHE_KEYS.forEach((cacheKey) => {
        if (cacheKey === exceptKey) return;
        try {
          const existing = localStorage.getItem(cacheKey);
          if (existing !== null) {
            if (!memoryCache.has(cacheKey)) {
              memoryCache.set(cacheKey, existing);
            }
            localStorage.removeItem(cacheKey);
            freed = true;
          }
        } catch (err) {}
      });
      return freed;
    },

    get: function (key, defaultValue) {
      try {
        const raw = memoryCache.has(key) ? memoryCache.get(key) : localStorage.getItem(key);
        if (raw === null || raw === undefined) {
          return defaultValue !== undefined ? defaultValue : null;
        }
        return JSON.parse(raw);
      } catch (err) {
        console.error(`[HKStore.Storage] Lỗi khi đọc key "${key}":`, err);
        return defaultValue !== undefined ? defaultValue : null;
      }
    },

    setRaw: function (key, value, options) {
      const opts = options || {};
      let serialized;
      try {
        serialized = JSON.stringify(value);
      } catch (err) {
        console.error(`[HKStore.Storage] Lỗi tuần tự hóa key "${key}":`, err);
        return false;
      }

      memoryCache.set(key, serialized);

      try {
        localStorage.setItem(key, serialized);
        return true;
      } catch (err) {
        if (isQuotaError(err)) {
          const isOnline = Boolean(HK.MySQL && HK.MySQL.isOnline);
          if (opts.silentCache || (isOnline && isEvictableKey(key))) {
            try {
              localStorage.removeItem(key);
            } catch (removeErr) {}
            try {
              sessionStorage.removeItem("hkstore_v1_last_sync_at");
            } catch (ssErr) {}
            return true;
          }

          Storage.freeCacheSpace(key);
          try {
            sessionStorage.removeItem("hkstore_v1_last_sync_at");
          } catch (ssErr) {}
          try {
            localStorage.setItem(key, serialized);
            return true;
          } catch (retryErr) {
            if (isEvictableKey(key)) {
              try {
                localStorage.removeItem(key);
              } catch (removeErr) {}
              return true;
            }
            console.error(`[HKStore.Storage] Lỗi khi ghi key "${key}":`, retryErr);
            if (!opts.silent && HK.UI && HK.UI.showToast) {
              HK.UI.showToast("Bộ nhớ trình duyệt (localStorage) đã đầy!", "error");
            }
            return false;
          }
        }
        console.error(`[HKStore.Storage] Lỗi khi ghi key "${key}":`, err);
        return false;
      }
    },

    set: function (key, value, options) {
      if (
        Array.isArray(value) &&
        (key === KEYS.PRODUCTS || key === KEYS.ORDERS || key === KEYS.USERS)
      ) {
        const prevList = Storage.get(key, []);
        const prevMap = new Map();
        if (Array.isArray(prevList)) {
          prevList.forEach((item) => {
            if (item && item.id) prevMap.set(item.id, item);
          });
        }
        value.forEach((item) => {
          if (!item || typeof item !== "object" || !item.id) return;
          const prevItem = prevMap.get(item.id);
          if (!prevItem) {
            item._rev = Number(item._rev) || 1;
          } else {
            const prevRev = Number(prevItem._rev) || 0;
            const curRev = Number(item._rev) || 0;
            const baseRev = Math.max(prevRev, curRev);
            const clonePrev = { ...prevItem };
            const cloneCur = { ...item };
            delete clonePrev._rev;
            delete cloneCur._rev;
            if (JSON.stringify(clonePrev) !== JSON.stringify(cloneCur)) {
              item._rev = baseRev + 1;
            } else {
              item._rev = baseRev;
            }
          }
        });
      }

      return Storage.setRaw(key, value, options);
    },

    remove: function (key) {
      memoryCache.delete(key);
      try {
        localStorage.removeItem(key);
        return true;
      } catch (err) {
        console.error(`[HKStore.Storage] Lỗi khi xóa key "${key}":`, err);
        return false;
      }
    },

    computeHash: function (obj) {
      const str = typeof obj === "string" ? obj : JSON.stringify(obj || {});
      let hash = 0;
      for (let i = 0; i < str.length; i++) {
        hash = (hash << 5) - hash + str.charCodeAt(i);
        hash |= 0;
      }
      return String(hash);
    },

    initSeedData: function (forceReset = false) {
      if (!window.HK_SEED_DATA) return false;

      const isInitialized = Storage.get(KEYS.INITIALIZED, false);
      const currentSeedHash = Storage.computeHash(window.HK_SEED_DATA.products);
      const savedSeedHash = Storage.get(KEYS.SEED_HASH, null);

      if (!isInitialized || forceReset) {
        Storage.set(KEYS.PRODUCTS, window.HK_SEED_DATA.products);
        Storage.set(KEYS.USERS, window.HK_SEED_DATA.users);
        Storage.set(KEYS.ORDERS, window.HK_SEED_DATA.orders);
        Storage.set(KEYS.SEED_HASH, currentSeedHash);
        Storage.set(KEYS.INITIALIZED, true);

        if (forceReset) {
          Storage.remove(KEYS.SESSION);
          Storage.remove(KEYS.GUEST_CART);
          for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k && k.startsWith(KEYS.USER_CART_PREFIX)) {
              localStorage.removeItem(k);
            }
          }
        }

        console.log("[HKStore] Đã khởi tạo dữ liệu ban đầu thành công.");
        return true;
      }

      if (savedSeedHash !== null && savedSeedHash !== currentSeedHash) {
        const currentProds = Storage.get(KEYS.PRODUCTS, []);
        const seedProds = Array.isArray(window.HK_SEED_DATA.products) ? window.HK_SEED_DATA.products : [];
        let deletedIds = [];
        try {
          const rawDel = localStorage.getItem("hkstore_v1_deleted_ids");
          if (rawDel) deletedIds = JSON.parse(rawDel) || [];
        } catch (e) {}
        const deletedSet = new Set(deletedIds);

        const seedIds = new Set(seedProds.map((p) => p.id));
        const customLocalProds = currentProds.filter((p) => p && p.id && !seedIds.has(p.id) && !deletedSet.has(p.id));
        const filteredSeedProds = seedProds.filter((p) => p && p.id && !deletedSet.has(p.id));

        Storage.setRaw(KEYS.PRODUCTS, [...customLocalProds, ...filteredSeedProds]);
        Storage.setRaw(KEYS.SEED_HASH, currentSeedHash);
        console.log("[HKStore] Phát hiện thay đổi trong source code seed.js. Đã hợp nhất sản phẩm mới vào web.");
        return true;
      }

      return false;
    },

    formatCurrency: function (amount) {
      const num = Number(amount) || 0;
      return new Intl.NumberFormat("vi-VN", {
        style: "currency",
        currency: "VND"
      }).format(num);
    },

    formatDate: function (isoString) {
      if (!isoString) return "";
      try {
        const d = new Date(isoString);
        if (isNaN(d.getTime())) return isoString;
        return new Intl.DateTimeFormat("vi-VN", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit"
        }).format(d);
      } catch (e) {
        return isoString;
      }
    },

    normalizeText: function (str) {
      if (!str) return "";
      return str
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "d")
        .trim();
    },

    generateId: function (prefix = "ID") {
      const now = new Date();
      const datePart = now.toISOString().slice(0, 10).replace(/-/g, "");
      const randPart = Math.floor(1000 + Math.random() * 9000);
      return `${prefix}-${datePart}-${randPart}`;
    },

    escapeHTML: function (str) {
      if (str === null || str === undefined) return "";
      return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    },

    getUrlParam: function (key) {
      const urlParams = new URLSearchParams(window.location.search);
      return urlParams.get(key);
    }
  };

  Storage.initSeedData(false);

  HK.Storage = Storage;
})(window.HKStore);
