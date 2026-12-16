/**
 * 认证控制器（src/controllers/authController.js）
 * ------------------------------------------------------------
 * 控制器只做三件事：取参数 → 调服务 → 返回统一响应。
 * 这里不出现任何业务判断（查重、加密都在 authService）。
 */

const authService = require('../services/authService');
const { ok, created } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * POST /api/auth/register
 * body: { username, password }
 */
const register = asyncHandler(async (req, res) => {
  const result = await authService.register(req.body || {});
  return created(res, result, '注册成功，已自动登录');
});

/**
 * POST /api/auth/login
 * body: { username, password }
 */
const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body || {});
  return ok(res, result, '登录成功');
});

/**
 * GET /api/auth/me
 * 需要登录：前端刷新页面时用它校验令牌是否仍然有效
 */
const me = asyncHandler(async (req, res) => {
  const user = await authService.getProfile(req.user.id);
  return ok(res, { user });
});

module.exports = { register, login, me };
