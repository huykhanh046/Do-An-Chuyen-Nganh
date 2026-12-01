/**
 * HK STORE - ADMIN MODULE: OVERVIEW TAB
 * Thống kê tổng quan doanh thu, đơn hàng và cảnh báo tồn kho.
 */
(function () {
  "use strict";

  window.HKStore = window.HKStore || {};
  window.HKStore.AdminModules = window.HKStore.AdminModules || {};

  function render() {
    const Storage = HKStore.Storage;
    const Orders = HKStore.Orders;
    const UI = HKStore.UI;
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
            <td><span class="badge" style="background:#000; color:#fff;">HẾT HÀNG (0)</span></td>
          </tr>
        `
          )
          .join("");
      }
    }
  }

  window.HKStore.AdminModules.Overview = { render };
})();
