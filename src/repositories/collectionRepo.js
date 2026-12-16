/**
 * 收藏数据访问层（src/repositories/collectionRepo.js）
 * ------------------------------------------------------------
 * 依赖数据库上的联合唯一约束 uk_user_prompt(user_id, prompt_id)，
 * 保证「同一个人对同一条提示词」最多一条记录。
 */

const { queryOne, execute } = require('../config/db');

/**
 * 查询某用户是否已收藏某提示词
 * @returns {Promise<object|null>}
 */
async function findOne(userId, promptId) {
  return queryOne(
    'SELECT id, create_time FROM `collection` WHERE user_id = ? AND prompt_id = ? LIMIT 1',
    [userId, promptId]
  );
}

/**
 * 新增收藏
 * @returns {Promise<number>} 收藏记录 id
 */
async function create(userId, promptId) {
  const result = await execute(
    'INSERT INTO `collection` (user_id, prompt_id) VALUES (?, ?)',
    [userId, promptId]
  );
  return result.insertId;
}

/**
 * 取消收藏
 * @returns {Promise<number>} 受影响行数
 */
async function remove(userId, promptId) {
  const result = await execute(
    'DELETE FROM `collection` WHERE user_id = ? AND prompt_id = ?',
    [userId, promptId]
  );
  return result.affectedRows;
}

/**
 * 统计某提示词被收藏的次数
 */
async function countByPrompt(promptId) {
  const row = await queryOne(
    'SELECT COUNT(*) AS total FROM `collection` WHERE prompt_id = ?',
    [promptId]
  );
  return row ? Number(row.total) : 0;
}

module.exports = { findOne, create, remove, countByPrompt };
