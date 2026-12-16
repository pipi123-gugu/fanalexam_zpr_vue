/**
 * 收藏控制器（src/controllers/collectionController.js）
 */

const collectionService = require('../services/collectionService');
const { ok } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * POST /api/prompts/:id/collect  切换收藏状态（需登录）
 * 返回 { collected, collectionCount }，前端据此更新按钮与数字
 */
const toggle = asyncHandler(async (req, res) => {
  const result = await collectionService.toggleCollection(req.user.id, req.params.id);
  return ok(res, result, result.message);
});

module.exports = { toggle };
