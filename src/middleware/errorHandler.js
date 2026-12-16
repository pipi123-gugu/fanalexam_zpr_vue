/**
 * 全局错误处理（src/middleware/errorHandler.js）
 * ------------------------------------------------------------
 * 必须放在所有路由之后注册（app.js 里最后一个 use）。
 * 职责：
 *   1. 把各种来源的错误统一翻译成前端能用的 JSON；
 *   2. 对「可预期错误」（AppError）只返回业务文案，不暴露内部细节；
 *   3. 对「未预期错误」（数据库挂了、代码 bug）统一返回 50000，
 *      完整堆栈只写日志，绝不返回给客户端（防信息泄露）；
 *   4. 识别 MySQL 常见错误码，给出可读提示。
 */

const config = require('../config');
const logger = require('../utils/logger');
const { AppError } = require('../utils/errors');
const { fail } = require('../utils/response');

/** 404 兜底：没有任何路由命中时 */
function notFoundHandler(req, res) {
  return fail(res, `接口不存在：${req.method} ${req.originalUrl}`, 40400, 404);
}

/**
 * 数据库错误码 → 友好文案（PostgreSQL，SQLSTATE 五位码）
 * 这些是课程作业里最常遇到的几种
 */
function translateDatabaseError(error) {
  switch (error.code) {
    case '23505': // unique_violation 唯一约束冲突
      return { status: 409, code: 40901, message: '数据已存在，请勿重复提交' };
    case '23503': // foreign_key_violation 外键约束
      return { status: 400, code: 40001, message: '关联的数据不存在' };
    case '22001': // string_data_right_truncation 字段超长
      return { status: 400, code: 40001, message: '输入内容超出字段长度限制' };
    case '3D000': // invalid_catalog_name 数据库不存在
      return { status: 500, code: 50001, message: '数据库不存在，请先执行建表脚本' };
    case '28P01': // invalid_password 密码错误
    case '28000': // invalid_authorization_specification 认证失败
    case 'ECONNREFUSED':
    case 'ETIMEDOUT':
    case 'ENOTFOUND':
      return { status: 500, code: 50002, message: '数据库连接异常，请检查数据库服务与配置' };
    default:
      return null;
  }
}

// eslint-disable-next-line no-unused-vars
function errorHandler(error, req, res, next) {
  // ---- 1. 可预期的业务错误 ----
  if (error instanceof AppError) {
    // 4xx 属于用户输入问题，记 warn 即可，不需要完整堆栈
    logger.warn('业务错误', {
      requestId: req.requestId,
      code: error.code,
      message: error.message,
      path: req.originalUrl,
    });
    return fail(res, error.message, error.code, error.status);
  }

  // ---- 2. 数据库常见错误 ----
  const dbTranslated = translateDatabaseError(error);
  if (dbTranslated) {
    logger.error('数据库错误', {
      requestId: req.requestId,
      code: error.code,
      message: error.message,
      path: req.originalUrl,
    });
    return fail(res, dbTranslated.message, dbTranslated.code, dbTranslated.status);
  }

  // ---- 3. 请求体不是合法 JSON ----
  if (error.type === 'entity.parse.failed') {
    return fail(res, '请求体不是合法的 JSON 格式', 40001, 400);
  }

  // ---- 4. 未预期错误：只记日志，不暴露细节 ----
  logger.error('未处理异常', {
    requestId: req.requestId,
    message: error.message,
    // 开发环境把堆栈写进日志，方便定位；生产环境同样写日志但不返回
    stack: error.stack,
    path: req.originalUrl,
    method: req.method,
  });

  const message = config.isProduction
    ? '服务器开小差了，请稍后再试'
    : `服务器内部错误：${error.message}`;

  return fail(res, message, 50000, 500);
}

module.exports = { errorHandler, notFoundHandler };
