/**
 * 路由总表（src/routes/index.js）
 * ------------------------------------------------------------
 * 全部接口统一挂在 /api 下（见 app.js），这里只写相对路径。
 *
 * 路由顺序有讲究：
 *   /prompts/options 必须写在 /prompts/:id 之前，
 *   否则 "options" 会被当成 :id 命中详情接口，导致 400 参数错误。
 *
 * 中间件使用约定：
 *   requireAuth  —— 必须登录（发布 / 收藏 / 评论 / 上传）
 *   optionalAuth —— 可选登录（列表 / 详情 / 评论列表，游客也能看公开内容）
 */

const express = require('express');
const authController = require('../controllers/authController');
const promptController = require('../controllers/promptController');
const collectionController = require('../controllers/collectionController');
const commentController = require('../controllers/commentController');
const uploadController = require('../controllers/uploadController');
const userController = require('../controllers/userController');
const messageController = require('../controllers/messageController');
const aiController = require('../controllers/aiController');
const communityController = require('../controllers/communityController');
const adminNotificationController = require('../controllers/adminNotificationController');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { singleImage } = require('../middleware/upload');

const router = express.Router();

// ---------------- 用户模块 ----------------
router.post('/auth/register', authController.register); // 注册
router.post('/auth/login', authController.login); // 登录
router.get('/auth/me', requireAuth, authController.me); // 登录态校验

// ---------------- 下拉选项 ----------------
router.get('/prompts/options', promptController.getOptions);

// ---------------- 分类统计（首页分类入口卡片） ----------------
// 注意：必须写在 /prompts/:id 之前，否则 "categories" 会被当成 :id
router.get('/prompts/categories', promptController.getCategoryStats);

// ---------------- 提示词模块 ----------------
router.get('/prompts', optionalAuth, promptController.listPrompts); // 列表：搜索 + 平台筛选 + 分页 + 权限过滤
router.post('/prompts', requireAuth, promptController.createPrompt); // 发布
router.get('/prompts/:id', optionalAuth, promptController.getPromptDetail); // 详情
router.put('/prompts/:id', requireAuth, promptController.updatePrompt); // 修改（仅作者）
router.delete('/prompts/:id', requireAuth, promptController.deletePrompt); // 删除（仅作者）

// ---------------- 收藏模块 ----------------
router.post('/prompts/:id/collect', requireAuth, collectionController.toggle); // 收藏 / 取消收藏

// ---------------- 评论模块 ----------------
router.get('/prompts/:id/comments', optionalAuth, commentController.listComments); // 评论列表
router.post('/prompts/:id/comments', requireAuth, commentController.createComment); // 发表评论

// ---------------- 个人主页模块 ----------------
// 注意：这些是 /users/:id/xxx 三段路径，不会和 /prompts/:id 冲突
// /users 只匹配两段路径，与 /users/:id 不冲突，但为保证可读性仍放在前面
router.put('/users/me', requireAuth, userController.updateProfile); // 编辑自己的姓名与头像
router.get('/users', requireAuth, userController.searchUsers); // 搜索用户（私信选人）
router.get('/users/:id', optionalAuth, userController.getProfile); // 主页信息 + 统计
router.get('/users/:id/prompts', optionalAuth, userController.listPrompts); // TA 发布的
router.get('/users/:id/collections', requireAuth, userController.listCollections); // 我的收藏（仅本人）
router.get('/users/:id/following', userController.listFollowing); // TA 关注的人
router.get('/users/:id/sections', userController.listJoinedSections); // TA 加入的社区（公开）
router.post('/users/:id/follow', requireAuth, userController.toggleFollow); // 关注 / 取关

// ---------------- 我的留言模块 ----------------
// 未读数接口要写在 /me/comments 附近：路径精确匹配，不会互相影响
router.get('/me/comments/unread', requireAuth, commentController.getUnread); // 未读留言数（顶栏红点）
router.get('/me/comments', requireAuth, commentController.listReceived); // 我收到的评论（打开即标记已读）

// ---------------- 私信模块 ----------------
// 路由顺序：/messages/conversations 与 /messages/unread 必须写在 /messages/:peerId 之前，
// 否则 "conversations" / "unread" 会被当成 :peerId 命中聊天记录接口
router.get('/messages/conversations', requireAuth, messageController.listConversations);
router.get('/messages/unread', requireAuth, messageController.getUnread);
router.get('/messages/:peerId', requireAuth, messageController.getHistory);
router.post('/messages', requireAuth, messageController.send);

// ---------------- 文件上传 ----------------
// singleImage 先处理 multipart，再把文件信息交给控制器生成 URL
router.post('/upload/image', requireAuth, singleImage, uploadController.uploadImage);

// ---------------- 社区讨论模块 ----------------
// 路由顺序：/community/topics/:id 与 /community/replies/:id 互不冲突；
// 浏览公开（游客可看），发帖 / 回复需要登录
router.get('/community/topics', optionalAuth, communityController.listTopics); // 话题列表
router.post('/community/topics', requireAuth, communityController.createTopic); // 发布话题
router.get('/community/topics/:id', optionalAuth, communityController.getTopicDetail); // 话题详情 + 回复
router.delete('/community/topics/:id', requireAuth, communityController.deleteTopic); // 删除话题（仅作者）
router.post('/community/topics/:id/pin', requireAuth, communityController.pinTopic); // 置顶/取消置顶（仅管理员）
router.post('/community/topics/:id/replies', requireAuth, communityController.createReply); // 发表回复
router.delete('/community/replies/:id', requireAuth, communityController.deleteReply); // 删除回复（仅作者）

// 社区分区（吧）：游客可见分区列表；创建分区 / 加入退出需要登录
router.get('/community/sections', optionalAuth, communityController.listSections);
router.post('/community/sections', requireAuth, communityController.createSection);
router.post('/community/sections/:id/join', requireAuth, communityController.toggleSectionJoin);
router.delete('/community/sections/:id', requireAuth, communityController.removeSection); // 解散分区（吧主/管理员）

// 社区消息提醒：贴主收到回复提醒 / 被回复者收到提醒
router.get('/community/notifications/unread', requireAuth, communityController.getUnreadNotifications);
router.get('/community/notifications', requireAuth, communityController.listNotifications);

// ---------------- 管理员全员通知 ----------------
// 查看需要登录；发布/编辑/删除仅管理员 demo（服务层校验）
router.get('/admin/notifications/unread', requireAuth, adminNotificationController.getUnread);
router.get('/admin/notifications', requireAuth, adminNotificationController.listMine);
router.post('/admin/notifications', requireAuth, adminNotificationController.publish);
router.put('/admin/notifications/:id', requireAuth, adminNotificationController.update);
router.delete('/admin/notifications/:id', requireAuth, adminNotificationController.remove);

// ---------------- AI 优化提示词 ----------------
router.post('/ai/optimize', requireAuth, aiController.optimize);

module.exports = router;
