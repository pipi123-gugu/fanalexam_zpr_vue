/**
 * 评论数据访问层（src/repositories/commentRepo.js）
 * ------------------------------------------------------------
 * 评论支持一层「回复」：
 *   parent_id = NULL   直接评论提示词
 *   parent_id = 某条评论 id  回复那条评论（可以继续被回复，展示时统一归到顶层评论下）
 */

const { query, queryOne, execute } = require('../config/db');

/**
 * 新增评论 / 回复
 * @param {number} userId   评论人
 * @param {number} promptId 所属提示词
 * @param {string} content  内容
 * @param {number|null} parentId 回复的评论 id，顶层评论传 null
 * @returns {Promise<number>} 评论 id
 */
async function create(userId, promptId, content, parentId = null) {
  const result = await execute(
    'INSERT INTO `comment` (user_id, prompt_id, parent_id, content) VALUES (?, ?, ?, ?)',
    [userId, promptId, parentId, content]
  );
  return result.insertId;
}

/**
 * 查询某条提示词下的全部评论（含回复），按时间正序
 * 关联 user 取用户名，省去前端二次请求
 */
async function listByPrompt(promptId) {
  return query(
    `SELECT
       c.id,
       c.user_id,
       c.prompt_id,
       c.parent_id,
       c.content,
       c.create_time,
       COALESCE(NULLIF(u.nickname, ''), u.username) AS author_name,
       u.avatar_url AS author_avatar_url
     FROM \`comment\` c
     INNER JOIN \`user\` u ON u.id = c.user_id
     WHERE c.prompt_id = ?
     ORDER BY c.create_time ASC, c.id ASC`,
    [promptId]
  );
}

/**
 * 按 id 查询单条评论（新增后回传，也用于校验「回复的评论是否存在」）
 */
async function findById(id) {
  return queryOne(
    `SELECT
       c.id, c.user_id, c.prompt_id, c.parent_id, c.content, c.create_time,
       COALESCE(NULLIF(u.nickname, ''), u.username) AS author_name,
       u.avatar_url AS author_avatar_url
     FROM \`comment\` c
     INNER JOIN \`user\` u ON u.id = c.user_id
     WHERE c.id = ?`,
    [id]
  );
}

/**
 * 统计评论条数（详情页展示用，回复也算一条）
 */
async function countByPrompt(promptId) {
  const row = await queryOne(
    'SELECT COUNT(*) AS total FROM `comment` WHERE prompt_id = ?',
    [promptId]
  );
  return row ? Number(row.total) : 0;
}

/**
 * 「我的留言」信息流（三段 UNION，互不重复）：
 *   A. 我发布的提示词下的所有评论与回复（收到的留言 + 我自己在下面的回复）
 *   B. 我发给别人提示词的评论（发出的留言）
 *   C. 别人对我评论的回复（在别人的提示词下，收到的回复）
 * is_from_other = 1 表示该评论发生在别人的提示词下（前端区分「发出」标签）。
 * 通过 LEFT JOIN 自身取出「被回复人」，前端显示「回复 @某人」。
 *
 * @param {number} userId 当前登录用户
 */
function myMessagesSubquery(userId) {
  const base = `
       c.id,
       c.user_id,
       c.prompt_id,
       c.parent_id,
       c.content,
       c.create_time,
       COALESCE(NULLIF(u.nickname, ''), u.username) AS author_name,
       u.avatar_url AS author_avatar_url,
       COALESCE(NULLIF(pu.nickname, ''), pu.username) AS parent_author_name,
       p.title     AS prompt_title,
       p.category  AS prompt_category,
       p.is_public,
       (c.user_id <> p.user_id) AS is_from_other
     FROM \`comment\` c
     INNER JOIN \`prompt\` p  ON p.id = c.prompt_id
     INNER JOIN \`user\`   u  ON u.id = c.user_id
     LEFT  JOIN \`comment\` pc ON pc.id = c.parent_id
     LEFT  JOIN \`user\`   pu ON pu.id = pc.user_id`;

  const segA = `SELECT${base} WHERE p.user_id = ?`;
  const segB = `SELECT${base} WHERE c.user_id = ? AND p.user_id <> ?`;
  const segC = `SELECT${base} WHERE p.user_id <> ? AND c.user_id <> ?
                AND c.parent_id IN (SELECT id FROM (SELECT id FROM \`comment\` WHERE user_id = ?) mine)`;

  return `
     ${segA}
     UNION ALL
     ${segB}
     UNION ALL
     ${segC}`;
}

