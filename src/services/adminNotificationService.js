/**
 * 管理员全员通知服务（src/services/adminNotificationService.js）
 * ------------------------------------------------------------
 * 规则：
 *   · 只有管理员 demo 能发布（与话题置顶、分区解散同一套管理员约定）
 *   · 标题 1~100 字，正文 1~1000 字
 *   · 任何登录用户都能查看自己的通知列表；打开即标记已读
 */

const adminNotificationRepo = require('../repositories/adminNotificationRepo');
const { ForbiddenError, NotFoundError } = require('../utils/errors');
const { requireString } = require('../utils/validators');

const ADMIN_USERNAME = 'demo';

/** 发布一条全员通知（仅管理员） */
async function publish(user, payload) {
  if (user?.username !== ADMIN_USERNAME) {
    throw new ForbiddenError('只有管理员可以发布全员通知');
  }
  const title = requireString(payload?.title, '通知标题', { min: 1, max: 100 });
  const content = requireString(payload?.content, '通知内容', { min: 1, max: 1000 });
  const id = await adminNotificationRepo.create(user.id, title, content);
  return adminNotificationRepo.findById(id);
}

/**
 * 编辑一条全员通知（仅管理员）
 * @param {number|string} idParam 通知 id
 */
async function updateNotice(user, idParam, payload) {
  if (user?.username !== ADMIN_USERNAME) {
    throw new ForbiddenError('只有管理员可以编辑全员通知');
  }
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) {
    throw new NotFoundError('通知不存在');
  }
  const title = requireString(payload?.title, '通知标题', { min: 1, max: 100 });
  const content = requireString(payload?.content, '通知内容', { min: 1, max: 1000 });
  const updated = await adminNotificationRepo.update(id, title, content);
  if (!updated) {
    throw new NotFoundError('通知不存在或已被删除');
  }
  return adminNotificationRepo.findById(id);
}

/** 删除一条全员通知（仅管理员） */
async function removeNotice(user, idParam) {
  if (user?.username !== ADMIN_USERNAME) {
    throw new ForbiddenError('只有管理员可以删除全员通知');
  }
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) {
    throw new NotFoundError('通知不存在');
  }
  const removed = await adminNotificationRepo.remove(id);
  if (!removed) {
    throw new NotFoundError('通知不存在或已被删除');
  }
  return { id };
}

/** 我的通知列表（打开即标记已读） */
async function listMine(userId) {
  const rows = await adminNotificationRepo.listForUser(userId, 50);
  await adminNotificationRepo.markAllRead(userId);
  return { list: rows, total: rows.length };
}

/** 未读条数（顶栏红点轮询，不标记已读） */
async function getUnreadCount(userId) {
  return { unread: await adminNotificationRepo.countUnread(userId) };
}

module.exports = { publish, updateNotice, removeNotice, listMine, getUnreadCount };
