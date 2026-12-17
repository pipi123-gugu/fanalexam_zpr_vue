/**
 * 社区讨论数据访问层（src/repositories/communityRepo.js）
 * ------------------------------------------------------------
 * 两张表：
 *   community_topic  话题（公共讨论区，所有人可见）
 *   community_reply  话题下的回复（parent_id 支持一层「回复某条回复」）
 *
 * 话题一律公开：浏览不需要登录，发话题 / 回复需要登录（路由层 requireAuth 控制）。
 */

const { query, queryOne, execute } = require('../config/db');

/**
 * 转义 LIKE 通配符（与 promptRepo 同一套逻辑，防 % _ 注入通配）
 */
function escapeLike(value) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * 新增话题
 * @returns {Promise<number>} 话题 id
 */
async function createTopic(userId, title, content, sectionId = null) {
  const result = await execute(
    'INSERT INTO `community_topic` (user_id, title, content, section_id) VALUES (?, ?, ?, ?)',
    [userId, title, content, sectionId]
  );
  return result.insertId;
}

/**
 * 按 id 查话题（含作者信息与回复数）
 */
async function findTopicById(topicId) {
  return queryOne(
    `SELECT
       t.id,
       t.user_id,
       t.title,
       t.content,
       t.is_pinned,
       t.section_id,
       s.name AS section_name,
       t.create_time,
       COALESCE(NULLIF(u.nickname, ''), u.username) AS author_name,
       u.avatar_url AS author_avatar_url,
       (SELECT COUNT(*) FROM \`community_reply\` r WHERE r.topic_id = t.id) AS reply_count
     FROM \`community_topic\` t
     INNER JOIN \`user\` u ON u.id = t.user_id
     LEFT JOIN \`community_section\` s ON s.id = t.section_id
     WHERE t.id = ?`,
    [topicId]
  );
}

/**
 * 分页查询话题列表（支持关键词搜索），附带每条话题的回复数与最后回复时间
 * @param {{keyword:string, pageSize:number, offset:number}} options
 */
