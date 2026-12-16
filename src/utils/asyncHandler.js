/**
 * 异步路由包装器（src/utils/asyncHandler.js）
 * ------------------------------------------------------------
 * Express 4 不会自动捕获 async 函数里 reject 的 Promise，
 * 如果不包一层，业务里 throw 的错误会变成「未处理的 Promise 拒绝」，
 * 请求会一直挂起（前端看到加载圈转不停）。
 *
 * 用法：
 *   router.get('/xxx', asyncHandler(async (req, res) => { ... }))
 * 这样抛出的错误（包括自定义 AppError）都会流向全局错误处理器。
 */

function asyncHandler(handler) {
  return function wrapped(req, res, next) {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

module.exports = asyncHandler;
