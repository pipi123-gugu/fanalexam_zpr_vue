/**
 * 私信数据访问层（src/repositories/messageRepo.js）
 * ------------------------------------------------------------
 * 只写 SQL，不做业务判断。三个核心查询：
 *   1. listConversations —— 会话列表（每个聊过的人只取最后一条 + 未读数）
 *   2. listBetween      —— 我和某人的聊天记录（倒序取最近 N 条，返回前翻正）
 *   3. markRead         —— 打开会话时把对方发来的未读批量置为已读
 *
 * 会话为什么不用单独的会话表？
 *   一对一聊天里，「会话」就是 (sender_id, receiver_id) 两个方向的合集，
 *   SQL 里用 IF(sender_id = 我, receiver_id, sender_id) 算出「对方」再分组即可。
 *   少一张表、少一次同步维护，符合课程作业的轻量目标。
 */

const { query, queryOne, execute } = require('../config/db');

/**
 * 写入一条私信
 * @param {number} senderId
 * @param {number} receiverId
 * @param {string} content
 * @returns {Promise<number>} 新消息 id
 */
async function create(senderId, receiverId, content) {
  const result = await execute(
    'INSERT INTO `message` (sender_id, receiver_id, content) VALUES (?, ?, ?)',
    [senderId, receiverId, content]
  );
  return result.insertId;
}

/**
 * 按 id 查单条消息（发送成功后回传给前端，直接追加到气泡列表）
 */
async function findById(id) {
  return queryOne(
    `SELECT
       m.id,
       m.sender_id,
       m.receiver_id,
       m.content,
       m.is_read,
       m.create_time,
       s.username AS sender_name,
       r.username AS receiver_name
     FROM \`message\` m
     INNER JOIN \`user\` s ON s.id = m.sender_id
     INNER JOIN \`user\` r ON r.id = m.receiver_id
     WHERE m.id = ?`,
    [id]
  );
}

/**
 * 会话列表
 * ------------------------------------------------------------
 * 子查询 t：把「我发出的」和「我收到的」消息统一成 (对方 id, 最大消息 id) 一组；
 * 再 JOIN 回 message 取最后一条内容，JOIN user 取对方用户名；
 * unread 用相关子查询统计「对方发给我且我没读」的条数。
 *
 * 四个 ? 都是当前登录用户 id（顺序：unread 子查询、IF 判断、WHERE 两个分支）。
 */
async function listConversations(viewerId) {
  return query(
      `SELECT
       t.peer_id,
       m.content     AS last_content,
       m.sender_id   AS last_sender_id,
       m.create_time AS last_time,
       COALESCE(NULLIF(u.nickname, ''), u.username) AS peer_name,
       u.avatar_url  AS peer_avatar_url,
       (SELECT COUNT(*) FROM \`message\` x
         WHERE x.sender_id = t.peer_id AND x.receiver_id = ? AND x.is_read = 0) AS unread
     FROM (
       SELECT
         CASE WHEN sender_id = ? THEN receiver_id ELSE sender_id END AS peer_id,
         MAX(id) AS max_id
       FROM \`message\`
       WHERE sender_id = ? OR receiver_id = ?
       GROUP BY peer_id
     ) t
     INNER JOIN \`message\` m ON m.id = t.max_id
     INNER JOIN \`user\`    u ON u.id = t.peer_id
     ORDER BY t.max_id DESC`,
    [viewerId, viewerId, viewerId, viewerId]
  );
}

/**
 * 我和某个人的聊天记录
 * @param {number} viewerId 我
 * @param {number} peerId   对方
 * @param {{beforeId?:number, limit?:number}} options
 *        beforeId > 0 表示「往前翻历史」，只取 id 小于它的消息（下拉加载更早）
 * @returns {Promise<object[]>} 按时间正序（从早到晚），可直接渲染气泡
 */
async function listBetween(viewerId, peerId, { beforeId = 0, limit = 40 } = {}) {
  // limit / beforeId 在服务层已归一化为整数，这里拼接不存在注入风险
  const size = Number(limit);
  const before = Number(beforeId);
  const beforeSql = before > 0 ? `AND m.id < ${before}` : '';

  const rows = await query(
    `SELECT
       m.id,
       m.sender_id,
       m.receiver_id,
       m.content,
       m.is_read,
       m.create_time,
       s.username AS sender_name
     FROM \`message\` m
     INNER JOIN \`user\` s ON s.id = m.sender_id
     WHERE ((m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?))
       ${beforeSql}
     ORDER BY m.id DESC
     LIMIT ${size}`,
    [viewerId, peerId, peerId, viewerId]
  );

  // 数据库按倒序取最近 N 条（这样 LIMIT 才是「最新的 N 条」），返回前翻正
  return rows.reverse();
}

/**
 * 把「对方发给我的未读消息」标记为已读
 * @returns {Promise<number>} 受影响行数
 */
async function markRead(viewerId, peerId) {
  const result = await execute(
    'UPDATE `message` SET is_read = 1 WHERE sender_id = ? AND receiver_id = ? AND is_read = 0',
    [peerId, viewerId]
  );
  return result.affectedRows;
}

/**
 * 未读消息总数（顶栏红点用）
 */
async function countUnread(viewerId) {
  const row = await queryOne(
    'SELECT COUNT(*) AS total FROM `message` WHERE receiver_id = ? AND is_read = 0',
    [viewerId]
  );
  return row ? Number(row.total) : 0;
}

module.exports = {
  create,
  findById,
  listConversations,
  listBetween,
  markRead,
  countUnread,
};
