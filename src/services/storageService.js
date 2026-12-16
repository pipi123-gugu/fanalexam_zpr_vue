/**
 * 对象存储服务（src/services/storageService.js）—— Supabase Storage
 * ------------------------------------------------------------
 * 用途：当部署在 Supabase Edge Functions 这类「无持久磁盘」的运行环境时，
 *       把用户上传的图片存进 Supabase Storage 的公共桶，返回可直接访问的 https 地址。
 *
 * 本地开发（未配置 STORAGE_BUCKET）不会走这里，仍然落盘到 backend/uploads。
 * 使用 Storage REST API（纯 fetch，不依赖额外 SDK），与后端其他代码保持同一套 fetch 风格。
 */

const crypto = require('crypto');
const config = require('../config');

// MIME → 安全后缀白名单（与 middleware/upload.js 保持一致）
const MIME_EXT_MAP = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

// 对象存储里的目录前缀，方便在 Supabase 控制台区分文件用途
const OBJECT_PREFIX = 'images';

/**
 * 上传图片 Buffer 到 Supabase Storage
 *
 * @param {{ buffer: Buffer, mimetype: string }} file 上传中间件解析得到的文件（内存 Buffer）
 * @returns {Promise<{url: string, filename: string, size: number}>}
 */
async function uploadImage({ buffer, mimetype, size }) {
  const { bucket, supabaseUrl, serviceKey } = config.storage;
  const ext = MIME_EXT_MAP[mimetype] || '.png';
  const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  const objectPath = `${OBJECT_PREFIX}/${filename}`;

  const uploadUrl = `${supabaseUrl}/storage/v1/object/${bucket}/${objectPath}`;
  const response = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      'Content-Type': mimetype,
      'Cache-Control': 'public, max-age=31536000',
      'x-upsert': 'false',
    },
    body: buffer,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`对象存储上传失败（${response.status}）：${detail.slice(0, 200)}`);
  }

  return {
    url: `${supabaseUrl}/storage/v1/object/public/${bucket}/${objectPath}`,
    filename,
    size: size ?? buffer.length,
  };
}

module.exports = {
  uploadImage,
  isEnabled: config.storage.enabled,
};
