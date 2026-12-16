/**
 * 轻量提示条（src/stores/toast.js）
 * ------------------------------------------------------------
 * 全站统一的成功/失败提示，比 alert() 体验好，也不需要引入 UI 组件库。
 * 用法：toast.success('发布成功')
 */

import { reactive } from 'vue';

const state = reactive({
  // 每条：{ id, message, type }
  items: [],
});

let seed = 0;

/**
 * 移除一条提示
 */
function dismiss(id) {
  const index = state.items.findIndex((item) => item.id === id);
  if (index !== -1) state.items.splice(index, 1);
}

/**
 * 新增一条提示，默认 2.6 秒后自动消失
 */
function push(message, type = 'success', duration = 2600) {
  seed += 1;
  const id = seed;
  state.items.push({ id, message, type });
  // 最多同时显示 3 条，避免刷屏遮挡内容
  if (state.items.length > 3) state.items.shift();
  window.setTimeout(() => dismiss(id), duration);
  return id;
}

export const toast = {
  state,
  dismiss,
  success: (message) => push(message, 'success'),
  error: (message) => push(message, 'error', 3200),
  info: (message) => push(message, 'info'),
};
