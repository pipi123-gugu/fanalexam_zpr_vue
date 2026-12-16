/**
 * 文件上传控制器（src/controllers/uploadController.js）
 * ------------------------------------------------------------
 * 流程：前端选图 → FormData 上传 → 自写 multipart 解析（middleware/upload.js）
 *        → 这里生成可访问的 URL → 返回给前端 → 前端随表单一起提交到发布接口
 *
 * 为什么要先生成 URL 再提交表单？
 *   让用户选完图就能预览，避免“提交失败后图片丢失”；同时图片 URL 与业务数据解耦。
 */

const config = require('../config');
const storageService = require('../services/storageService');
const { saveToLocalDisk } = require('../middleware/upload');
const { ok } = require('../utils/response');
const { ValidationError } = require('../utils/errors');
const asyncHandler = require('../utils/asyncHandler');

/**
 * POST /api/upload/image  （需登录）
 * form-data: image=<文件>
 */
const uploadImage = asyncHandler(async (req, res) => {
  // 中间件没解析到文件时 req.file 为 undefined，说明字段名写错或没选图
  if (!req.file) {
    throw new ValidationError('请选择要上传的图片');
  }

  // 方式一：对象存储（Supabase Storage）—— 部署环境无本地磁盘时使用
  if (config.storage.enabled && req.file.buffer) {
    const { url, filename, size } = await storageService.uploadImage({
      buffer: req.file.buffer,
      mimetype: req.file.mimetype,
      size: req.file.size,
    });
    return ok(res, { url, filename, size }, '图片上传成功');
  }

  // 方式二：本地磁盘（backend/uploads）—— 开发环境使用
  // 对外访问路径由静态目录映射决定（app.js 里 app.use('/uploads', express.static(...))）
  const { filename, relativePath } = saveToLocalDisk(req.file);

  // 本地联调时 PUBLIC_BASE_URL 留空，返回相对路径，前端通过 Vite 代理访问；
  // 部署到服务器后配置成 https://your-domain.com，数据库里存绝对地址，方便直接引用
  const url = config.upload.publicBaseUrl
    ? `${config.upload.publicBaseUrl}${relativePath}`
    : relativePath;

  return ok(
    res,
    {
      url,
      filename,
      size: req.file.size,
    },
    '图片上传成功'
  );
});

module.exports = { uploadImage };
