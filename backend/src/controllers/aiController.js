/**
 * AI 优化控制器（src/controllers/aiController.js）
 */

const aiService = require('../services/aiService');
const { ok } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * POST /api/ai/optimize  用大模型优化提示词正文（需登录）
 * body: { title?, category?, platform?, content }
 */
const optimize = asyncHandler(async (req, res) => {
  const result = await aiService.optimizePrompt(req.body || {});
  return ok(res, result, '优化完成');
});

module.exports = { optimize };
