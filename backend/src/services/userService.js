/**
 * 用户主页服务（src/services/userService.js）
 * ------------------------------------------------------------
 * 个人主页需要聚合多张表的数据，这里统一编排，控制器只负责返回。
 *
 * 可见性约定（答辩可讲）：
 *   - 「TA 发布的提示词」：他人只能看公开的，本人能看到自己的私有
 *   - 「我的收藏」         ：属于隐私，只有本人能看，他人请求返回 403
 *   - 「我的关注」         ：公开信息，任何人可看
 */

const userRepo = require('../repositories/userRepo');
const promptRepo = require('../repositories/promptRepo');
const followRepo = require('../repositories/followRepo');
const { NotFoundError, ForbiddenError, ValidationError } = require('../utils/errors');
const { requirePositiveInt, normalizePagination, requireString } = require('../utils/validators');

/**
 * 个人主页头部信息 + 统计
 * @param {string|number} targetIdParam 主页所属用户
 * @param {number|null} viewerId 当前访问者（游客为 null）
 */
async function getProfile(targetIdParam, viewerId) {
  const targetId = requirePositiveInt(targetIdParam, '用户 ID');

  const user = await userRepo.findById(targetId);
  if (!user) {
    throw new NotFoundError('该用户不存在');
  }

  const isSelf = viewerId === targetId;

  const [
    visiblePromptCount,
    allPromptCount,
    privateCount,
    collectionCount,
    followingCount,
    followerCount,
    receivedCollectionCount,
    followingRecord,
  ] = await Promise.all([
    // 访客视角可见的提示词数（公开 + 自己的）
    promptRepo.countListByUser(targetId, viewerId),
    promptRepo.countAllByUser(targetId),
    promptRepo.countPrivateByUser(targetId),
    promptRepo.countCollectedByUser(targetId),
    followRepo.countFollowing(targetId),
    followRepo.countFollowers(targetId),
    promptRepo.countReceivedCollections(targetId),
    viewerId && !isSelf ? followRepo.findOne(viewerId, targetId) : Promise.resolve(null),
  ]);

  return {
    user: {
      id: user.id,
      username: user.username,
      nickname: user.nickname || null,
      avatar_url: user.avatar_url || null,
      create_time: user.create_time,
    },
    stats: {
      // 主页展示用：本人显示全部（含私有），他人只显示可见数
      prompt_count: isSelf ? allPromptCount : visiblePromptCount,
      // 私有草稿数量只在本人主页显示，方便自己管理
      private_count: isSelf ? privateCount : 0,
      collection_count: isSelf ? collectionCount : null, // 收藏是隐私，仅本人可见
      following_count: followingCount,
      follower_count: followerCount,
      received_collection_count: receivedCollectionCount,
    },
    is_self: isSelf,
    is_following: Boolean(followingRecord),
  };
}

/**
 * 某人发布的提示词（分页）
 */
async function listUserPrompts(targetIdParam, viewerId, query) {
  const targetId = requirePositiveInt(targetIdParam, '用户 ID');
  const { page, pageSize } = normalizePagination(query);

  const [list, total] = await Promise.all([
    promptRepo.findListByUser({ userId: targetId, viewerId, page, pageSize }),
    promptRepo.countListByUser(targetId, viewerId),
  ]);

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
 * 我的收藏（仅本人）
 */
async function listUserCollections(targetIdParam, viewerId, query) {
  const targetId = requirePositiveInt(targetIdParam, '用户 ID');

  if (!viewerId) {
    throw new ForbiddenError('请先登录后查看收藏');
  }
  if (viewerId !== targetId) {
    throw new ForbiddenError('收藏属于个人隐私，只有本人可以查看');
  }

  const { page, pageSize } = normalizePagination(query);
  const [list, total] = await Promise.all([
    promptRepo.findCollectedByUser({ userId: targetId, page, pageSize }),
    promptRepo.countCollectedByUser(targetId),
  ]);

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
 * 我关注的人（公开）
 */
async function listFollowing(targetIdParam) {
  const targetId = requirePositiveInt(targetIdParam, '用户 ID');
  const user = await userRepo.findById(targetId);
  if (!user) {
    throw new NotFoundError('该用户不存在');
  }
  const list = await followRepo.listFollowing(targetId);
  return list.map((item) => ({
    ...item,
    nickname: item.nickname || null,
    avatar_url: item.avatar_url || null,
    prompt_count: Number(item.prompt_count || 0),
    follower_count: Number(item.follower_count || 0),
  }));
}

/**
 * 关注 / 取消关注（切换语义）
 */
async function toggleFollow(viewerId, targetIdParam) {
  const targetId = requirePositiveInt(targetIdParam, '用户 ID');

  if (viewerId === targetId) {
    throw new ValidationError('不能关注自己');
  }

  const target = await userRepo.findById(targetId);
  if (!target) {
    throw new NotFoundError('该用户不存在');
  }

  const existed = await followRepo.findOne(viewerId, targetId);
  if (existed) {
    await followRepo.remove(viewerId, targetId);
  } else {
    try {
      await followRepo.create(viewerId, targetId);
    } catch (error) {
      // 并发双击时撞唯一索引，说明已关注成功，忽略即可
      if (error.code !== 'ER_DUP_ENTRY') throw error;
    }
  }

  const followerCount = await followRepo.countFollowers(targetId);

  return {
    following: !existed,
    followerCount,
    message: existed ? '已取消关注' : '关注成功',
  };
}

/**
 * 搜索用户（私信「发起新会话」选人）
 * @param {number} viewerId 当前登录用户，结果里排除自己
 * @param {{keyword?:string}} query
 */
async function searchUsers(viewerId, query = {}) {
  const keyword = typeof query.keyword === 'string' ? query.keyword.trim().slice(0, 50) : '';
  const list = await userRepo.search(keyword, viewerId, 20);

  return list.map((item) => ({
    id: item.id,
    username: item.username,
    nickname: item.nickname || null,
    avatar_url: item.avatar_url || null,
    prompt_count: Number(item.prompt_count || 0),
    follower_count: Number(item.follower_count || 0),
  }));
}

/**
 * 更新当前用户资料：显示姓名 + 头像
 * @param {number} userId 当前登录用户
 * @param {{nickname?:string, avatar_url?:string|null}} payload
 */
async function updateProfile(userId, payload = {}) {
  const user = await userRepo.findById(userId);
  if (!user) {
    throw new NotFoundError('该用户不存在');
  }

  const updates = [];
  const params = [];

  if (payload.nickname !== undefined) {
    const nickname =
      payload.nickname === null || payload.nickname === ''
        ? null
        : requireString(payload.nickname, '显示姓名', { min: 1, max: 30 });
    updates.push('nickname = ?');
    params.push(nickname);
  }

  if (payload.avatar_url !== undefined) {
    const avatarUrl =
      payload.avatar_url === null || payload.avatar_url === ''
        ? null
        : requireString(payload.avatar_url, '头像地址', { min: 4, max: 500 });
    if (avatarUrl && !/^(\/uploads\/|https?:\/\/)/.test(avatarUrl)) {
      throw new ValidationError('头像地址必须来自本站 /uploads/ 或 http(s) 链接');
    }
    updates.push('avatar_url = ?');
    params.push(avatarUrl);
  }

  if (!updates.length) {
    throw new ValidationError('没有需要更新的内容');
  }

  await userRepo.updateProfile(userId, updates, params);
  return userRepo.findById(userId);
}

module.exports = {
  getProfile,
  listUserPrompts,
  listUserCollections,
  listFollowing,
  toggleFollow,
  searchUsers,
  updateProfile,
};
