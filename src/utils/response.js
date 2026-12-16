/**
 * 统一响应格式（src/utils/response.js）
 * ------------------------------------------------------------
 * 成功：{ success: true,  message: 'ok', data: {...} }
 * 失败：{ success: false, code: 40001, message: '用户名已存在' }
 *
 * 前端 axios 拦截器只需判断 success，就能统一处理成功/失败，
 * 不需要在每个请求里写不同的判断逻辑。
 */

function ok(res, data = null, message = 'ok', status = 200) {
  return res.status(status).json({ success: true, message, data });
}

function created(res, data = null, message = '创建成功') {
  return ok(res, data, message, 201);
}

function fail(res, message = '请求失败', code = 40000, status = 400) {
  return res.status(status).json({ success: false, code, message });
}

/**
 * 分页数据包装，统一字段名，前端分页组件直接对接
 * @param {Array}  list     当前页数据
 * @param {number} total    总条数
 * @param {number} page     当前页码
 * @param {number} pageSize 每页条数
 */
function paginated(res, list, total, page, pageSize) {
  return ok(res, {
    list,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize) || 1,
  });
}

module.exports = { ok, created, fail, paginated };
