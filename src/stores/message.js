/**
 * 未读私信红点（src/stores/message.js）
 * ------------------------------------------------------------
 * 为什么单独抽一个 store？
 *   顶栏（AppHeader）要显示红点，聊天页（MessagesView）发完消息后要立刻刷新红点，
 *   两个组件都需要同一份数字，放在这里共享，避免各拉各的接口导致数字不一致。
 *
 * 实现是「轮询」而不是 WebSocket：
 *   课程作业固定技术栈里没有实时通信框架，20 秒轮询一次足够演示，
 *   代码量小、无额外依赖，也方便答辩时讲清楚为什么这样取舍。
 */

import { ref } from 'vue';
import { messageApi, commentApi, communityApi, adminApi } from '@/api';
import { authStore } from './auth';

/** 未读私信总数（顶栏「私信」红点） */
const unread = ref(0);

/** 未读留言总数（顶栏「我的留言」红点） */
const commentUnread = ref(0);

/** 社区未读提醒数（顶栏「社区讨论」红点：贴主收到回复 / 评论被回复） */
const communityUnread = ref(0);

/** 管理员通知未读数（顶栏「消息提醒」红点汇总） */
const adminUnread = ref(0);

let timer = null;

/** 刷新未读私信数，失败静默：红点只是提示，不能因为它请求失败就弹错误打断用户 */
async function refreshMessageUnread() {
  if (!authStore.isLoggedIn.value) {
    unread.value = 0;
    return;
  }
  try {
    const res = await messageApi.unreadCount();
    unread.value = Number(res.data.unread || 0);
  } catch (error) {
    /* 静默失败，保留上一次的数字 */
  }
}

/** 刷新未读留言数，失败同样静默 */
async function refreshCommentUnread() {
  if (!authStore.isLoggedIn.value) {
    commentUnread.value = 0;
    return;
  }
  try {
    const res = await commentApi.unreadCount();
    commentUnread.value = Number(res.data.unread || 0);
  } catch (error) {
    /* 静默失败，保留上一次的数字 */
  }
}

/** 刷新社区未读提醒数，失败静默 */
async function refreshCommunityUnread() {
  if (!authStore.isLoggedIn.value) {
    communityUnread.value = 0;
    return;
  }
  try {
    const res = await communityApi.unreadNotifications();
    communityUnread.value = Number(res.data.unread || 0);
  } catch (error) {
    /* 静默失败，保留上一次的数字 */
  }
}

/** 刷新管理员通知未读数，失败静默 */
async function refreshAdminUnread() {
  if (!authStore.isLoggedIn.value) {
    adminUnread.value = 0;
    return;
  }
  try {
    const res = await adminApi.unreadCount();
    adminUnread.value = Number(res.data.unread || 0);
  } catch (error) {
    /* 静默失败 */
  }
}

/** 主动刷新一次全部未读数（消息 + 留言 + 社区提醒 + 管理员通知） */
async function refresh() {
  await Promise.all([
    refreshMessageUnread(),
    refreshCommentUnread(),
    refreshCommunityUnread(),
    refreshAdminUnread(),
  ]);
}

/** 开始轮询（登录后调用，重复调用会先清掉旧定时器） */
function start(interval = 20000) {
  stopTimer();
  refresh();
  timer = setInterval(refresh, interval);
}

/** 只停定时器，不清数字（例如打开聊天页时暂停轮询） */
function stopTimer() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

/** 退出登录时调用：定时器与数字一起清空 */
function reset() {
  stopTimer();
  unread.value = 0;
  commentUnread.value = 0;
  communityUnread.value = 0;
  adminUnread.value = 0;
}

export const messageStore = {
  unread,
  commentUnread,
  communityUnread,
  adminUnread,
  refresh,
  refreshCommentUnread,
  refreshCommunityUnread,
  refreshAdminUnread,
  start,
  stopTimer,
  reset,
};
