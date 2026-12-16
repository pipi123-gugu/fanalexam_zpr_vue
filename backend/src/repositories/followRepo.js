/**
 * 关注数据访问层（src/repositories/followRepo.js）
 * ------------------------------------------------------------
 * 关注关系是单向的：A 关注 B，不代表 B 关注 A。
 * 依赖数据库联合唯一约束 uk_follow(follower_id, following_id) 防重复。
 */

const { query, queryOne, execute } = require('../config/db');

/**
 * 查询是否已关注
 */
async function findOne(followerId, followingId) {
  return queryOne(
    'SELECT id, create_time FROM `follow` WHERE follower_id = ? AND following_id = ? LIMIT 1',
    [followerId, followingId]
  );
}

/**
 * 新增关注
 */
async function create(followerId, followingId) {
  const result = await execute(
    'INSERT INTO `follow` (follower_id, following_id) VALUES (?, ?)',
    [followerId, followingId]
  );
  return result.insertId;
}

/**
 * 取消关注
 */
async function remove(followerId, followingId) {
  const result = await execute(
    'DELETE FROM `follow` WHERE follower_id = ? AND following_id = ?',
    [followerId, followingId]
  );
  return result.affectedRows;
}

/**
 * 我关注的人（个人主页 Tab 用）
 * 同时统计每个被关注者的公开提示词数，主页卡片能直接展示
 */
async function listFollowing(userId) {
  return query(
      `SELECT
       f.following_id AS id,
       u.username,
       u.nickname,
       u.avatar_url,
       f.create_time AS followed_at,
       (SELECT COUNT(*) FROM \`prompt\` p WHERE p.user_id = u.id AND p.is_public = 1) AS prompt_count,
       (SELECT COUNT(*) FROM \`follow\` f2 WHERE f2.following_id = u.id) AS follower_count
     FROM \`follow\` f
     INNER JOIN \`user\` u ON u.id = f.following_id
     WHERE f.follower_id = ?
     ORDER BY f.create_time DESC`,
    [userId]
  );
}

/**
 * 我的粉丝（个人主页展示粉丝数时可扩展调用）
 */
async function listFollowers(userId) {
  return query(
    `SELECT
       f.follower_id AS id,
       u.username,
       f.create_time AS followed_at
     FROM \`follow\` f
     INNER JOIN \`user\` u ON u.id = f.follower_id
     WHERE f.following_id = ?
     ORDER BY f.create_time DESC`,
    [userId]
  );
}

/** 我关注了多少人 */
async function countFollowing(userId) {
  const row = await queryOne('SELECT COUNT(*) AS total FROM `follow` WHERE follower_id = ?', [
    userId,
  ]);
  return row ? Number(row.total) : 0;
}

/** 多少人关注我 */
async function countFollowers(userId) {
  const row = await queryOne('SELECT COUNT(*) AS total FROM `follow` WHERE following_id = ?', [
    userId,
  ]);
  return row ? Number(row.total) : 0;
}

module.exports = {
  findOne,
  create,
  remove,
  listFollowing,
  listFollowers,
  countFollowing,
  countFollowers,
};
