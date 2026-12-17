/**
 * 提示词控制器（src/controllers/promptController.js）
 */

const promptService = require('../services/promptService');
const { ok, created, paginated } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * POST /api/prompts  发布提示词（需登录）
 * body: { title, category, content, note, imageUrl, platform, isPublic }
 */
const createPrompt = asyncHandler(async (req, res) => {
  // 注意：发布者 id 一律取令牌里的 req.user.id，
  // 绝不能读 req.body.userId —— 否则别人可以伪造成他人的作品
  const id = await promptService.createPrompt(req.user.id, req.body || {});
  return created(res, { id }, '发布成功');
});

/**
 * PUT /api/prompts/:id  修改提示词（仅作者本人）
 * body 同发布：{ title, category, content, note, imageUrl, platform, isPublic }
 */
const updatePrompt = asyncHandler(async (req, res) => {
  const id = await promptService.updatePrompt(req.user.id, req.params.id, req.body || {});
  return ok(res, { id }, '修改成功');
});

/**
 * DELETE /api/prompts/:id  删除提示词（仅作者本人）
 */
const deletePrompt = asyncHandler(async (req, res) => {
  const id = await promptService.deletePrompt(req.user.id, req.params.id);
  return ok(res, { id }, '提示词已删除');
});

/**
 * GET /api/prompts  列表（公开访问，登录后额外可见自己的私有数据）
 * query: keyword, platform, category, page, pageSize
 */
const listPrompts = asyncHandler(async (req, res) => {
  const viewerId = req.user ? req.user.id : null;
  const { list, total, page, pageSize } = await promptService.listPrompts(req.query, viewerId);
  return paginated(res, list, total, page, pageSize);
});

/**
 * GET /api/prompts/:id  详情（公开访问，私有内容仅作者可见）
 */
const getPromptDetail = asyncHandler(async (req, res) => {
  const viewerId = req.user ? req.user.id : null;
  const detail = await promptService.getPromptDetail(req.params.id, viewerId);
  return ok(res, { prompt: detail });
});

/**
 * GET /api/prompts/options  下拉选项（分类 / 平台）
 * 前端下拉框从后端取，保证和校验白名单永远一致
 */
const getOptions = asyncHandler(async (req, res) => {
  return ok(res, {
    categories: promptService.CATEGORIES,
    platforms: promptService.PLATFORMS,
  });
});

/**
 * GET /api/prompts/categories  分类统计（首页分类入口卡片）
 * 返回每个分类的提示词数量；登录后额外包含自己的私有提示词
 */
const getCategoryStats = asyncHandler(async (req, res) => {
  const viewerId = req.user ? req.user.id : null;
  const data = await promptService.getCategoryStats(viewerId);
  return ok(res, data);
});

module.exports = { createPrompt, updatePrompt, deletePrompt, listPrompts, getPromptDetail, getOptions, getCategoryStats };
