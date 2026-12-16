/**
 * 评论控制器（src/controllers/commentController.js）
 */

const commentService = require('../services/commentService');
const { ok, created, paginated } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * POST /api/prompts/:id/comments  发表评论 / 回复（需登录）
 * body: { content, parent_id? }
 *   parent_id 不传 = 直接评论；传某条评论 id = 回复那条评论
 */
const createComment = asyncHandler(async (req, res) => {
  const comment = await commentService.addComment(
    req.user.id,
    req.params.id,
    req.body?.content,
    req.body?.parent_id
  );
  return created(res, { comment }, comment.parent_id ? '回复成功' : '评论成功');
});

/**
 * GET /api/prompts/:id/comments  评论列表（公开内容游客也能看）
 * 返回两层结构：顶层评论带 replies 数组
 */
const listComments = asyncHandler(async (req, res) => {
  const viewerId = req.user ? req.user.id : null;
  const data = await commentService.listComments(req.params.id, viewerId);
  return ok(res, data);
});

/**
 * GET /api/me/comments?page&pageSize
 * 「我的留言」：我提示词下的留言 + 我发出的评论 + 收到的回复（需登录）
 */
const listReceived = asyncHandler(async (req, res) => {
  const { list, total, page, pageSize } = await commentService.listMyMessages(
    req.user.id,
    req.query
  );
  return paginated(res, list, total, page, pageSize);
});

/**
 * GET /api/me/comments/unread
 * 未读留言总数（顶栏「我的留言」红点，需登录）
 */
const getUnread = asyncHandler(async (req, res) => {
  const data = await commentService.getUnreadCommentCount(req.user.id);
  return ok(res, data);
});

module.exports = { createComment, listComments, listReceived, getUnread };
