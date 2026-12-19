/**
 * 管理员全员通知控制器（src/controllers/adminNotificationController.js）
 * 所有接口都挂在 requireAuth 后面（见 routes/index.js）。
 */

const adminNotificationService = require('../services/adminNotificationService');
const { ok, created } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * POST /api/admin/notifications  发布全员通知（仅管理员 demo）
 * body: { title, content }
 */
const publish = asyncHandler(async (req, res) => {
  const notice = await adminNotificationService.publish(req.user, req.body || {});
  return created(res, { notice }, '通知已发布');
});

/**
 * PUT /api/admin/notifications/:id  编辑全员通知（仅管理员 demo）
 * body: { title, content }
 */
const update = asyncHandler(async (req, res) => {
  const notice = await adminNotificationService.updateNotice(
    req.user,
    req.params.id,
    req.body || {}
  );
  return ok(res, { notice }, '通知已更新');
});

/**
 * DELETE /api/admin/notifications/:id  删除全员通知（仅管理员 demo）
 */
const remove = asyncHandler(async (req, res) => {
  const data = await adminNotificationService.removeNotice(req.user, req.params.id);
  return ok(res, data, '通知已删除');
});

/**
 * GET /api/admin/notifications  我的通知列表（打开即标记已读）
 */
const listMine = asyncHandler(async (req, res) => {
  const data = await adminNotificationService.listMine(req.user.id);
  return ok(res, data);
});

/**
 * GET /api/admin/notifications/unread  未读条数（顶栏红点用）
 */
const getUnread = asyncHandler(async (req, res) => {
  const data = await adminNotificationService.getUnreadCount(req.user.id);
  return ok(res, data);
});

module.exports = { publish, update, remove, listMine, getUnread };
