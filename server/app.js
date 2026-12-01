/**
 * HK STORE - EXPRESS APPLICATION FACTORY
 * Kiến trúc phân lớp: Routes -> Controllers -> Services -> Repositories
 * Tách riêng khỏi server/index.js để hỗ trợ kiểm thử tự động (Jest + Supertest).
 */
const express = require("express");
const cors = require("cors");
const path = require("path");
const { ALLOWED_ORIGINS } = require("./config/env");
const { securityHeaders, blockSensitiveFiles } = require("./middleware/securityMiddleware");

const systemRoutes = require("./routes/systemRoutes");
const authRoutes = require("./routes/authRoutes");
const productRoutes = require("./routes/productRoutes");
const cartRoutes = require("./routes/cartRoutes");
const orderRoutes = require("./routes/orderRoutes");
const cmsRoutes = require("./routes/cmsRoutes");

function createApp() {
  const app = express();

  app.use(securityHeaders);
  app.use(
    cors({
      origin: function (origin, callback) {
        if (!origin || origin === "null" || ALLOWED_ORIGINS.has(origin)) {
          return callback(null, true);
        }
        return callback(new Error("CORS origin not allowed"));
      },
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization"]
    })
  );

  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(blockSensitiveFiles);
  app.use(express.static(path.join(__dirname, "..")));

  // Gắn các phân hệ API theo kiến trúc phân lớp
  app.use("/api", systemRoutes);
  app.use("/api", authRoutes);
  app.use("/api", productRoutes);
  app.use("/api", cartRoutes);
  app.use("/api", orderRoutes);
  app.use("/api", cmsRoutes);

  return app;
}

const app = createApp();

module.exports = { app, createApp };
