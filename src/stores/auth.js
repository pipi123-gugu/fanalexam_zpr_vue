/**
 * 登录态管理（src/stores/auth.js）
 * ------------------------------------------------------------
 * 为什么不用 Pinia？
 *   本项目只有「当前用户 + 令牌」一个共享状态，用 Vue 自带的 reactive
 *   就足够了，少一个依赖、少一层心智负担，符合课程作业「轻量化」的要求。
 *
 * 状态字段：token、user、initialized（是否已向后端确认过登录态）
 * 持久化：sessionStorage，关闭标签页自动清除
 */

import { reactive, computed } from 'vue';
import { authApi } from '@/api';

const TOKEN_KEY = 'pw_token';
const USER_KEY = 'pw_user';

/** 安全解析本地缓存，避免手改 sessionStorage 导致 JSON.parse 抛错白屏 */
function readCachedUser() {
  try {
    const raw = sessionStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

const state = reactive({
  token: sessionStorage.getItem(TOKEN_KEY) || '',
  user: readCachedUser(),
  // 页面刷新后需要调 /auth/me 确认令牌是否还有效，确认过就置 true
  initialized: false,
});

/** 是否已登录（派生状态，不要手动赋值） */
const isLoggedIn = computed(() => Boolean(state.token && state.user));

/** 当前用户显示姓名：优先 nickname，未设置时回退到登录用户名 */
const nickname = computed(() => state.user?.nickname || state.user?.username || '');

/** 当前用户头像地址，未设置时为空串 */
const avatarUrl = computed(() => state.user?.avatar_url || '');

/**
 * 资料编辑成功后同步本地登录态（顶栏姓名/头像不用刷新页面）
 * @param {{id:number, username:string, nickname?:string|null, avatar_url?:string|null}} user
 */
function updateUser(user) {
  state.user = user;
  sessionStorage.setItem(USER_KEY, JSON.stringify(user));
}

/**
 * 登录/注册成功后写入状态
 * @param {{token:string, user:{id:number, username:string}}} payload
 */
function setAuth({ token, user }) {
  state.token = token;
  state.user = user;
  sessionStorage.setItem(TOKEN_KEY, token);
  sessionStorage.setItem(USER_KEY, JSON.stringify(user));
}

/**
 * 退出登录 / 令牌失效时清理
 */
function clearAuth() {
  state.token = '';
  state.user = null;
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(USER_KEY);
}

/**
 * 应用启动时校验登录态（main.js 里 await 调用）
 * 令牌过期或用户被删除 → 静默清理，页面按游客渲染
 */
async function ensureLoginState() {
  if (state.initialized) return;
  if (!state.token) {
    state.initialized = true;
    return;
  }
  try {
    const res = await authApi.me();
    state.user = res.data.user;
    sessionStorage.setItem(USER_KEY, JSON.stringify(state.user));
  } catch (error) {
    clearAuth();
  } finally {
    state.initialized = true;
  }
}

/** 统一导出，页面里 import { authStore } from '@/stores/auth' */
export const authStore = {
  state,
  isLoggedIn,
  nickname,
  avatarUrl,
  setAuth,
  updateUser,
  clearAuth,
  ensureLoginState,
};