async function findTopicList({ keyword, sectionId = null, pageSize, offset }) {
  const conditions = [];
  const params = [];

  // 不传 sectionId = 公共社区（section_id IS NULL）；传了则只查该分区
  if (sectionId) {
    conditions.push('t.section_id = ?');
    params.push(sectionId);
  } else {
    conditions.push('t.section_id IS NULL');
  }

  if (keyword) {
    conditions.push('(t.title LIKE ? OR t.content LIKE ?)');
    const like = `%${escapeLike(keyword)}%`;
    params.push(like, like);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = pageSize;

  return query(
    `SELECT
       t.id,
       t.user_id,
       t.title,
       t.content,
       t.is_pinned,
       t.section_id,
       s.name AS section_name,
       t.create_time,
       COALESCE(NULLIF(u.nickname, ''), u.username) AS author_name,
       u.avatar_url AS author_avatar_url,
       (SELECT COUNT(*) FROM \`community_reply\` r WHERE r.topic_id = t.id) AS reply_count,
       (SELECT MAX(r.create_time) FROM \`community_reply\` r WHERE r.topic_id = t.id) AS last_reply_time
     FROM \`community_topic\` t
     INNER JOIN \`user\` u ON u.id = t.user_id
     LEFT JOIN \`community_section\` s ON s.id = t.section_id
     ${whereSql}
     ORDER BY t.is_pinned DESC, t.create_time DESC, t.id DESC
     LIMIT ${limit} OFFSET ${offset}`,
    params
  );
}

/**
 * 统计话题总数（与列表同条件，保证分页对得上）
 */
async function countTopics(keyword, sectionId = null) {
  const conditions = [];
  const params = [];

  if (sectionId) {
    conditions.push('t.section_id = ?');
    params.push(sectionId);
  } else {
    conditions.push('t.section_id IS NULL');
  }

  if (keyword) {
    conditions.push('(t.title LIKE ? OR t.content LIKE ?)');
    const like = `%${escapeLike(keyword)}%`;
    params.push(like, like);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const row = await queryOne(
    `SELECT COUNT(*) AS total FROM \`community_topic\` t ${whereSql}`,
    params
  );
  return row ? Number(row.total) : 0;
}

/**
 * 新增回复
 * @returns {Promise<number>} 回复 id
 */
async function createReply(topicId, userId, content, parentId = null) {
  const result = await execute(
    'INSERT INTO `community_reply` (topic_id, user_id, parent_id, content) VALUES (?, ?, ?, ?)',
    [topicId, userId, parentId, content]
  );
  return result.insertId;
}

/**
 * 查询单条回复（校验「回复的回复是否存在且属于同一话题」）
 */
async function findReplyById(replyId) {
  return queryOne(
    `SELECT
       r.id,
       r.topic_id,
       r.user_id,
       r.parent_id,
       r.content,
       r.create_time,
       COALESCE(NULLIF(u.nickname, ''), u.username) AS author_name,
       u.avatar_url AS author_avatar_url
     FROM \`community_reply\` r
     INNER JOIN \`user\` u ON u.id = r.user_id
     WHERE r.id = ?`,
    [replyId]
  );
}

/**
 * 查询某话题下全部回复，按时间正序（服务层组装两层结构）
 */
async function listRepliesByTopic(topicId) {
  return query(
    `SELECT
       r.id,
       r.topic_id,
       r.user_id,
       r.parent_id,
       r.content,
       r.create_time,
       COALESCE(NULLIF(u.nickname, ''), u.username) AS author_name,
       u.avatar_url AS author_avatar_url
     FROM \`community_reply\` r
     INNER JOIN \`user\` u ON u.id = r.user_id
     WHERE r.topic_id = ?
     ORDER BY r.create_time ASC, r.id ASC`,
    [topicId]
  );
}

/**
 * 置顶 / 取消置顶话题（仅管理员，服务层校验后调用）
 * @param {number} topicId 话题 id
 * @param {boolean} pinned true=置顶 false=取消
 * @returns {Promise<number>} 更新条数
 */
async function setPinned(topicId, pinned) {
  const result = await execute(
    'UPDATE `community_topic` SET is_pinned = ? WHERE id = ?',
    [pinned ? 1 : 0, topicId]
  );
  return result.affectedRows;
}

/**
 * 删除话题（仅作者，路由层校验后调用）
 * 回复表有 ON DELETE CASCADE，话题删除后楼层自动清掉
 */
async function deleteTopic(topicId) {
  const result = await execute('DELETE FROM `community_topic` WHERE id = ?', [topicId]);
  return result.affectedRows;
}

/**
 * 删除单条回复（仅作者）
 */
async function deleteReply(replyId) {
  const result = await execute('DELETE FROM `community_reply` WHERE id = ?', [replyId]);
  return result.affectedRows;
}

// ==================== 社区分区（吧） ====================

/**
 * 新建分区
 * @returns {Promise<number>} 分区 id
 */
async function createSection(ownerId, name, description) {
  const result = await execute(
    'INSERT INTO `community_section` (owner_id, name, description) VALUES (?, ?, ?)',
    [ownerId, name, description]
  );
  return result.insertId;
}

/** 按名称查分区（创建时重名校验） */
async function findSectionByName(name) {
  return queryOne('SELECT id, name FROM `community_section` WHERE name = ?', [name]);
}

/**
 * 按 id 查分区详情（含吧主名、成员数、话题数）
 */
async function findSectionById(sectionId) {
  return queryOne(
    `SELECT
       s.id,
       s.name,
       s.description,
       s.owner_id,
       s.create_time,
       COALESCE(NULLIF(u.nickname, ''), u.username) AS owner_name,
       (SELECT COUNT(*) FROM \`community_section_member\` m WHERE m.section_id = s.id) AS member_count,
       (SELECT COUNT(*) FROM \`community_topic\` t WHERE t.section_id = s.id) AS topic_count
     FROM \`community_section\` s
     INNER JOIN \`user\` u ON u.id = s.owner_id
     WHERE s.id = ?`,
    [sectionId]
  );
}

/**
 * 全部分区列表（公开，游客可见），按话题活跃度、成员数、创建时间排序
 */
async function listSections() {
  return query(
    `SELECT
       s.id,
       s.name,
       s.description,
       s.owner_id,
       s.create_time,
       COALESCE(NULLIF(u.nickname, ''), u.username) AS owner_name,
       (SELECT COUNT(*) FROM \`community_section_member\` m WHERE m.section_id = s.id) AS member_count,
       (SELECT COUNT(*) FROM \`community_topic\` t WHERE t.section_id = s.id) AS topic_count
     FROM \`community_section\` s
     INNER JOIN \`user\` u ON u.id = s.owner_id
     ORDER BY topic_count DESC, member_count DESC, s.create_time ASC, s.id ASC`
  );
}

/** 查询是否已加入某分区 */
async function findMembership(sectionId, userId) {
  return queryOne(
    'SELECT id FROM `community_section_member` WHERE section_id = ? AND user_id = ?',
    [sectionId, userId]
  );
}

/** 加入分区 */
async function addMember(sectionId, userId) {
  await execute(
    'INSERT INTO `community_section_member` (section_id, user_id) VALUES (?, ?)',
    [sectionId, userId]
  );
}

/** 退出分区 */
async function removeMember(sectionId, userId) {
  await execute(
    'DELETE FROM `community_section_member` WHERE section_id = ? AND user_id = ?',
    [sectionId, userId]
  );
}

/** 某用户加入的全部分区 id（前端胶囊栏高亮/排序用） */
async function listJoinedSectionIds(userId) {
  const rows = await query(
    'SELECT section_id FROM `community_section_member` WHERE user_id = ?',
    [userId]
  );
  return rows.map((row) => Number(row.section_id));
}

// ==================== 社区消息提醒 ====================

/**
 * 写入一条提醒（接收者与触发者相同则跳过，由服务层保证）
 */
async function createNotification({ userId, actorId, type, topicId, replyId = null, content = '' }) {
  const result = await execute(
    'INSERT INTO `community_notification` (user_id, actor_id, type, topic_id, reply_id, content) VALUES (?, ?, ?, ?, ?, ?)',
    [userId, actorId, type, topicId, replyId, content]
  );
  return result.insertId;
}

/** 未读提醒数量（顶栏红点） */
async function countUnreadNotifications(userId) {
  const row = await queryOne(
    'SELECT COUNT(*) AS total FROM `community_notification` WHERE user_id = ? AND is_read = 0',
    [userId]
  );
  return row ? Number(row.total) : 0;
}

/**
 * 我的提醒列表（最近的在前），附带触发者信息与话题标题
 */
async function listNotifications(userId, limit = 50) {
  return query(
    `SELECT
       n.id,
       n.type,
       n.topic_id,
       n.reply_id,
       n.content,
       n.is_read,
       n.create_time,
       n.actor_id,
       COALESCE(NULLIF(a.nickname, ''), a.username) AS actor_name,
       a.avatar_url AS actor_avatar_url,
       t.title AS topic_title,
       t.section_id
     FROM \`community_notification\` n
     INNER JOIN \`user\` a ON a.id = n.actor_id
     LEFT JOIN \`community_topic\` t ON t.id = n.topic_id
     WHERE n.user_id = ?
     ORDER BY n.create_time DESC, n.id DESC
     LIMIT ${Number(limit) || 50}`,
    [userId]
  );
}

/** 把某用户的全部未读提醒标记为已读 */
async function markNotificationsRead(userId) {
  await execute(
    'UPDATE `community_notification` SET is_read = 1 WHERE user_id = ? AND is_read = 0',
    [userId]
  );
}

module.exports = {
  createTopic,
  setPinned,
  findTopicById,
  findTopicList,
  countTopics,
  createReply,
  findReplyById,
  listRepliesByTopic,
  deleteTopic,
  deleteReply,
  createSection,
  findSectionByName,
  findSectionById,
  listSections,
  findMembership,
  addMember,
  removeMember,
  listJoinedSectionIds,
  createNotification,
  countUnreadNotifications,
  listNotifications,
  markNotificationsRead,
};
