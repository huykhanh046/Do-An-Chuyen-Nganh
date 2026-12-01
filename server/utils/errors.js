/**
 * HK STORE - CENTRALIZED ERROR HANDLING
 */
class AppError extends Error {
  constructor(statusCode, message, extra = {}) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.extra = extra;
  }
}

function sendServerError(res, context, err) {
  if (err && err.statusCode) {
    return res.status(err.statusCode).json({
      status: "error",
      message: err.message,
      ...(err.extra || {})
    });
  }
  if (process.env.NODE_ENV !== "test") {
    console.error(`[API Error - ${context}]`, err);
  }
  return res.status(500).json({
    status: "error",
    message: "Hệ thống đang bận hoặc gặp sự cố kỹ thuật. Vui lòng thử lại sau."
  });
}

module.exports = {
  AppError,
  sendServerError
};
