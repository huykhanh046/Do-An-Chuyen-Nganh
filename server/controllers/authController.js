/**
 * HK STORE - AUTHENTICATION & USERS CONTROLLER
 */
const { sendServerError } = require("../utils/errors");
const { mapUserRow } = require("../utils/mappers");
const authService = require("../services/authService");

async function login(req, res) {
  try {
    const result = await authService.login({ ...(req.body || {}), ip: req.ip });
    return res.json({ status: "ok", ...result });
  } catch (err) {
    return sendServerError(res, "POST /api/auth/login", err);
  }
}

async function requestRegisterOtp(req, res) {
  try {
    const result = await authService.requestRegisterOtp({ ...(req.body || {}), ip: req.ip });
    return res.json({ status: "ok", ...result });
  } catch (err) {
    return sendServerError(res, "POST /api/auth/register/request-otp", err);
  }
}

async function register(req, res) {
  try {
    const result = await authService.register({ ...(req.body || {}), ip: req.ip });
    return res.status(201).json({ status: "ok", ...result });
  } catch (err) {
    return sendServerError(res, "POST /api/auth/register", err);
  }
}

function me(req, res) {
  return res.json({ status: "ok", user: mapUserRow(req.user) });
}

async function requestPasswordReset(req, res) {
  try {
    const result = await authService.requestPasswordReset({ ...(req.body || {}), ip: req.ip });
    return res.json({ status: "ok", ...result });
  } catch (err) {
    return sendServerError(res, "POST /api/auth/forgot-password/request", err);
  }
}

async function resetPassword(req, res) {
  try {
    const result = await authService.resetPassword({ ...(req.body || {}), ip: req.ip });
    return res.json({ status: "ok", ...result });
  } catch (err) {
    return sendServerError(res, "POST /api/auth/forgot-password/reset", err);
  }
}

async function updateProfile(req, res) {
  try {
    const user = await authService.updateProfile(req.user, req.body || {});
    return res.json({ status: "ok", user });
  } catch (err) {
    return sendServerError(res, "PUT /api/auth/profile", err);
  }
}

async function listUsers(req, res) {
  try {
    const users = await authService.listUsers();
    return res.json({ status: "ok", users });
  } catch (err) {
    return sendServerError(res, "GET /api/users", err);
  }
}

async function deleteUser(req, res) {
  try {
    const result = await authService.deleteUser(req.user, req.params.id);
    return res.json({ status: "ok", ...result });
  } catch (err) {
    return sendServerError(res, "DELETE /api/users/:id", err);
  }
}

module.exports = {
  login,
  requestRegisterOtp,
  register,
  me,
  requestPasswordReset,
  resetPassword,
  updateProfile,
  listUsers,
  deleteUser
};
