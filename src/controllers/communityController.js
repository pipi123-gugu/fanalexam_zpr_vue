/**
 * 社区讨论控制器（src/controllers/communityController.js）
 */

const communityService = require('../services/communityService');
const { ok, created, paginated } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * GET /api/community/topics?keyword&page&pageSize  话题列表（游客可看）
 */
const listTopics = asyncHandler(async (req, res) => {
  const viewerId = req.user ? req.user.id : null;
  const data = await communityService.listTopics(req.query, viewerId);
  return paginated(res, data.list, data.total, data.page, data.pageSize);
});

/**
 * POST /api/community/topics  发布话题（需登录）
 * body: { title, content }
 */
const createTopic = asyncHandler(async (req, res) => {
  const topic = await communityService.addTopic(req.user.id, req.body);
  return created(res, { topic }, '话题发布成功');
});

/**
 * GET /api/community/topics/:id  话题详情 + 回复列表（游客可看）
 */
const getTopicDetail = asyncHandler(async (req, res) => {
  const viewerId = req.user ? req.user.id : null;
  const data = await communityService.getTopicDetail(req.params.id, viewerId);
  return ok(res, data);
});

/**
 * DELETE /api/community/topics/:id  删除话题（仅作者）
 */
const deleteTopic = asyncHandler(async (req, res) => {
  const data = await communityService.removeTopic(req.params.id, req.user.id);
  return ok(res, data, '话题已删除');
});

/**
 * POST /api/community/topics/:id/replies  发表回复（需登录）
 * body: { content, parent_id?, image_urls? }
 */
const createReply = asyncHandler(async (req, res) => {
  const reply = await communityService.addReply(
    req.user.id,
    req.params.id,
    req.body?.content,
    req.body?.parent_id,
    req.body?.image_urls ?? req.body?.image_url
  );
  return created(res, { reply }, reply.parent_id ? '回复成功' : '回复成功');
});

/**
 * DELETE /api/community/replies/:id  删除回复（仅作者）
 */
const deleteReply = asyncHandler(async (req, res) => {
  const data = await communityService.removeReply(req.params.id, req.user.id);
  return ok(res, data, '回复已删除');
});

/**
 * POST /api/community/topics/:id/pin  置顶 / 取消置顶（仅管理员 demo）
 * body: { pinned: true|false }
 */
const pinTopic = asyncHandler(async (req, res) => {
  const pinned = Boolean(req.body?.pinned);
  const data = await communityService.setTopicPinned(req.params.id, req.user, pinned);
  return ok(res, data, pinned ? '话题已置顶' : '已取消置顶');
});

// ---------------- 社区分区（吧） ----------------

/**
 * GET /api/community/sections  全部分区列表（游客可看）
 */
const listSections = asyncHandler(async (req, res) => {
  const viewerId = req.user ? req.user.id : null;
  const sections = await communityService.listSections(viewerId);
  return ok(res, { sections });
});

/**
 * POST /api/community/sections  创建分区（需登录）
 * body: { name, description? }
 */
const createSection = asyncHandler(async (req, res) => {
  const section = await communityService.addSection(req.user.id, req.body);
  return created(res, { section }, '分区创建成功');
});

/**
 * POST /api/community/sections/:id/join  加入 / 退出分区（需登录，切换式）
 */
const toggleSectionJoin = asyncHandler(async (req, res) => {
  const data = await communityService.toggleSectionJoin(req.params.id, req.user.id);
  return ok(res, data, data.joined ? '已加入分区' : '已退出分区');
});

/**
 * DELETE /api/community/sections/:id  解散分区（仅吧主或管理员 demo）
 */
const removeSection = asyncHandler(async (req, res) => {
  const data = await communityService.removeSection(req.params.id, req.user);
  return ok(res, data, '分区已解散，已通知全体成员');
});

// ---------------- 社区消息提醒 ----------------

/**
 * GET /api/community/notifications/unread  未读提醒数（顶栏红点轮询，不标记已读）
 */
const getUnreadNotifications = asyncHandler(async (req, res) => {
  const data = await communityService.getUnreadNotificationCount(req.user.id);
  return ok(res, data);
});

/**
 * GET /api/community/notifications  我的提醒列表（打开即全部标记已读）
 */
const listNotifications = asyncHandler(async (req, res) => {
  const data = await communityService.listNotifications(req.user.id);
  return ok(res, data);
});

module.exports = {
  listTopics,
  createTopic,
  getTopicDetail,
  deleteTopic,
  createReply,
  deleteReply,
  pinTopic,
  listSections,
  createSection,
  toggleSectionJoin,
  removeSection,
  getUnreadNotifications,
  listNotifications,
};
