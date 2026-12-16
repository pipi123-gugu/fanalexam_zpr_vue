/**
 * 图片上传中间件（src/middleware/upload.js）
 * ------------------------------------------------------------
 * 用 multer 接收 multipart/form-data 中的截图文件，落盘到 backend/uploads，
 * 再把可访问的 URL 存进 prompt.image_url。
 *
 * 安全要点（课程答辩可讲）：
 *   1. 只允许图片 MIME 类型（png/jpg/jpeg/webp/gif），拒绝 .exe/.js 等可执行文件；
 *   2. 限制单文件大小（默认 5MB），防止大文件打满磁盘；
 *   3. 文件名由服务端重新生成（时间戳 + 随机串 + 安全后缀），
 *      不使用用户上传的原始文件名，避免 ../../ 路径穿越与同名覆盖；
 *   4. 后缀从白名单反查，不直接取用户文件名的后缀。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const config = require('../config');
const { ValidationError } = require('../utils/errors');
const logger = require('../utils/logger');

// 启动时确保上传目录存在（pm2 首次部署时目录可能还没有）
if (!fs.existsSync(config.upload.dir)) {
  fs.mkdirSync(config.upload.dir, { recursive: true });
  logger.info('已创建上传目录', { dir: config.upload.dir });
}

// MIME → 安全后缀的白名单映射
const MIME_EXT_MAP = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const storage = multer.diskStorage({
  // 保存目录
  destination(req, file, cb) {
    cb(null, config.upload.dir);
  },
  // 服务端生成文件名：时间戳-随机串.后缀
  filename(req, file, cb) {
    const ext = MIME_EXT_MAP[file.mimetype] || '.png';
    const random = crypto.randomBytes(6).toString('hex');
    cb(null, `${Date.now()}-${random}${ext}`);
  },
});

const uploader = multer({
  storage,
  limits: {
    fileSize: config.upload.maxSizeBytes,
    files: 1, // 一次只收一张截图
  },
  fileFilter(req, file, cb) {
    if (!MIME_EXT_MAP[file.mimetype]) {
      return cb(new ValidationError('只支持 PNG / JPG / WEBP / GIF 格式的图片'));
    }
    return cb(null, true);
  },
});

/**
 * 单图上传，字段名固定为 image（与前端 FormData 保持一致）
 * 这里包一层，把 multer 自己的错误（如文件过大）翻译成统一的 ValidationError
 */
function singleImage(req, res, next) {
  const handler = uploader.single('image');
  handler(req, res, (error) => {
    if (!error) return next();

    if (error.code === 'LIMIT_FILE_SIZE') {
      const mb = Math.round(config.upload.maxSizeBytes / 1024 / 1024);
      return next(new ValidationError(`图片大小不能超过 ${mb}MB`));
    }
    if (error.code === 'LIMIT_UNEXPECTED_FILE') {
      return next(new ValidationError('上传字段名应为 image，且一次只能上传一张'));
    }
    return next(error);
  });
}

module.exports = { singleImage };
