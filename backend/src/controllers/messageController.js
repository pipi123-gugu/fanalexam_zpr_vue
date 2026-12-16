/**
 * 私信控制器（src/controllers/messageController.js）
 * ------------------------------------------------------------
 * 控制器只做三件事：取参数 → 调服务 → 返回统一响应。
 * 所有接口都挂在 requireAuth 后面（routes/index.js），所以这里可以放心用 req.user.id。
 */

const messageService = require('../services/messageService');
const { ok, created } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * GET /api/messages/conversations
 * 会话列表：每个聊过的人一条，含最后一条消息与未读数
 */
const listConversations = asyncHandler(async (req, res) => {
  const list = await messageService.listConversations(req.user.id);
  return ok(res, { list });
});

/**
 * GET /api/messages/unread
 * 未读总数（顶栏红点）
 */
const getUnread = asyncHandler(async (req, res) => {
  const data = await messageService.getUnreadCount(req.user.id);
  return ok(res, data);
});

/**
 * GET /api/messages/:peerId?before=&limit=
 * 与某人的聊天记录（打开即标记已读）
 */
const getHistory = asyncHandler(async (req, res) => {
  const data = await messageService.getHistory(req.user.id, req.params.peerId, req.query);
  return ok(res, data);
});

/**
 * POST /api/messages
 * body: { receiver_id, content }
 */
const send = asyncHandler(async (req, res) => {
  const data = await messageService.send(req.user.id, req.body || {});
  return created(res, data, '发送成功');
});

module.exports = {
  listConversations,
  getUnread,
  getHistory,
  send,
};
