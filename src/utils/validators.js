/**
 * 通用输入校验工具（src/utils/validators.js）
 * ------------------------------------------------------------
 * 原则：所有来自客户端的数据一律在边界处校验，绝不信任前端。
 * 前端已经做了必填和长度提示，后端仍然要再校验一遍——
 * 因为请求可以被 Postman / curl 直接伪造。
 *
 * 这里只做「类型 + 长度 + 枚举」这类轻量校验，不引入第三方校验库，
 * 保持课程作业的轻量目标。
 */

const { ValidationError } = require('./errors');

/**
 * 必填字符串：去首尾空格后校验长度
 * @param {*} value 原始值
 * @param {string} field 中文字段名，用于错误提示
 * @param {{min?:number, max?:number}} [options]
 * @returns {string} 处理后的字符串
 */
function requireString(value, field, { min = 1, max = 255 } = {}) {
  if (typeof value !== 'string') {
    throw new ValidationError(`${field}不能为空`);
  }
  const trimmed = value.trim();
  if (trimmed.length < min) {
    throw new ValidationError(min > 1 ? `${field}至少需要 ${min} 个字符` : `${field}不能为空`);
  }
  if (trimmed.length > max) {
    throw new ValidationError(`${field}不能超过 ${max} 个字符`);
  }
  return trimmed;
}

/**
 * 可选字符串：为空时返回 null，并保留原始换行（备注需要换行）
 */
function optionalString(value, field, { max = 1000 } = {}) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new ValidationError(`${field}格式不正确`);
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > max) {
    throw new ValidationError(`${field}不能超过 ${max} 个字符`);
  }
  return trimmed;
}

/**
 * 枚举校验：值必须在允许列表里，防止前端绕过下拉框传脏数据
 * @param {*} value
 * @param {string[]} allowed
 * @param {string} field
 */
function oneOf(value, allowed, field) {
  if (!allowed.includes(value)) {
    throw new ValidationError(`${field}只能是：${allowed.join(' / ')}`);
  }
  return value;
}

/**
 * 正整数 id 校验（路径参数是字符串，需要显式转换）
 * @param {*} value
 * @param {string} field
 */
function requirePositiveInt(value, field = 'ID') {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new ValidationError(`${field}格式不正确`);
  }
  return num;
}

/**
 * 分页参数归一化：页码最小 1，每页 1~50 条，防止有人传 pageSize=99999 拖垮数据库
 */
function normalizePagination({ page, pageSize }) {
  const p = Number.parseInt(page, 10);
  const size = Number.parseInt(pageSize, 10);
  return {
    page: Number.isInteger(p) && p > 0 ? p : 1,
    pageSize: Number.isInteger(size) && size > 0 ? Math.min(size, 50) : 9,
  };
}

module.exports = {
  requireString,
  optionalString,
  oneOf,
  requirePositiveInt,
  normalizePagination,
};
