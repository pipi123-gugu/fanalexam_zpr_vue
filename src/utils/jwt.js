/**
 * JWT 令牌工具（src/utils/jwt.js）
 * ------------------------------------------------------------
 * 认证方案：短时效访问令牌（默认 2 小时）。
 *   - 令牌只放用户 id 和用户名，绝不放密码等敏感信息（JWT 只是 base64，可被解码）；
 *   - 签名用 HS256 + 服务端密钥，客户端篡改内容会导致验签失败；
 *   - 前端把令牌放在请求头 Authorization: Bearer xxx，
 *     不放 URL（会被日志/历史记录泄露），也不放 localStorage（XSS 可读取）。
 */

const jwt = require('jsonwebtoken');
const config = require('../config');
const { UnauthorizedError } = require('./errors');

/**
 * 签发令牌
 * @param {{id:number, username:string}} user
 */
function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username },
    config.jwt.secret,
    { expiresIn: config.jwt.expiresIn }
  );
}

/**
 * 校验并解析令牌，失败统一抛 401，避免每个调用点重复判断
 * @param {string} token
 * @returns {{id:number, username:string, iat:number, exp:number}}
 */
function verifyToken(token) {
  try {
    return jwt.verify(token, config.jwt.secret);
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new UnauthorizedError('登录已过期，请重新登录');
    }
    throw new UnauthorizedError('登录状态无效，请重新登录');
  }
}

module.exports = { signToken, verifyToken };
