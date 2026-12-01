/**
 * HK STORE - DATA MAPPERS & VALIDATION HELPERS (MYSQL ROW <-> API DTO)
 */
const SHIPPING_CARRIERS = {
  spx: "SPX Express (Shopee)",
  ghn: "GHN - Giao Hàng Nhanh",
  ghtk: "GHTK - Giao Hàng Tiết Kiệm",
  viettelpost: "Viettel Post",
  jt: "J&T Express",
  vnpost: "VNPost - Bưu điện Việt Nam",
  ninjavan: "Ninja Van",
  other: "Đơn vị vận chuyển khác"
};

function normalizeDateToIso(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  const str = String(val);
  if (str.includes("T")) return str;
  return str.replace(" ", "T") + "+07:00";
}

function mapUserRow(u) {
  if (!u) return null;
  return {
    id: String(u.id),
    fullName: u.full_name || "",
    email: u.email || "",
    phone: u.phone || "",
    address: u.address || "",
    avatarUrl: u.avatar_url || "",
    role: u.role || "customer",
    status: u.status || "active",
    isEmailVerified: Boolean(u.is_email_verified),
    emailVerifiedAt: normalizeDateToIso(u.email_verified_at),
    lastLoginAt: normalizeDateToIso(u.last_login_at),
    loginCount: Number(u.login_count) || 0,
    createdAt: normalizeDateToIso(u.created_at),
    updatedAt: normalizeDateToIso(u.updated_at)
  };
}

function mapCategoryRow(c) {
  return {
    id: String(c.id),
    name: c.name,
    slug: c.slug,
    description: c.description || "",
    imageUrl: c.image_url || ""
  };
}

function mapVariantRow(v) {
  return {
    id: String(v.id),
    productId: String(v.product_id),
    sku: v.sku || "",
    size: v.size || "M",
    colorName: v.color || "",
    colorCode: v.color_code || "#111111",
    price: Number(v.price) || 0,
    stock: Number(v.stock_quantity) || 0,
    imageUrl: v.image_url || ""
  };
}

function parseImagesJson(rawJson, fallbackThumb) {
  let images = [];
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (Array.isArray(parsed)) {
        images = parsed.filter((x) => typeof x === "string" && x.trim() !== "");
      }
    } catch (e) {}
  }
  if (images.length === 0 && fallbackThumb) {
    images = [fallbackThumb];
  }
  if (images.length === 0) {
    images = ["assets/images/error-404.svg"];
  }
  return images;
}

function mapProductRow(p, variants = []) {
  return {
    id: String(p.id),
    name: p.name || "",
    slug: p.slug || "",
    category: p.category_slug || "ao-thun",
    categoryName: p.category_name || "Áo thun",
    badge: p.badge || null,
    price: Number(p.base_price) || 0,
    originalPrice: p.original_price !== null && p.original_price !== undefined ? Number(p.original_price) : null,
    material: p.material || "100% Cotton định lượng cao",
    fit: p.fit || "Boxy Oversize",
    description: p.description || "",
    images: parseImagesJson(p.images_json, p.thumbnail_url),
    variants: variants.map(mapVariantRow),
    status: p.is_active ? "active" : "archived",
    rating: Number(p.rating) || 5.0,
    reviewCount: Number(p.review_count) || 0,
    createdAt: normalizeDateToIso(p.created_at),
    updatedAt: normalizeDateToIso(p.updated_at)
  };
}

function normalizePaymentMethod(pm) {
  if (pm === "bank_transfer") return "banking";
  if (pm === "vnpay" || pm === "momo") return "gateway";
  return pm || "cod";
}

function normalizePaymentStatus(ps) {
  if (ps === "unpaid") return "pending";
  return ps || "pending";
}

function normalizeOrderStatus(os) {
  if (os === "completed") return "delivered";
  return os || "pending";
}

