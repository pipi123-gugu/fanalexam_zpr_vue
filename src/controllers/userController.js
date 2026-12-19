/**
 * 用户主页控制器（src/controllers/userController.js）
 */

const userService = require('../services/userService');
const communityService = require('../services/communityService');
const { ok, paginated } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * GET /api/users/:id
 * 主页头部：用户信息 + 统计数据 + 是否已关注（登录时）
 */
const getProfile = asyncHandler(async (req, res) => {
  const viewerId = req.user ? req.user.id : null;
  const data = await userService.getProfile(req.params.id, viewerId);
  return ok(res, data);
});

/**
 * GET /api/users/:id/prompts?page&pageSize
 * TA 发布的提示词（他人只见公开，本人可见全部）
 */
const listPrompts = asyncHandler(async (req, res) => {
  const viewerId = req.user ? req.user.id : null;
  const { list, total, page, pageSize } = await userService.listUserPrompts(
    req.params.id,
    viewerId,
    req.query
  );
  return paginated(res, list, total, page, pageSize);
});

/**
 * GET /api/users/:id/collections?page&pageSize
 * 我的收藏（仅本人，他人 403）
 */
const listCollections = asyncHandler(async (req, res) => {
  const viewerId = req.user ? req.user.id : null;
  const { list, total, page, pageSize } = await userService.listUserCollections(
    req.params.id,
    viewerId,
    req.query
  );
  return paginated(res, list, total, page, pageSize);
});

/**
 * GET /api/users/:id/following
 * TA 关注的人（公开）
 */
const listFollowing = asyncHandler(async (req, res) => {
  const list = await userService.listFollowing(req.params.id);
  return ok(res, { list });
});

/**
 * GET /api/users/:id/sections
 * TA 加入的社区（公开可见）
 */
const listJoinedSections = asyncHandler(async (req, res) => {
  const list = await communityService.listJoinedSections(req.params.id);
  return ok(res, { list });
});

/**
 * PUT /api/users/me
 * 更新当前登录用户的显示姓名与头像（需登录）
 */
const updateProfile = asyncHandler(async (req, res) => {
  const user = await userService.updateProfile(req.user.id, req.body || {});
  return ok(res, { user }, '资料已更新');
});

/**
 * POST /api/users/:id/follow
 * 关注 / 取消关注（需登录）
 */
const toggleFollow = asyncHandler(async (req, res) => {
  const result = await userService.toggleFollow(req.user.id, req.params.id);
  return ok(res, result, result.message);
});

/**
 * GET /api/users?keyword=
 * 搜索用户（发起私信时选人，需登录）
 */
const searchUsers = asyncHandler(async (req, res) => {
  const list = await userService.searchUsers(req.user.id, req.query);
  return ok(res, { list });
});

module.exports = {
  getProfile,
  listPrompts,
  listCollections,
  listFollowing,
  listJoinedSections,
  toggleFollow,
  searchUsers,
  updateProfile,
};
