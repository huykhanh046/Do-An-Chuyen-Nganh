/**
 * HK STORE - STREETWEAR MINIMALIST
 * Điều phối Bảng Điều khiển Quản trị Hệ thống (Admin Dashboard Orchestrator)
 * Các tab nghiệp vụ được tách độc lập tại assets/js/pages/admin/*.js
 */
(function () {
  "use strict";

  const Auth = HKStore.Auth;
  const UI = HKStore.UI;

  const TAB_ORDER = ["overview", "products", "orders", "users", "cms"];
  const TAB_TITLES = {
    overview: "TỔNG QUAN HỆ THỐNG",
    products: "QUẢN LÝ SẢN PHẨM & TỒN KHO",
    orders: "QUẢN LÝ ĐƠN HÀNG",
    users: "DỮ LIỆU NGƯỜI DÙNG & TIẾP CẬN",
    cms: "CMS QUẢN LÝ BANNER & LOOKBOOK"
  };

  let currentTab = "";

  function renderActiveTab(tabKey) {
    const modules = (window.HKStore && window.HKStore.AdminModules) || {};
    if (tabKey === "overview" && modules.Overview) modules.Overview.render();
    else if (tabKey === "products" && modules.Products) modules.Products.render();
    else if (tabKey === "orders" && modules.Orders) modules.Orders.render();
    else if (tabKey === "users" && modules.Users) modules.Users.render();
    else if (tabKey === "cms" && modules.CMS) modules.CMS.render();
  }

  function switchTab(tabKey, isInitial = false) {
    const prevIdx = TAB_ORDER.indexOf(currentTab);
    const nextIdx = TAB_ORDER.indexOf(tabKey);
    const direction = prevIdx === -1 || nextIdx >= prevIdx ? 1 : -1;
    currentTab = tabKey;

    document.querySelectorAll(".js-admin-nav-item").forEach((item) => {
      if (item.getAttribute("data-tab") === tabKey) {
        item.classList.add("active");
      } else {
        item.classList.remove("active");
      }
    });

    const titleEl = document.getElementById("admin-header-title");
    if (titleEl && TAB_TITLES[tabKey]) {
      titleEl.textContent = TAB_TITLES[tabKey];
    }

    const renderTabData = () => renderActiveTab(tabKey);
    const allPanes = document.querySelectorAll(".js-admin-tab-content");
    const activePane = document.getElementById(`admin-pane-${tabKey}`);

    if (isInitial || !UI.switchTabPane) {
      allPanes.forEach((pane) => {
        pane.style.display = pane === activePane ? "block" : "none";
      });
      renderTabData();
      if (activePane && UI.initScrollReveals) UI.initScrollReveals(activePane);
    } else {
      UI.switchTabPane(allPanes, activePane, direction, renderTabData);
    }
  }

  function setupSidebar() {
    document.querySelectorAll(".js-admin-nav-item").forEach((item) => {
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
      renderActiveTab(currentTab);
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

  window.HKStore = window.HKStore || {};
  window.HKStore.Admin = {
    getCurrentTab: () => currentTab,
    switchTab,
    refreshOverview: () => renderActiveTab("overview"),
    refreshCurrentTab: () => renderActiveTab(currentTab)
  };

  document.addEventListener("DOMContentLoaded", initAdminPage);
})();
