/**
 * Axios 客户端（src/api/client.js）
 * ------------------------------------------------------------
 * 统一处理三件事，业务代码里不用重复写：
 *   1. baseURL 走环境变量，开发用 /api（Vite 代理），生产用同域 /api（Nginx 反代）
 *   2. 请求头自动附加 Bearer 令牌
 *   3. 响应统一拆包 + 错误统一翻译成中文提示
 *
 * 安全说明：
 *   令牌存放在 sessionStorage 而不是 localStorage ——
 *   关闭标签页即失效，且不跨标签页共享，降低 XSS 被盗用后的影响面；
 *   同时绝不放 URL 参数（会进浏览器历史与服务器访问日志）。
 */

import axios from 'axios';

const TOKEN_KEY = 'pw_token';

/**
 * 后端统一响应结构：
 *   成功 { success: true,  message, data }
 *   失败 { success: false, code, message }
 * 拦截器把「成功响应」直接拆成 data，业务层拿到的就是纯数据。
 */

const client = axios.create({
  // 不写死域名：由 VITE_API_BASE_URL 控制，默认同域 /api
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

/**
 * 401 处理函数由 main.js 注入（避免 client 直接 import router 造成循环依赖）
 */
let unauthorizedHandler = null;
export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

// ---------------- 请求拦截器：自动带令牌 ----------------
client.interceptors.request.use(
  (config) => {
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ---------------- 响应拦截器：拆包 + 错误翻译 ----------------
client.interceptors.response.use(
  (response) => {
    const body = response.data;
    // 后端约定 success 字段，正常情况直接返回整个 body（含 message 供提示用）
    if (body && body.success === false) {
      return Promise.reject(new Error(body.message || '请求失败'));
    }
    return body;
  },
  (error) => {
    // 1) 请求被取消（组件卸载时可能触发），不弹错误提示
    if (axios.isCancel(error)) {
      return Promise.reject(error);
    }

    // 2) 有响应：优先用后端返回的业务文案
    if (error.response) {
      const { status, data } = error.response;

      // 令牌失效：清理本地状态并跳登录
      if (status === 401) {
        sessionStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem('pw_user');
        if (typeof unauthorizedHandler === 'function') {
          unauthorizedHandler(data?.message || '登录已过期，请重新登录');
        }
        return Promise.reject(new Error(data?.message || '登录已过期，请重新登录'));
      }

      // 4xx 属于用户操作问题，直接把后端文案抛给页面展示
      if (status >= 400 && status < 500) {
        return Promise.reject(new Error(data?.message || '请求参数有误'));
      }

      // 5xx：后端已做兜底文案，不要暴露堆栈
      return Promise.reject(new Error(data?.message || '服务器繁忙，请稍后再试'));
    }

    // 3) 没有响应：断网 / 后端没启动 / 被跨域拦截
    if (error.code === 'ECONNABORTED') {
      return Promise.reject(new Error('请求超时，请检查网络后重试'));
    }
    return Promise.reject(
      new Error('无法连接服务器，请确认后端已启动（默认 http://localhost:1968）')
    );
  }
);

export default client;