/**
 * 「我的留言」列表（A/B/C 三段合并，按时间倒序分页）
 * @param {number} userId
 * @param {{pageSize:number, offset:number}} options 已归一化的分页参数
 */
async function listMyMessages(userId, { pageSize, offset }) {
  return query(
    `SELECT * FROM (${myMessagesSubquery(userId)}) AS feed
     ORDER BY feed.create_time DESC, feed.id DESC
     LIMIT ${pageSize} OFFSET ${offset}`,
    [userId, userId, userId, userId, userId, userId]
  );
}

/**
 * 「我的留言」总数（与列表同条件，保证分页总数和列表对得上）
 */
async function countMyMessages(userId) {
  const row = await queryOne(
    `SELECT COUNT(*) AS total FROM (${myMessagesSubquery(userId)}) AS feed`,
    [userId, userId, userId, userId, userId, userId]
  );
  return row ? Number(row.total) : 0;
}

/**
 * 未读留言数（顶栏「我的留言」红点）
 * 只算「收到的」：别人在我提示词下留的评论/回复 + 别人对我评论的回复；
 * 自己发的评论不算未读。
 */
async function countUnreadReceivedByUser(userId) {
  const row = await queryOne(
    `SELECT COUNT(*) AS total
     FROM \`comment\` c
     INNER JOIN \`prompt\` p ON p.id = c.prompt_id
     WHERE c.user_id <> ? AND c.is_read = 0
       AND (p.user_id = ? OR c.parent_id IN (SELECT id FROM (SELECT id FROM \`comment\` WHERE user_id = ?) mine))`,
    [userId, userId, userId]
  );
  return row ? Number(row.total) : 0;
}

/**
 * 把「收到的未读留言」全部标记为已读
 * 条件同 countUnreadReceivedByUser；用户打开「我的留言」页时调用。
 * @returns {Promise<number>} 更新条数
 */
async function markReceivedRead(userId) {
  // Postgres 写法：UPDATE ... FROM（不支持 MySQL 的 UPDATE ... INNER JOIN）
  const result = await execute(
    `UPDATE \`comment\` c
     SET is_read = 1
     FROM \`prompt\` p
     WHERE p.id = c.prompt_id
       AND c.user_id <> ? AND c.is_read = 0
       AND (p.user_id = ? OR c.parent_id IN (SELECT id FROM (SELECT id FROM \`comment\` WHERE user_id = ?) mine))`,
    [userId, userId, userId]
  );
  return result.affectedRows;
}

/**
 * 把某条提示词下别人留的未读留言标记为已读
 * 作者打开该条提示词详情、看到评论区时调用。
 */
async function markPromptCommentsRead(promptId, ownerId) {
  const result = await execute(
    `UPDATE \`comment\`
     SET is_read = 1
     WHERE prompt_id = ? AND user_id <> ? AND is_read = 0`,
    [promptId, ownerId]
  );
  return result.affectedRows;
}

/**
 * 把某条提示词下「别人回复我的评论」标记为已读
 * 任何人打开该提示词详情看到评论区时调用（收到回复的人正好在看，即视为已读）。
 */
async function markRepliesToUserRead(promptId, userId) {
  const result = await execute(
    `UPDATE \`comment\` c
     SET is_read = 1
     FROM \`comment\` mine
     WHERE mine.id = c.parent_id
       AND c.prompt_id = ? AND mine.user_id = ? AND c.user_id <> ? AND c.is_read = 0`,
    [promptId, userId, userId]
  );
  return result.affectedRows;
}

module.exports = {
  create,
  listByPrompt,
  findById,
  countByPrompt,
  listMyMessages,
  countMyMessages,
  countUnreadReceivedByUser,
  markReceivedRead,
  markPromptCommentsRead,
  markRepliesToUserRead,
};
