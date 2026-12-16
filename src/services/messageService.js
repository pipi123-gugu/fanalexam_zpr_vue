/**
 * 私信服务（src/services/messageService.js）
 * ------------------------------------------------------------
 * 业务规则集中在这里：
 *   · 不能给自己发私信
 *   · 收件人必须存在（否则返回 404，而不是静默写入一条孤儿消息）
 *   · 内容 1~1000 字，去首尾空格后不能为空
 *   · 打开会话即把对方发来的消息标记为已读（未读红点才会消失）
 */

const messageRepo = require('../repositories/messageRepo');
const userRepo = require('../repositories/userRepo');
const { ValidationError, NotFoundError } = require('../utils/errors');
const { requirePositiveInt, requireString } = require('../utils/validators');

/**
 * 数据库行 → 前端气泡数据
 * mine 字段由后端算好，前端不用再比对用户 id
 */
function toMessageItem(row, viewerId) {
  return {
    id: row.id,
    sender_id: row.sender_id,
    receiver_id: row.receiver_id,
    content: row.content,
    is_read: row.is_read === 1,
    create_time: row.create_time,
    mine: row.sender_id === viewerId,
  };
}

/**
 * 会话列表
 * @param {number} viewerId 当前登录用户
 */
async function listConversations(viewerId) {
  const rows = await messageRepo.listConversations(viewerId);
  return rows.map((row) => ({
    peer_id: row.peer_id,
    peer_name: row.peer_name,
    peer_avatar_url: row.peer_avatar_url || null,
    last_content: row.last_content,
    last_time: row.last_time,
    // 最后一条是不是我发的，列表里显示「我：xxx」用
    last_from_me: row.last_sender_id === viewerId,
    unread: Number(row.unread || 0),
  }));
}

/**
 * 拉取与某人的聊天记录
 * 注意：这个接口有「副作用」——会把对方发来的未读消息标记为已读。
 * 语义上等价于「我打开了这个会话」，和微信一致。
 *
 * @param {number} viewerId
 * @param {string|number} peerIdParam 路径参数
 * @param {{before?:string, limit?:string}} query
 */
async function getHistory(viewerId, peerIdParam, query = {}) {
  const peerId = requirePositiveInt(peerIdParam, '对话用户 ID');

  if (peerId === viewerId) {
    throw new ValidationError('不能和自己私信');
  }

  const peer = await userRepo.findById(peerId);
  if (!peer) {
    throw new NotFoundError('该用户不存在');
  }

  // before：往上翻历史时传当前最早一条的 id；limit 限制 10~100，防止一次拉爆
  const beforeId = Number.parseInt(query.before, 10) || 0;
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 40, 10), 100);

  const rows = await messageRepo.listBetween(viewerId, peerId, { beforeId, limit });

  // 打开会话 → 已读
  await messageRepo.markRead(viewerId, peerId);

  return {
    peer: {
      id: peer.id,
      username: peer.username,
      nickname: peer.nickname || null,
      avatar_url: peer.avatar_url || null,
    },
    messages: rows.map((row) => toMessageItem(row, viewerId)),
    // 取满一页说明可能还有更早的记录，前端据此显示「加载更早」
    has_more: rows.length === limit,
  };
}

/**
 * 发送私信
 * @param {number} senderId
 * @param {{receiver_id:*, content:*}} payload
 */
async function send(senderId, payload = {}) {
  const receiverId = requirePositiveInt(payload.receiver_id, '收件人');
  if (receiverId === senderId) {
    throw new ValidationError('不能给自己发私信');
  }

  const receiver = await userRepo.findById(receiverId);
  if (!receiver) {
    throw new NotFoundError('收件人不存在');
  }

  const content = requireString(payload.content, '私信内容', { min: 1, max: 1000 });

  const id = await messageRepo.create(senderId, receiverId, content);
  const row = await messageRepo.findById(id);

  return {
    message: toMessageItem(row, senderId),
    receiver: {
      id: receiver.id,
      username: receiver.username,
      nickname: receiver.nickname || null,
      avatar_url: receiver.avatar_url || null,
    },
  };
}

/**
 * 未读总数（顶栏红点）
 */
async function getUnreadCount(viewerId) {
  const unread = await messageRepo.countUnread(viewerId);
  return { unread };
}

module.exports = {
  listConversations,
  getHistory,
  send,
  getUnreadCount,
};
