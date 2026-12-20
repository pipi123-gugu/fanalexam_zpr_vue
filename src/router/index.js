/**
 * 路由配置（src/router/index.js）
 * ------------------------------------------------------------
 * 两个路由级守卫：
 *   1. requiresAuth：未登录访问「发布」页 → 跳登录页，并把原地址记在 redirect 里，
 *      登录成功后自动回到发布页，用户体验更顺。
 *   2. guestOnly：已登录用户不该再看到登录/注册页，直接回首页。
 *
 * 注意：前端守卫只是体验优化，真正的权限控制在后端
 * （发布/收藏/评论接口都有 requireAuth），前端拦不住的请求后端会返回 401。
 */

import { createRouter, createWebHistory } from 'vue-router';
import { authStore } from '@/stores/auth';
import { toast } from '@/stores/toast';

const routes = [
  {
    path: '/',
    name: 'home',
    component: () => import('@/views/HomeView.vue'),
    meta: { title: '提示词广场' },
  },
  {
    // 分类浏览页：首页大卡片点进来后落到这里（分类名在路径里，可分享直达）
    path: '/category/:name',
    name: 'category',
    component: () => import('@/views/CategoryView.vue'),
    meta: { title: '分类浏览' },
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: '登录', guestOnly: true },
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('@/views/RegisterView.vue'),
    meta: { title: '注册', guestOnly: true },
  },
  {
    path: '/create',
    name: 'prompt-create',
    component: () => import('@/views/PromptCreateView.vue'),
    meta: { title: '发布提示词', requiresAuth: true },
  },
  {
    // 编辑复用发布页表单：进入后先拉取原内容回填，提交走修改接口
    path: '/prompts/:id/edit',
    name: 'prompt-edit',
    component: () => import('@/views/PromptCreateView.vue'),
    meta: { title: '编辑提示词', requiresAuth: true },
  },
  {
    path: '/prompts/:id',
    name: 'prompt-detail',
    component: () => import('@/views/PromptDetailView.vue'),
    meta: { title: '提示词详情' },
  },
  {
    // 提示词交流：公共话题列表，游客可浏览
    path: '/community',
    name: 'community',
    component: () => import('@/views/CommunityView.vue'),
    meta: { title: '提示词交流' },
  },
  {
    // 分区广场路由需位于 /community/:id 之前，避免被解析为话题 id
    path: '/community/sections',
    name: 'community-sections',
    component: () => import('@/views/CommunitySectionsView.vue'),
    meta: { title: '交流分区' },
  },
  {
    // 教学资源：站外免费视频 / 帖子的链接汇总，游客可浏览
    path: '/resources',
    name: 'resources',
    component: () => import('@/views/ResourcesView.vue'),
    meta: { title: '教学资源' },
  },
  {
    // 兼容旧地址：社区提醒已合并进统一的消息提醒页
    path: '/community/notifications',
    redirect: { name: 'notifications', query: { tab: 'community' } },
  },
  {
    // 社区话题详情：楼层回复，发帖/回复需要登录（后端 401 兜底）
    path: '/community/:id',
    name: 'community-detail',
    component: () => import('@/views/CommunityDetailView.vue'),
    meta: { title: '话题详情' },
  },
  {
    // 个人主页：发布的提示词 / 我的收藏 / 关注的人
    path: '/users/:id',
    name: 'profile',
    component: () => import('@/views/ProfileView.vue'),
    meta: { title: '个人主页' },
  },
  {
    // 我关注的人
    path: '/me/following',
    name: 'my-following',
    component: () => import('@/views/MyFollowingView.vue'),
    meta: { title: '我的关注', requiresAuth: true },
  },
  {
    // 我的收藏：只有本人能看，后端对他人请求返回 403
    path: '/me/collections',
    name: 'my-collections',
    component: () => import('@/views/MyCollectionsView.vue'),
    meta: { title: '我的收藏', requiresAuth: true },
  },
  {
    // 消息提醒：合并「提示词留言」与「社区回复」的统一入口
    path: '/notifications',
    name: 'notifications',
    component: () => import('@/views/NotificationCenterView.vue'),
    meta: { title: '消息提醒', requiresAuth: true },
  },
  {
    // 兼容入口：/me/comments 重定向至消息提醒的提示词留言分类
    path: '/me/comments',
    redirect: { name: 'notifications', query: { tab: 'prompt' } },
  },
  {
    // 私信：peerId 可选，不带参数是会话列表，带参数直接打开某个会话
    path: '/messages/:peerId?',
    name: 'messages',
    component: () => import('@/views/MessagesView.vue'),
    meta: { title: '私信', requiresAuth: true },
  },
  {
    // 兜底 404，避免用户输错地址看到空白页
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { title: '页面不存在' },
  },
];

const router = createRouter({
  // 必须把 Vite 的 base 交给 history，否则部署到 GitHub Pages 子路径
  // （/fanalexam_zpr_vue/）时，路由会把仓库名当成页面路径，直接掉进 404 兜底页。
  // 本地 base 是 '/'，线上由 PAGES_BASE 注入成 '/fanalexam_zpr_vue/'。
  history: createWebHistory(import.meta.env.BASE_URL),
  routes,
  // 切换页面回到顶部，详情页跳详情页时不会停在上一页的滚动位置
  scrollBehavior(to, from, savedPosition) {
    return savedPosition || { top: 0 };
  },
});

router.beforeEach((to, from, next) => {
  // 统一设置浏览器标签页标题
  document.title = to.meta.title ? `${to.meta.title} · Prompt工坊` : 'Prompt工坊';

  if (to.meta.requiresAuth && !authStore.isLoggedIn.value) {
    // 提示文案跟着目标页面走，比统一说「请先登录后再发布」更准确
    toast.info(`请先登录后再访问「${to.meta.title}」`);
    return next({ name: 'login', query: { redirect: to.fullPath } });
  }

  if (to.meta.guestOnly && authStore.isLoggedIn.value) {
    return next({ name: 'home' });
  }

  return next();
});

export default router;