function mapOrderRow(o, items = []) {
  return {
    id: o.order_code,
    dbId: Number(o.id),
    userId: o.user_id !== null && o.user_id !== undefined ? String(o.user_id) : null,
    customerInfo: {
      fullName: o.customer_name || o.user_full_name || "",
      email: o.customer_email || o.user_email || "",
      phone: o.customer_phone || o.user_phone || "",
      address: o.customer_address || o.shipping_address_snapshot || "",
      note: o.note || ""
    },
    items: items.map((it) => ({
      productId: it.product_id ? String(it.product_id) : "",
      variantId: it.variant_id ? String(it.variant_id) : "",
      name: it.product_name_snapshot || "",
      image: it.image_snapshot || "assets/images/error-404.svg",
      sku: it.sku_snapshot || "",
      size: it.size_snapshot || "",
      colorName: it.color_name_snapshot || "",
      price: Number(it.unit_price) || 0,
      quantity: Number(it.quantity) || 1,
      lineTotal: Number(it.line_total) || (Number(it.unit_price) || 0) * (Number(it.quantity) || 1)
    })),
    subtotal: Number(o.subtotal) || 0,
    shippingFee: Number(o.shipping_fee) || 0,
    total: Number(o.total_amount) || 0,
    paymentMethod: normalizePaymentMethod(o.payment_method),
    paymentProvider:
      o.payment_provider || (o.payment_method === "vnpay" || o.payment_method === "momo" ? o.payment_method : null),
    paymentRef: o.payment_ref || null,
    paymentStatus: normalizePaymentStatus(o.payment_status),
    orderStatus: normalizeOrderStatus(o.order_status),
    shippingCarrier: o.shipping_carrier || "",
    shippingCarrierName:
      o.shipping_carrier_name || (o.shipping_carrier ? SHIPPING_CARRIERS[o.shipping_carrier] || o.shipping_carrier : ""),
    trackingCode: o.tracking_code || "",
    trackingUpdatedAt: normalizeDateToIso(o.tracking_updated_at),
    restocked: Boolean(o.restocked),
    cancelReason: o.cancel_reason || "",
    createdAt: normalizeDateToIso(o.created_at),
    updatedAt: normalizeDateToIso(o.updated_at)
  };
}

function mapReviewRow(r) {
  let dateLabel = "";
  try {
    const d = new Date(normalizeDateToIso(r.created_at));
    if (!isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const yyyy = d.getFullYear();
      dateLabel = `${dd}/${mm}/${yyyy}`;
    }
  } catch (e) {}
  return {
    id: String(r.id),
    productId: String(r.product_id),
    userId: r.user_id ? String(r.user_id) : null,
    author: r.author_name || "Khách hàng",
    rating: Number(r.rating) || 5,
    fitSpec: r.fit_spec || "",
    fitFeel: r.fit_feel || "Chuẩn form Oversize",
    date: dateLabel,
    comment: r.comment || "",
    createdAt: normalizeDateToIso(r.created_at)
  };
}

function mapBannerRow(r) {
  return {
    id: String(r.id),
    position: r.position || "hero_banner",
    title: r.title || "",
    subtitle: r.subtitle || "",
    imageUrl: r.image_url || "",
    linkUrl: r.link_url || "products.html",
    ctaText: r.cta_text || "",
    isActive: Boolean(Number(r.is_active)),
    sortOrder: Number(r.sort_order || 0),
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

function slugifyVietnamese(str) {
  return (
    String(str || "san-pham")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "san-pham"
  );
}

function isValidVietnamesePhone(phone) {
  const cleaned = String(phone || "").replace(/[\s.-]/g, "").trim();
  return !cleaned || /^(0|\+84)[0-9]{9,10}$/.test(cleaned);
}

module.exports = {
  SHIPPING_CARRIERS,
  normalizeDateToIso,
  mapUserRow,
  mapCategoryRow,
  mapVariantRow,
  parseImagesJson,
  mapProductRow,
  normalizePaymentMethod,
  normalizePaymentStatus,
  normalizeOrderStatus,
  mapOrderRow,
  mapReviewRow,
  mapBannerRow,
  slugifyVietnamese,
  isValidVietnamesePhone
};
