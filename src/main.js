/**
 * 应用入口（src/main.js）
 * ------------------------------------------------------------
 * 启动流程：
 *   1. 注册全局 401 处理（令牌失效 → 清状态 + 提示 + 跳登录）
 *   2. 先向后端确认登录态，再挂载应用 ——
 *      避免刷新页面时顶栏先闪一下“未登录”再变成“已登录”
 *   3. 挂载路由与根组件
 */

import { createApp } from 'vue';
import App from './App.vue';
import router from './router';
import { authStore } from './stores/auth';
import { toast } from './stores/toast';
import { setUnauthorizedHandler } from './api/client';
import './styles/main.css';

// 任意接口返回 401 时的统一处理
setUnauthorizedHandler((message) => {
  authStore.clearAuth();
  toast.error(message);
  const current = router.currentRoute.value;
  // 已经在登录页就不用重复跳转
  if (current.name !== 'login') {
    router.push({ name: 'login', query: { redirect: current.fullPath } });
  }
});

// 校验完登录态再挂载（无令牌时该方法会立即返回）
authStore.ensureLoginState().finally(() => {
  createApp(App).use(router).mount('#app');
});
