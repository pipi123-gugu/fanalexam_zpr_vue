/**
 * 用户数据访问层（src/repositories/userRepo.js）
 * ------------------------------------------------------------
 * 仓储层职责：只和数据库打交道，写 SQL、返回原始数据行。
 * 不处理业务规则（比如“用户名不能重复”的提示文案），也不接触 req/res。
 * 这样服务层可以脱离 HTTP 单独测试，SQL 也集中在一处便于优化。
 */

const { query, queryOne, execute } = require('../config/db');

/**
 * 按用户名查询（登录 / 注册查重使用）
 * @param {string} username
 * @returns {Promise<object|null>} 含 password 哈希，调用方注意不要返回给前端
 */
async function findByUsername(username) {
  return queryOne(
    'SELECT id, username, nickname, avatar_url, password, create_time FROM `user` WHERE username = ?',
    [username]
  );
}

/**
 * 按主键查询（返回给前端的字段里不含密码）
 * @param {number} id
 */
async function findById(id) {
  return queryOne(
    'SELECT id, username, nickname, avatar_url, create_time FROM `user` WHERE id = ?',
    [id]
  );
}

/**
 * 新增用户
 * @param {{username:string, password:string}} data password 必须是已加密的哈希
 * @returns {Promise<number>} 新用户 id
 */
async function create({ username, password }) {
  const result = await execute('INSERT INTO `user` (username, password) VALUES (?, ?)', [
    username,
    password,
  ]);
  return result.insertId;
}

/**
 * 搜索用户（发起私信时选人用）
 * ------------------------------------------------------------
 * 排除自己；keyword 为空时返回粉丝最多的若干人，方便「想找人聊天」的场景。
 * 只返回公开字段（id / username），绝不带 password。
 *
 * @param {string} keyword 关键词（已转义 LIKE 通配符）
 * @param {number} excludeId 需要排除的用户（通常是当前登录用户）
 * @param {number} limit 最多返回条数（服务层已限制上限）
 */
async function search(keyword, excludeId, limit = 20) {
  const like = keyword ? `%${keyword.replace(/[\\%_]/g, (char) => `\\${char}`)}%` : '%';

  return query(
      `SELECT
       u.id,
       u.username,
       u.nickname,
       u.avatar_url,
       u.create_time,
       (SELECT COUNT(*) FROM \`prompt\` p
         WHERE p.user_id = u.id AND p.is_public = 1) AS prompt_count,
       (SELECT COUNT(*) FROM \`follow\` f WHERE f.following_id = u.id) AS follower_count
     FROM \`user\` u
     WHERE u.id <> ? AND (u.username LIKE ? OR u.nickname LIKE ?)
     ORDER BY follower_count DESC, u.id ASC
     LIMIT ${Number(limit)}`,
    [excludeId, like, like]
  );
}

/**
 * 更新当前用户资料（仅 nickname / avatar_url）
 * @param {number} id
 * @param {string[]} updates 形如 ['nickname = ?']
 * @param {Array} params 与 updates 顺序一致
 */
async function updateProfile(id, updates, params) {
  const sql = `UPDATE \`user\` SET ${updates.join(', ')} WHERE id = ?`;
  await execute(sql, [...params, id]);
}

module.exports = { findByUsername, findById, create, search, updateProfile };
