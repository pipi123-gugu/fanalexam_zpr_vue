/**
 * 提示词数据访问层（src/repositories/promptRepo.js）
 * ------------------------------------------------------------
 * 【本项目权限控制的核心位置】
 *
 * 私有提示词（is_public = 0）绝不能出现在别人的查询结果里。
 * 做法：把权限条件直接写进 SQL 的 WHERE 里，而不是“先查出来再在 JS 里过滤”——
 *      后者一旦某个接口忘了判断就会泄露数据，而且分页总数也会算错。
 *
 * 统一规则（所有查询都必须带上）：
 *     is_public = 1  OR  user_id = 当前登录用户
 * 游客（未登录）只满足前半段，viewerId 传 0（不存在的用户 id）即可自然退化为「只看公开」。
 */

const { query, queryOne, execute } = require('../config/db');

/**
 * 转义 LIKE 的通配符。
 * 用户搜索 "100%_" 这类关键词时，如果不转义，% 和 _ 会被当成通配符导致结果异常。
 */
function escapeLike(value) {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/**
 * 构造列表查询的 WHERE 条件与参数
 * 抽出来是为了让「查列表」和「查总数」用完全相同的过滤条件，
 * 否则会出现「总条数 10 条，翻到第 2 页却是空的」这种经典 bug。
 */
function buildListFilter({ viewerId, keyword, platform, category }) {
  const conditions = [];
  const params = [];

  // ① 权限过滤：公开的，或者自己发的（游客 viewerId=0 只能看公开）
  conditions.push('(p.is_public = 1 OR p.user_id = ?)');
  params.push(viewerId || 0);

  // ② 关键词模糊搜索：标题 或 正文 命中即可
  if (keyword) {
    conditions.push('(p.title LIKE ? OR p.content LIKE ?)');
    const like = `%${escapeLike(keyword)}%`;
    params.push(like, like);
  }

  // ③ 平台筛选（差异化功能 2）：只做标签精确匹配，不调用任何平台接口
  if (platform) {
    conditions.push('p.platform = ?');
    params.push(platform);
  }

  // ④ 分类筛选（可选增强，同样是标签过滤）
  if (category) {
    conditions.push('p.category = ?');
    params.push(category);
  }

  return { whereSql: `WHERE ${conditions.join(' AND ')}`, params };
}

/**
 * 分页查询提示词列表
 * @param {object} options
 * @param {number|null} options.viewerId 当前登录用户 id，游客为 null
 * @param {string} options.keyword  搜索关键词
 * @param {string} options.platform 平台筛选值
 * @param {string} options.category 分类筛选值
 * @param {number} options.page     页码，从 1 开始
 * @param {number} options.pageSize 每页条数
 */
/**
 * 排序白名单映射：
 *   time_desc    最新发布（默认）
 *   time_asc     发布时间从早到晚
 *   collections  收藏最多（收藏数相同时按时间倒序）
 */
const SORT_ORDER_SQL = {
  time_desc: 'ORDER BY p.create_time DESC, p.id DESC',
  time_asc: 'ORDER BY p.create_time ASC, p.id ASC',
  collections: 'ORDER BY collection_count DESC, p.create_time DESC, p.id DESC',
};

async function findList({ viewerId, keyword, platform, category, page, pageSize, sort }) {
  const { whereSql, params } = buildListFilter({ viewerId, keyword, platform, category });

  // LIMIT / OFFSET 在部分 MySQL 版本下用 ? 占位会报错，
  // 因此这里在 service 层已用 Number.parseInt 转成整数后再拼接 —— 数字不存在注入风险。
  const limit = pageSize;
  const offset = (page - 1) * pageSize;

  const sql = `
    SELECT
      p.id,
      p.user_id,
      p.title,
      p.category,
      p.platform,
      p.is_public,
      p.image_url,
      p.create_time,
      -- 列表页只需要摘要，正文截取前 120 个字符减少传输量
      LEFT(p.content, 120) AS summary,
      COALESCE(NULLIF(u.nickname, ''), u.username) AS author_name,
      u.avatar_url AS author_avatar_url,
      -- 收藏数用子查询统计：课程作业量级足够，且能保证每条都准确
      (SELECT COUNT(*) FROM \`collection\` c WHERE c.prompt_id = p.id) AS collection_count
    FROM \`prompt\` p
    INNER JOIN \`user\` u ON u.id = p.user_id
    ${whereSql}
    ${SORT_ORDER_SQL[sort] || SORT_ORDER_SQL.time_desc}
    LIMIT ${limit} OFFSET ${offset}
  `;

  return query(sql, params);
}

/**
 * 统计满足条件的总条数（与列表使用同一套过滤条件）
 */
async function countList({ viewerId, keyword, platform, category }) {
  const { whereSql, params } = buildListFilter({ viewerId, keyword, platform, category });

  const row = await queryOne(
    `SELECT COUNT(*) AS total FROM \`prompt\` p ${whereSql}`,
    params
  );
  return row ? Number(row.total) : 0;
}

/**
 * 查询详情（带权限条件）
 * 若返回 null，可能是「不存在」也可能是「无权查看」，由服务层区分提示。
 */
async function findDetailForViewer(id, viewerId) {
  const sql = `
    SELECT
      p.id,
      p.user_id,
      p.title,
      p.category,
      p.content,
      p.note,
      p.image_url,
      p.platform,
      p.is_public,
      p.create_time,
      COALESCE(NULLIF(u.nickname, ''), u.username) AS author_name,
      u.avatar_url AS author_avatar_url,
      (SELECT COUNT(*) FROM \`collection\` c WHERE c.prompt_id = p.id) AS collection_count
    FROM \`prompt\` p
    INNER JOIN \`user\` u ON u.id = p.user_id
    WHERE p.id = ? AND (p.is_public = 1 OR p.user_id = ?)
    LIMIT 1
  `;
  return queryOne(sql, [id, viewerId || 0]);
}

/**
 * 不带权限的原始查询，仅用于「判断私有提示词是否存在」，
 * 以便给用户返回「无权访问」而不是「不存在」。业务代码不要拿它直接返回数据。
 */
async function findRawById(id) {
  return queryOne('SELECT id, user_id, is_public FROM `prompt` WHERE id = ? LIMIT 1', [id]);
}

/**
 * 新增提示词
 * @returns {Promise<number>} 新记录 id
 */
async function create(data) {
  const sql = `
    INSERT INTO \`prompt\`
      (user_id, title, category, content, note, image_url, platform, is_public)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `;
  const result = await execute(sql, [
    data.userId,
    data.title,
    data.category,
    data.content,
    data.note,
    data.imageUrl,
    data.platform,
    data.isPublic,
  ]);
  return result.insertId;
}

/**
 * 修改提示词（仅作者本人，权限已在 service 层校验）
 * 公开/私有可以互转：草稿调好后可以直接发布为公开
 */
async function update(id, data) {
  const sql = `
    UPDATE \`prompt\`
    SET title = ?, category = ?, content = ?, note = ?, image_url = ?, platform = ?, is_public = ?
    WHERE id = ?
  `;
  await execute(sql, [
    data.title,
    data.category,
    data.content,
    data.note,
    data.imageUrl,
    data.platform,
    data.isPublic,
    id,
  ]);
}

/**
 * 删除提示词（仅作者本人）
 * 关联的收藏、评论由数据库外键 ON DELETE CASCADE 一并清理
 */
async function remove(id) {
  await execute('DELETE FROM `prompt` WHERE id = ?', [id]);
}

// ============================================================
//  个人主页相关查询
//  权限规则同列表：只能看到「公开的」或「自己的」
// ============================================================

/**
 * 某用户发布的提示词（个人主页「TA 发布的」Tab）
 * @param {{userId:number, viewerId:number|null, page:number, pageSize:number}} options
 */
async function findListByUser({ userId, viewerId, page, pageSize }) {
  const offset = (page - 1) * pageSize;
  return query(
    `SELECT
       p.id, p.user_id, p.title, p.category, p.platform, p.is_public,
       p.image_url, p.create_time,
       LEFT(p.content, 120) AS summary,
       COALESCE(NULLIF(u.nickname, ''), u.username) AS author_name,
      u.avatar_url AS author_avatar_url,
       (SELECT COUNT(*) FROM \`collection\` c WHERE c.prompt_id = p.id) AS collection_count
     FROM \`prompt\` p
     INNER JOIN \`user\` u ON u.id = p.user_id
     WHERE p.user_id = ? AND (p.is_public = 1 OR p.user_id = ?)
     ORDER BY p.create_time DESC, p.id DESC
     LIMIT ${pageSize} OFFSET ${offset}`,
    [userId, viewerId || 0]
  );
}

/**
 * 某用户发布的提示词总数（与上面条件一致，保证分页页码正确）
 */
async function countListByUser(userId, viewerId) {
  const row = await queryOne(
    'SELECT COUNT(*) AS total FROM `prompt` p WHERE p.user_id = ? AND (p.is_public = 1 OR p.user_id = ?)',
    [userId, viewerId || 0]
  );
  return row ? Number(row.total) : 0;
}

/**
 * 某用户的收藏列表（个人主页「我的收藏」Tab）
 * 仅本人可查，所以 viewerId 恒等于 userId，私有提示词也能看到
 */
async function findCollectedByUser({ userId, page, pageSize }) {
  const offset = (page - 1) * pageSize;
  return query(
    `SELECT
       p.id, p.user_id, p.title, p.category, p.platform, p.is_public,
       p.image_url, p.create_time,
       LEFT(p.content, 120) AS summary,
       COALESCE(NULLIF(u.nickname, ''), u.username) AS author_name,
      u.avatar_url AS author_avatar_url,
       c.create_time AS collected_at,
       (SELECT COUNT(*) FROM \`collection\` c2 WHERE c2.prompt_id = p.id) AS collection_count
     FROM \`collection\` c
     INNER JOIN \`prompt\` p ON p.id = c.prompt_id
     INNER JOIN \`user\` u ON u.id = p.user_id
     WHERE c.user_id = ?
     ORDER BY c.create_time DESC, c.id DESC
     LIMIT ${pageSize} OFFSET ${offset}`,
    [userId]
  );
}

/** 某用户的收藏总数 */
async function countCollectedByUser(userId) {
  const row = await queryOne('SELECT COUNT(*) AS total FROM `collection` WHERE user_id = ?', [
    userId,
  ]);
  return row ? Number(row.total) : 0;
}

/** 某人发布的全部提示词数（含私有，仅本人主页展示用） */
async function countAllByUser(userId) {
  const row = await queryOne('SELECT COUNT(*) AS total FROM `prompt` WHERE user_id = ?', [userId]);
  return row ? Number(row.total) : 0;
}

/** 某人设为私有的提示词数（本人主页「私有草稿」） */
async function countPrivateByUser(userId) {
  const row = await queryOne(
    'SELECT COUNT(*) AS total FROM `prompt` WHERE user_id = ? AND is_public = 0',
    [userId]
  );
  return row ? Number(row.total) : 0;
}

/** 某人发布的提示词一共被收藏了多少次（主页「获赞」类指标） */
async function countReceivedCollections(userId) {
  const row = await queryOne(
    `SELECT COUNT(*) AS total
     FROM \`collection\` c
     INNER JOIN \`prompt\` p ON p.id = c.prompt_id
     WHERE p.user_id = ?`,
    [userId]
  );
  return row ? Number(row.total) : 0;
}

/**
 * 按分类统计提示词数量（首页分类入口卡片）
 * 权限规则与列表一致：公开的 + 自己的私有（游客只统计公开）
 * @param {number|null} viewerId 当前登录用户 id，游客为 null
 */
async function countGroupByCategory(viewerId) {
  return query(
    `SELECT p.category AS name, COUNT(*) AS total
     FROM \`prompt\` p
     WHERE (p.is_public = 1 OR p.user_id = ?)
     GROUP BY p.category`,
    [viewerId || 0]
  );
}

module.exports = {
  findList,
  countList,
  findDetailForViewer,
  findRawById,
  create,
  update,
  remove,
  findListByUser,
  countListByUser,
  findCollectedByUser,
  countCollectedByUser,
  countAllByUser,
  countPrivateByUser,
  countReceivedCollections,
  countGroupByCategory,
};
