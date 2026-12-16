/**
 * 类型化错误体系（src/utils/errors.js）
 * ------------------------------------------------------------
 * 为什么要自定义错误类？
 *   如果业务代码直接 throw new Error('xxx')，全局错误处理器无法区分
 *   「用户输错了」和「服务器炸了」，只能一律返回 500，
 *   前端就没法给出“用户名已存在”这种友好提示。
 *
 *   这里给每类错误带上 status（HTTP 状态码）和 code（业务错误码），
 *   业务层只管抛，错误处理器统一翻译成规范 JSON。
 *
 * 错误码约定（前端可按 code 做精细化提示）：
 *   40001 参数校验失败    40101 未登录/令牌失效   40301 无权限
 *   40401 资源不存在      40901 数据冲突（如用户名重复）
 *   50000 服务器内部错误
 */

class AppError extends Error {
  constructor(message, status = 400, code = 40000) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    // 标记为“可预期错误”：日志里只记 warn，不打完整堆栈，避免噪音
    this.isOperational = true;
  }
}

/** 参数校验失败：缺字段、格式不对、超长等 */
class ValidationError extends AppError {
  constructor(message = '请求参数不合法') {
    super(message, 400, 40001);
    this.name = 'ValidationError';
  }
}

/** 未登录或令牌无效 */
class UnauthorizedError extends AppError {
  constructor(message = '请先登录') {
    super(message, 401, 40101);
    this.name = 'UnauthorizedError';
  }
}

/** 已登录但没有操作权限（例如访问别人的私有提示词） */
class ForbiddenError extends AppError {
  constructor(message = '没有权限执行该操作') {
    super(message, 403, 40301);
    this.name = 'ForbiddenError';
  }
}

/** 资源不存在 */
class NotFoundError extends AppError {
  constructor(message = '资源不存在') {
    super(message, 404, 40401);
    this.name = 'NotFoundError';
  }
}

/** 唯一约束冲突，例如用户名已被注册 */
class ConflictError extends AppError {
  constructor(message = '数据已存在') {
    super(message, 409, 40901);
    this.name = 'ConflictError';
  }
}

module.exports = {
  AppError,
  ValidationError,
  UnauthorizedError,
  ForbiddenError,
  NotFoundError,
  ConflictError,
};
