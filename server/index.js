/**
 * HK STORE - BACKEND SERVER ENTRY POINT
 */
const db = require("./db");
const { PORT } = require("./config/env");
const { app } = require("./app");
const cmsRepo = require("./repositories/cmsRepository");

app.listen(PORT, () => {
  console.log(`=====================================================`);
  console.log(`🚀 HK Store MySQL Backend API running at http://localhost:${PORT}`);
  console.log(`📡 MySQL Health Check Endpoint: http://localhost:${PORT}/api/health`);
  console.log(`🗄️ MySQL Database Target: ${db.dbConfig.database} (${db.dbConfig.host}:${db.dbConfig.port})`);
  console.log(`=====================================================`);
  cmsRepo.ensureCmsReady();
});
