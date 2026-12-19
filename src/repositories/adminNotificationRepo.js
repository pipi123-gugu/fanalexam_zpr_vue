/**
 * 管理员全员通知数据访问层（src/repositories/adminNotificationRepo.js）
 * ------------------------------------------------------------
 * 两张表：
 *   admin_notification       通知本体（一条 = 一条广播）
 *   admin_notification_read  每个用户「已看到的时间点」，create_time 晚于它的算未读
 *
 * 不用「给每个用户插一条已读记录」的方案：新用户注册后能直接看到全部历史通知，
 * 发布时也无需给所有账号批量写入，课程作业场景更轻量。
 */

const { query, queryOne, execute } = require('../config/db');

/** 发布一条全员通知，返回新通知 id */
async function create(senderId, title, content) {
  const result = await execute(
    'INSERT INTO `admin_notification` (sender_id, title, content) VALUES (?, ?, ?)',
    [senderId, title, content]
  );
  return result.insertId;
}

/** 按 id 编辑通知标题与正文，返回是否命中 */
async function update(id, title, content) {
  const result = await execute(
    'UPDATE `admin_notification` SET title = ?, content = ? WHERE id = ?',
    [title, content, id]
  );
  return result.affectedRows > 0;
}

/** 按 id 删除通知，返回是否命中 */
async function remove(id) {
  const result = await execute('DELETE FROM `admin_notification` WHERE id = ?', [id]);
  return result.affectedRows > 0;
}

/** 按 id 查通知（发布后回显用） */
async function findById(id) {
  return queryOne(
    `SELECT
       n.id,
       n.title,
       n.content,
       n.create_time,
       COALESCE(NULLIF(u.nickname, ''), u.username) AS sender_name
     FROM \`admin_notification\` n
     INNER JOIN \`user\` u ON u.id = n.sender_id
     WHERE n.id = ?`,
    [id]
  );
}

/**
 * 我的通知列表（最近在前，最多 limit 条）
 * 每条带上 is_read：create_time <= 我上次已看到的时间点 → 已读
 */
async function listForUser(userId, limit = 50) {
  return query(
    `SELECT
       n.id,
       n.title,
       n.content,
       n.create_time,
       COALESCE(NULLIF(u.nickname, ''), u.username) AS sender_name,
       CASE
         WHEN r.last_read_at IS NOT NULL AND n.create_time <= r.last_read_at THEN 1
         ELSE 0
       END AS is_read
     FROM \`admin_notification\` n
     INNER JOIN \`user\` u ON u.id = n.sender_id
     LEFT JOIN \`admin_notification_read\` r ON r.user_id = ?
     ORDER BY n.create_time DESC, n.id DESC
     LIMIT ${Number(limit) || 50}`,
    [userId]
  );
}

/** 未读条数：create_time 晚于我上次已看到的时间点 */
async function countUnread(userId) {
  const row = await queryOne(
    `SELECT COUNT(*) AS total
     FROM \`admin_notification\` n
     LEFT JOIN \`admin_notification_read\` r ON r.user_id = ?
     WHERE r.last_read_at IS NULL OR n.create_time > r.last_read_at`,
    [userId]
  );
  return row ? Number(row.total) : 0;
}

/** 把「已看到的时间点」更新为当前时间（打开通知板块即全部已读） */
async function markAllRead(userId) {
  // 用 query 而非 execute：该表主键是 user_id、没有 id 列，execute 会自动补 RETURNING id 导致报错
  await query(
    `INSERT INTO \`admin_notification_read\` (user_id, last_read_at)
     VALUES (?, (now() AT TIME ZONE 'Asia/Shanghai'))
     ON CONFLICT (user_id) DO UPDATE
       SET last_read_at = (now() AT TIME ZONE 'Asia/Shanghai')`,
    [userId]
  );
}

module.exports = { create, update, remove, findById, listForUser, countUnread, markAllRead };
