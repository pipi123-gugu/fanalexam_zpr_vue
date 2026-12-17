/**
 * 提示词服务（src/services/promptService.js）
 * ------------------------------------------------------------
 * 业务规则集中在这里：
 *   - 分类 / 平台的合法取值（枚举白名单，防止绕过下拉框传脏值）
 *   - 字段长度校验
 *   - 权限判定（私有提示词只有作者本人能看）
 *   - 收藏状态合并到详情返回值，减少前端请求次数
 */

const promptRepo = require('../repositories/promptRepo');
const collectionRepo = require('../repositories/collectionRepo');
const commentRepo = require('../repositories/commentRepo');
const { NotFoundError, ForbiddenError, ValidationError } = require('../utils/errors');
const {
  requireString,
  optionalString,
  oneOf,
  requirePositiveInt,
  normalizePagination,
} = require('../utils/validators');

// 分类下拉选项（前端也维护一份用于渲染，后端这里是权威白名单）
const CATEGORIES = [
  'RAG 知识库',
  '智能体',
  '代码提示词',
  '数据分析',
  '课程学习',
  '论文科研',
  '文档写作',
  '校园活动',
  '求职升学',
  '生活助手',
];

// 适配平台下拉（差异化功能 2：只做标签，不调用任何平台接口）
const PLATFORMS = ['扣子', '腾讯元器', '通用大模型'];

/**
 * 校验并整理提示词表单字段（发布与修改共用同一套规则）
 * @param {object} payload 表单数据
 * @returns {{title:string, category:string, platform:string, content:string, note:string|null, imageUrl:string|null, isPublic:number}}
 */
function parsePromptPayload(payload) {
  const title = requireString(payload.title, '标题', { min: 2, max: 100 });

  const category = oneOf(payload.category, CATEGORIES, '分类');
  const platform = oneOf(payload.platform, PLATFORMS, '适配平台');

  // 正文允许换行，长度上限 10000 字符，足够放复杂的系统提示词
  const content = requireString(payload.content, '提示词正文', { min: 5, max: 10000 });

  // 备注可选
  const note = optionalString(payload.note, '备注', { max: 500 });

  // 截图地址由上传接口返回，这里只做长度校验，防止超长字符串撑爆字段
  const imageUrl = optionalString(payload.imageUrl, '截图地址', { max: 500 });

  // 公开/私有：前端可能传 true/false、'1'/'0'，统一转成 1 或 0
  let isPublic = 1;
  if (payload.isPublic !== undefined && payload.isPublic !== null) {
    const normalized = String(payload.isPublic);
    if (!['0', '1', 'true', 'false'].includes(normalized)) {
      throw new ValidationError('公开状态取值不正确');
    }
    isPublic = normalized === '1' || normalized === 'true' ? 1 : 0;
  }

  return { title, category, platform, content, note, imageUrl, isPublic };
}

/**
 * 发布提示词
 * @param {number} userId 发布者 id（来自登录令牌，绝不信任前端传的 user_id）
 * @param {object} payload 表单数据
 * @returns {Promise<number>} 新提示词 id
 */
async function createPrompt(userId, payload) {
  const data = parsePromptPayload(payload || {});
  return promptRepo.create({ userId, ...data });
}

/**
 * 修改提示词（仅作者本人；公开/私有可互转，私有草稿可以随时回来改）
 * @param {number} userId 当前登录用户 id
 * @param {string|number} id 提示词 id
 * @param {object} payload 表单数据
 * @returns {Promise<number>} 提示词 id
 */
async function updatePrompt(userId, id, payload) {
  const promptId = requirePositiveInt(id, '提示词 ID');

  const raw = await promptRepo.findRawById(promptId);
  if (!raw) {
    throw new NotFoundError('该提示词不存在或已被删除');
  }
  if (raw.user_id !== userId) {
    throw new ForbiddenError('只能修改自己发布的提示词');
  }

  const data = parsePromptPayload(payload || {});
  await promptRepo.update(promptId, data);
  return promptId;
}

/**
 * 删除提示词（仅作者本人）
 * @param {number} userId 当前登录用户 id
 * @param {string|number} id 提示词 id
 * @returns {Promise<number>} 提示词 id
 */
async function deletePrompt(userId, id) {
  const promptId = requirePositiveInt(id, '提示词 ID');

  const raw = await promptRepo.findRawById(promptId);
  if (!raw) {
    throw new NotFoundError('该提示词不存在或已被删除');
  }
  if (raw.user_id !== userId) {
    throw new ForbiddenError('只能删除自己发布的提示词');
  }

  await promptRepo.remove(promptId);
  return promptId;
}

