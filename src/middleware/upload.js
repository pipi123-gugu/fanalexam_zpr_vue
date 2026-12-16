/**
 * 图片上传中间件（src/middleware/upload.js）
 * ------------------------------------------------------------
 * 接收 multipart/form-data 中的单张图片，校验类型与大小后放到 req.file（内存 Buffer）。
 * 后续由 uploadController 决定落到本地磁盘（开发环境）还是 Supabase Storage（线上）。
 *
 * 为什么不用 multer？
 *   部署到 Supabase Edge Functions（Deno 运行时）后，multer 依赖的 busboy 在
 *   Node 兼容层里处理 multipart 时会直接把 worker 弄崩（HTTP 503 空响应）。
 *   所以这里用纯 JS 解析 multipart 请求体，零原生依赖，本地 Node 与 Edge 运行时行为一致。
 *
 * 安全要点（课程答辩可讲）：
 *   1. 只允许图片 MIME 类型（png/jpg/jpeg/webp/gif），拒绝 .exe/.js 等可执行文件；
 *   2. 限制单文件大小（默认 5MB），防止大文件打满磁盘/内存；
 *   3. 文件名由服务端重新生成（时间戳 + 随机串 + 安全后缀），
 *      不使用用户上传的原始文件名，避免 ../../ 路径穿越与同名覆盖；
 *   4. 后缀从白名单反查，不直接取用户文件名的后缀。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config');
const { ValidationError } = require('../utils/errors');
const logger = require('../utils/logger');

// MIME → 安全后缀的白名单映射
const MIME_EXT_MAP = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

// 本地磁盘模式：启动时确保上传目录存在
const localDiskEnabled = !config.storage.enabled;
if (localDiskEnabled && !fs.existsSync(config.upload.dir)) {
  fs.mkdirSync(config.upload.dir, { recursive: true });
  logger.info('已创建上传目录', { dir: config.upload.dir });
}

/**
 * 从 Content-Type 里取 multipart 的 boundary
 */
function parseBoundary(contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  return match ? (match[1] || match[2]).trim() : '';
}

/**
 * 解析 multipart/form-data 请求体，返回所有 part
 * 每个 part：{ field, filename, mimetype, data(Buffer) }
 */
function parseMultipart(buffer, boundary) {
  const delimiter = Buffer.from(`--${boundary}`);
  const parts = [];
  let index = buffer.indexOf(delimiter);

  while (index !== -1) {
    let start = index + delimiter.length;
    // 结束标记 --boundary--
    if (buffer[start] === 0x2d && buffer[start + 1] === 0x2d) break;
    // 跳过分隔符后的 CRLF
    if (buffer[start] === 0x0d && buffer[start + 1] === 0x0a) start += 2;

    const nextIndex = buffer.indexOf(delimiter, start);
    if (nextIndex === -1) break;

    // 去掉下一个边界前的 CRLF
    let end = nextIndex;
    if (end >= 2 && buffer[end - 2] === 0x0d && buffer[end - 1] === 0x0a) end -= 2;

    const partBuf = buffer.subarray(start, end);
    const headerEnd = partBuf.indexOf('\r\n\r\n');
    if (headerEnd !== -1) {
      const headerText = partBuf.subarray(0, headerEnd).toString('utf8');
      const data = partBuf.subarray(headerEnd + 4);
      const headers = {};
      for (const line of headerText.split('\r\n')) {
        const colon = line.indexOf(':');
        if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] = line.slice(colon + 1).trim();
      }
      const disposition = headers['content-disposition'] || '';
      const field = (/name="([^"]*)"/i.exec(disposition) || [])[1] || '';
      const filename = (/filename="([^"]*)"/i.exec(disposition) || [])[1] || '';
      const mimetype = (headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      parts.push({ field, filename, mimetype, data });
    }
    index = nextIndex;
  }
  return parts;
}

/**
 * 单图上传中间件：字段名固定为 image
 * 校验通过后 req.file = { buffer, mimetype, size, originalname }
 */
function singleImage(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  // 非 multipart 请求（比如前端没带文件）：不在这里报错，交给 controller 提示「请选择要上传的图片」
  if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
    return next();
  }

  const boundary = parseBoundary(contentType);
  if (!boundary) {
    return next(new ValidationError('上传请求格式不正确'));
  }

  const limit = config.upload.maxSizeBytes;
  // multipart 头部/分隔符有额外开销，整体接收上限略放宽，文件大小以精确校验为准
  const rawLimit = limit + 64 * 1024;
  const chunks = [];
  let received = 0;
  let aborted = false;

  req.on('data', (chunk) => {
    if (aborted) return;
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    received += buf.length;
    if (received > rawLimit) {
      aborted = true;
      return next(new ValidationError(`图片大小不能超过 ${Math.round(limit / 1024 / 1024)}MB`));
    }
    chunks.push(buf);
  });

  req.on('error', (error) => {
    if (aborted) return;
    aborted = true;
    return next(error);
  });

  req.on('end', () => {
    if (aborted) return;
    try {
      const parts = parseMultipart(Buffer.concat(chunks), boundary);
      if (parts.length === 0) {
        return next(new ValidationError('请选择要上传的图片'));
      }
      const part = parts[0];
      if (part.field !== 'image') {
        return next(new ValidationError('上传字段名应为 image，且一次只能上传一张'));
      }
      if (parts.length > 1) {
        return next(new ValidationError('上传字段名应为 image，且一次只能上传一张'));
      }
      if (!MIME_EXT_MAP[part.mimetype]) {
        return next(new ValidationError('只支持 PNG / JPG / WEBP / GIF 格式的图片'));
      }
      if (part.data.length === 0) {
        return next(new ValidationError('请选择要上传的图片'));
      }
      if (part.data.length > limit) {
        return next(new ValidationError(`图片大小不能超过 ${Math.round(limit / 1024 / 1024)}MB`));
      }

      req.file = {
        buffer: part.data,
        mimetype: part.mimetype,
        size: part.data.length,
        originalname: part.filename,
      };
      return next();
    } catch (error) {
      return next(new ValidationError('上传内容解析失败，请重试'));
    }
  });
}

/**
 * 本地磁盘模式保存文件（仅开发环境；线上走 Supabase Storage）
 * @param {{buffer: Buffer, mimetype: string}} file
 * @returns {{filename: string, relativePath: string}}
 */
function saveToLocalDisk(file) {
  if (!fs.existsSync(config.upload.dir)) {
    fs.mkdirSync(config.upload.dir, { recursive: true });
  }
  const ext = MIME_EXT_MAP[file.mimetype] || '.png';
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(config.upload.dir, filename), file.buffer);
  return { filename, relativePath: `/uploads/${filename}` };
}

module.exports = { singleImage, saveToLocalDisk, MIME_EXT_MAP };
