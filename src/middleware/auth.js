/**
 * 登录态校验中间件（src/middleware/auth.js）
 * ------------------------------------------------------------
 * 提供两个中间件，顺序不能乱（都在路由之前）：
 *
 *   requireAuth  —— 必须登录。未登录/令牌过期直接 401，后续控制器不会执行。
 *                   用于：发布提示词、收藏、评论、查看“我的”数据。
 *
 *   optionalAuth —— 可选登录。有令牌就解析出用户；没有也放行，req.user = null。
 *                   用于：列表页、详情页（游客也能看公开内容，
 *                   登录用户额外能看到自己的私有提示词和收藏状态）。
 *
 * 令牌来源只认请求头 Authorization: Bearer <token>，
 * 不接受 query 参数（避免令牌出现在访问日志、浏览器历史里被泄露）。
 */

const { verifyToken } = require('../utils/jwt');
const { UnauthorizedError } = require('../utils/errors');

/**
 * 从请求头解析 Bearer 令牌
 * @returns {string|null}
 */
function extractToken(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (!token || scheme.toLowerCase() !== 'bearer') return null;
  return token.trim();
}

/**
 * 必须登录
 */
function requireAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    return next(new UnauthorizedError('请先登录后再操作'));
  }
  try {
    const payload = verifyToken(token);
    // 挂在 req.user 上供后续控制器使用，只含 id 和 username
    req.user = { id: payload.id, username: payload.username };
    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * 可选登录：解析失败不报错，按游客处理
 */
function optionalAuth(req, res, next) {
  const token = extractToken(req);
  if (!token) {
    req.user = null;
    return next();
  }
  try {
    const payload = verifyToken(token);
    req.user = { id: payload.id, username: payload.username };
  } catch (error) {
    // 令牌过期也当游客处理，保证公开列表依然能浏览
    req.user = null;
  }
  return next();
}

module.exports = { requireAuth, optionalAuth, extractToken };