/**
 * 分页查询列表
 * @param {object} query 原始 query 参数
 * @param {number|null} viewerId 当前登录用户 id，游客为 null
 */
async function listPrompts(query, viewerId) {
  const { page, pageSize } = normalizePagination(query);

  const keyword = query.keyword ? String(query.keyword).trim().slice(0, 50) : '';
  const platform = query.platform ? String(query.platform) : '';
  const category = query.category ? String(query.category) : '';

  // 平台筛选参数也走白名单校验；传“全部”等非法值直接忽略，保证容错
  const safePlatform = PLATFORMS.includes(platform) ? platform : '';
  const safeCategory = CATEGORIES.includes(category) ? category : '';

  // 排序白名单：time_desc 最新（默认）/ time_asc 从早到晚 / collections 收藏最多
  const SORT_OPTIONS = ['time_desc', 'time_asc', 'collections'];
  const sort = SORT_OPTIONS.includes(query.sort) ? query.sort : 'time_desc';

  const [list, total] = await Promise.all([
    promptRepo.findList({
      viewerId,
      keyword,
      platform: safePlatform,
      category: safeCategory,
      page,
      pageSize,
      sort,
    }),
    promptRepo.countList({
      viewerId,
      keyword,
      platform: safePlatform,
      category: safeCategory,
    }),
  ]);

  // 统一把 TINYINT 转成前端好用的布尔值
  return {
    list: list.map((item) => ({
      ...item,
      is_public: item.is_public === 1,
      collection_count: Number(item.collection_count || 0),
    })),
    total,
    page,
    pageSize,
  };
}

/**
 * 查询详情（带权限）
 * @param {string|number} id
 * @param {number|null} viewerId
 */
async function getPromptDetail(id, viewerId) {
  const promptId = requirePositiveInt(id, '提示词 ID');

  const detail = await promptRepo.findDetailForViewer(promptId, viewerId);

  if (!detail) {
    // 区分“不存在”和“无权查看”：先不带权限查一次原始记录
    const raw = await promptRepo.findRawById(promptId);
    if (!raw) {
      throw new NotFoundError('该提示词不存在或已被删除');
    }
    // 记录存在但被权限条件挡掉 → 一定是私有且不是本人
    throw new ForbiddenError('这是一条私有提示词，仅发布者本人可以查看');
  }

  // 登录用户额外返回「我是否收藏过」，前端按钮直接就能渲染出正确状态
  let isCollected = false;
  if (viewerId) {
    const record = await collectionRepo.findOne(viewerId, promptId);
    isCollected = Boolean(record);
  }

  // 评论数，列表页/详情页都能展示
  const commentCount = await commentRepo.countByPrompt(promptId);

  return {
    ...detail,
    is_public: detail.is_public === 1,
    is_owner: viewerId === detail.user_id,
    is_collected: isCollected,
    collection_count: Number(detail.collection_count || 0),
    comment_count: commentCount,
  };
}

/**
 * 校验提示词对当前访问者是否可见（收藏、评论等操作前必须调用）
 * 私有提示词只有作者本人能收藏/评论，防止通过接口 id 猜别人的私有内容
 *
 * @param {number} promptId
 * @param {number|null} viewerId
 * @returns {Promise<object>} 原始记录 { id, user_id, is_public }
 */
async function assertPromptVisible(promptId, viewerId) {
  const raw = await promptRepo.findRawById(promptId);
  if (!raw) {
    throw new NotFoundError('该提示词不存在或已被删除');
  }
  if (raw.is_public !== 1 && raw.user_id !== (viewerId || 0)) {
    throw new ForbiddenError('这是一条私有提示词，仅发布者本人可以操作');
  }
  return raw;
}

/**
 * 分类统计（首页分类入口卡片）
 * 返回白名单里的全部分类（没数据的分类 total=0，前端固定展示入口不闪没）
 * @param {number|null} viewerId 当前登录用户 id，游客为 null
 */
async function getCategoryStats(viewerId) {
  const rows = await promptRepo.countGroupByCategory(viewerId);
  const countMap = new Map(rows.map((row) => [row.name, Number(row.total)]));
  return {
    categories: CATEGORIES.map((name) => ({ name, total: countMap.get(name) || 0 })),
  };
}

module.exports = {
  createPrompt,
  updatePrompt,
  deletePrompt,
  listPrompts,
  getPromptDetail,
  assertPromptVisible,
  getCategoryStats,
  CATEGORIES,
  PLATFORMS,
};
