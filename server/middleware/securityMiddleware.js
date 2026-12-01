/**
 * HK STORE - SECURITY HEADERS & SENSITIVE FILE PROTECTION MIDDLEWARE
 */
function securityHeaders(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
}

function blockSensitiveFiles(req, res, next) {
  const reqPath = (req.path || "").toLowerCase();
  const blockedPrefixes = ["/.env", "/.git", "/server", "/node_modules", "/security", "/tests"];
  const blockedExact = [
    "/package.json",
    "/package-lock.json",
    "/database_setup.sql",
    "/database_setup_sqlserver.sql",
    "/agents.md"
  ];
  if (
    blockedPrefixes.some((p) => reqPath === p || reqPath.startsWith(p + "/") || reqPath.startsWith(p + ".")) ||
    blockedExact.includes(reqPath) ||
    reqPath.endsWith(".sql")
  ) {
    return res.status(403).json({ status: "error", message: "Truy cập bị từ chối." });
  }
  next();
}

module.exports = {
  securityHeaders,
  blockSensitiveFiles
};
