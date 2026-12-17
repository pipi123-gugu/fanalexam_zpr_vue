<script setup>
/**
 * 顶部导航（src/components/AppHeader.vue）
 * ------------------------------------------------------------
 * 左侧品牌，中间主导航，右侧操作区。
 *
 * 导航设计说明（答辩可讲）：
 *   之前的「发布提示词」导航、「＋ 新建」按钮、首页大按钮三个入口指向同一个页面，
 *   属于重复入口。现在只保留右侧一个「＋ 发布」按钮，
 *   腾出的位置放真正缺少的个人功能页：社区讨论 / 我的收藏 / 我的留言 / 私信。
 *   未登录时这几个页面本来也进不去（后端 requireAuth），所以只给游客显示「提示词广场」。
 *
 * 私信红点读 messageStore.unread，留言红点读 messageStore.commentUnread；
 * 登录后由 App.vue 统一轮询刷新，打开对应页面后后端标记已读、红点消失。
 *
 * 移动端适配（≤860px）：主导航与用户区收进「汉堡菜单」抽屉，
 * 点击右上角 ☰ 展开/收起；路由跳转后自动收起，避免窄屏横向溢出。
 */
import { computed, reactive, ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { authStore } from '@/stores/auth';
import { messageStore } from '@/stores/message';
import { toast } from '@/stores/toast';

const router = useRouter();
const route = useRoute();

// 头像显示的字符：取用户名首字母大写
const avatarText = computed(() => (authStore.nickname.value || '?').charAt(0).toUpperCase());

// 红点数字：超过 99 显示 99+，避免徽标被撑得很长
const badgeText = computed(() => (messageStore.unread.value > 99 ? '99+' : messageStore.unread.value));
const notifyBadgeText = computed(() => {
  const total = messageStore.commentUnread.value + messageStore.communityUnread.value;
  return total > 99 ? '99+' : total;
});

// 移动端抽屉开关
const menuOpen = ref(false);

// 路由变化（点任何菜单项后）自动收起抽屉
watch(
  () => route.fullPath,
  () => {
    menuOpen.value = false;
  }
);

function handleLogout() {
  menuOpen.value = false;
  authStore.clearAuth();
  messageStore.reset();
  toast.success('已退出登录');
  router.push({ name: 'home' });
}

// ============ 桌面导航滑动药丸指示器（Sliding Indicator Tabs） ============
// 导航项数据驱动，便于读取 offsetLeft / offsetWidth 定位药丸。
// auth：需登录才显示；badge：未读红点类型（comment 留言 / message 私信）
const NAV_ITEMS = [
  { name: 'home', to: '/', label: '提示词广场', auth: false, badge: '' },
  { name: 'community', to: '/community', label: '社区讨论', auth: false, badge: '' },
  { name: 'my-collections', to: '/me/collections', label: '我的收藏', auth: true, badge: '' },
  { name: 'notifications', to: '/notifications', label: '消息提醒', auth: true, badge: 'notify' },
  { name: 'messages', to: '/messages', label: '私信', auth: true, badge: 'message' },
];

// 未登录只保留「提示词广场」，登录后展开全部
const visibleNav = computed(() =>
  authStore.isLoggedIn.value ? NAV_ITEMS : NAV_ITEMS.filter((i) => !i.auth)
);

const navEl = ref(null);

/** 导航激活判断：社区子页面（话题详情 / 分区广场 / 消息提醒）都算「社区讨论」激活 */
function isNavActive(item) {
  if (item.name === 'community') {
    return ['community', 'community-detail', 'community-sections'].includes(route.name);
  }
  return route.name === item.name;
}

// 药丸状态：x=translateX 位移，w=宽度，visible 显隐，noAnim 首帧禁用过渡（避免从最左端滑入）
const pill = reactive({ x: 0, w: 0, visible: false, noAnim: true });

/**
 * 读取当前激活导航项的 offsetLeft / offsetWidth，
 * 药丸用 transform: translateX(x) + width(w) 配合 spring 弹性曲线平滑滑向目标项。
 */
function updatePill() {
  const idx = visibleNav.value.findIndex((i) => isNavActive(i));
  if (idx < 0 || !navEl.value) {
    pill.visible = false;
    return;
  }
  const el = navEl.value.querySelectorAll('.nav-link')[idx];
  if (!el) {
    pill.visible = false;
    return;
  }
  pill.x = el.offsetLeft;
  pill.w = el.offsetWidth;
  pill.visible = true;
}

onMounted(() => {
  nextTick(updatePill);
  // 首帧定位完成后再开启过渡，避免药丸从最左端滑入
  requestAnimationFrame(() => {
    pill.noAnim = false;
  });
  window.addEventListener('resize', updatePill);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', updatePill);
});

// 路由切换（激活项变化）→ 药丸滑过去
watch(
  () => route.name,
  () => nextTick(updatePill)
);

// 登录态变化（导航项数量增减）→ 重新定位
watch(
  () => authStore.isLoggedIn.value,
  () => nextTick(updatePill)
);
</script>

<template>
  <header class="site-header">
    <div class="container header-inner">
      <!-- 品牌区 -->
      <router-link to="/" class="brand">
        <span class="brand-mark">P</span>
        <span class="brand-text">
          <strong>Prompt工坊</strong>
          <small>提示词素材库</small>
        </span>
      </router-link>

      <!-- 主导航（桌面端）：底部一个滑动药丸高亮当前项 -->
      <nav class="nav" ref="navEl">
        <!-- 滑动指示器药丸：绝对定位，transform: translateX + width 平滑滑向激活项 -->
        <span
          class="nav-pill"
          :class="{ 'nav-pill--no-anim': pill.noAnim }"
          :style="pill.visible
            ? { width: pill.w + 'px', transform: `translateX(${pill.x}px)` }
            : { width: '0px', transform: 'translateX(0)' }"
          aria-hidden="true"
        ></span>

        <router-link
          v-for="item in visibleNav"
          :key="item.name"
          :to="item.to"
          class="nav-link"
          :class="{ 'nav-link--badge': item.badge, active: isNavActive(item) }"
        >
          {{ item.label }}
          <span
            v-if="
              item.badge === 'notify' &&
              messageStore.commentUnread.value + messageStore.communityUnread.value > 0
            "
            class="nav-badge"
          >{{ notifyBadgeText }}</span>
          <span
            v-if="item.badge === 'message' && messageStore.unread.value > 0"
            class="nav-badge"
          >{{ badgeText }}</span>
        </router-link>
      </nav>

      <!-- 用户区（桌面端） -->
      <div class="user-area">
        <template v-if="authStore.isLoggedIn.value">
          <!-- 全站唯一的发布入口 -->
          <router-link to="/create" class="btn btn-primary btn-sm">＋ 发布</router-link>
          <!-- 点击头像/昵称进入个人主页 -->
          <router-link
            :to="{ name: 'profile', params: { id: authStore.state.user.id } }"
            class="user-chip"
            :title="`${authStore.nickname.value} 的个人主页`"
          >
            <span class="avatar">
              <img v-if="authStore.avatarUrl.value" class="avatar-img" :src="authStore.avatarUrl.value" :alt="authStore.nickname.value" />
              <template v-else>{{ avatarText }}</template>
            </span>
            <span class="username">{{ authStore.nickname.value }}</span>
          </router-link>
          <button class="btn btn-ghost btn-sm" type="button" @click="handleLogout">退出</button>
        </template>

        <template v-else>
          <router-link to="/login" class="btn btn-ghost btn-sm">登录</router-link>
          <router-link to="/register" class="btn btn-primary btn-sm">注册</router-link>
        </template>
      </div>

      <!-- 移动端汉堡按钮 + 红点摘要 -->
      <button
        class="mobile-toggle"
        type="button"
        aria-label="打开菜单"
        :aria-expanded="menuOpen"
        @click="menuOpen = !menuOpen"
      >
        <span class="bars" :class="{ open: menuOpen }" aria-hidden="true">
          <i></i><i></i><i></i>
        </span>
        <span
          v-if="
            messageStore.unread.value +
              messageStore.commentUnread.value +
              messageStore.communityUnread.value >
            0
          "
          class="toggle-dot"
        ></span>
      </button>
    </div>

    <!-- 移动端抽屉菜单 -->
    <transition name="drawer">
      <div v-if="menuOpen" class="mobile-drawer" @click.self="menuOpen = false">
        <nav class="drawer-panel">
          <router-link to="/" class="drawer-link" :class="{ active: route.name === 'home' }">
            提示词广场
          </router-link>

          <template v-if="authStore.isLoggedIn.value">
            <router-link to="/create" class="drawer-link drawer-link--cta">＋ 发布提示词</router-link>
            <router-link
              to="/community"
              class="drawer-link"
              :class="{
                active: ['community', 'community-detail', 'community-sections'].includes(route.name),
              }"
            >
              社区讨论
            </router-link>
            <router-link
              to="/me/collections"
              class="drawer-link"
              :class="{ active: route.name === 'my-collections' }"
            >
              我的收藏
            </router-link>
            <router-link
              to="/notifications"
              class="drawer-link"
              :class="{ active: route.name === 'notifications' }"
            >
              消息提醒
              <span
                v-if="messageStore.commentUnread.value + messageStore.communityUnread.value > 0"
                class="nav-badge"
              >{{ notifyBadgeText }}</span>
            </router-link>
            <router-link
              to="/messages"
              class="drawer-link"
              :class="{ active: route.name === 'messages' }"
            >
              私信
              <span v-if="messageStore.unread.value > 0" class="nav-badge">{{ badgeText }}</span>
            </router-link>
            <router-link
              :to="{ name: 'profile', params: { id: authStore.state.user.id } }"
              class="drawer-link"
            >
              <span class="avatar avatar--drawer">
                <img v-if="authStore.avatarUrl.value" class="avatar-img" :src="authStore.avatarUrl.value" :alt="authStore.nickname.value" />
                <template v-else>{{ avatarText }}</template>
              </span>
              {{ authStore.nickname.value }} 的个人主页
            </router-link>
            <button class="drawer-link drawer-link--danger" type="button" @click="handleLogout">退出登录</button>
          </template>

          <template v-else>
            <router-link to="/login" class="drawer-link">登录</router-link>
            <router-link to="/register" class="drawer-link drawer-link--cta">注册</router-link>
          </template>
        </nav>
      </div>
    </transition>
  </header>
</template>

<style scoped>
.site-header {
  position: sticky;
  top: 0;
  z-index: 100;
  height: var(--header-height);
  background: rgba(255, 255, 255, 0.82);
  /* 毛玻璃：滚动时内容从模糊的顶栏下方穿过，视觉更轻盈 */
  backdrop-filter: saturate(180%) blur(12px);
  -webkit-backdrop-filter: saturate(180%) blur(12px);
  border-bottom: 1px solid var(--c-border);
}

.header-inner {
  height: 100%;
  display: flex;
  align-items: center;
  gap: 20px;
}

/* 品牌 */
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  color: inherit;
  flex: none;
}

.brand-mark {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  color: #fff;
  font-weight: 800;
  font-size: 17px;
  background: linear-gradient(135deg, #6366f1, #4f46e5 55%, #0ea5e9);
  box-shadow: 0 4px 12px rgba(79, 70, 229, 0.28);
}

.brand-text {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}

.brand-text strong {
  font-size: 16px;
  letter-spacing: -0.2px;
}

.brand-text small {
  font-size: 11px;
  color: var(--c-text-3);
  letter-spacing: 0.6px;
}

/* 导航 */
.nav {
  position: relative;
  display: flex;
  align-items: center;
  gap: 2px;
  flex: 1;
  min-width: 0;
  margin-left: 4px;
}

/* 滑动药丸指示器：绝对定位在 .nav 内，z-index 低于文字，
   transform: translateX + width 配合 spring 弹性曲线（cubic-bezier 带过冲）滑向激活项 */
.nav-pill {
  position: absolute;
  left: 0;
  top: 0;
  height: 100%;
  width: 0;
  border-radius: 999px;
  background: var(--c-primary-light);
  pointer-events: none;
  z-index: 0;
  transform: translateX(0);
  transition: transform 0.5s cubic-bezier(0.34, 1.56, 0.64, 1),
    width 0.5s cubic-bezier(0.34, 1.56, 0.64, 1);
  will-change: transform, width;
}

/* 首帧定位完成前禁用过渡，避免药丸从最左端滑入 */
.nav-pill--no-anim {
  transition: none;
}

.nav-link {
  position: relative;
  z-index: 1;
  padding: 6px 10px;
  /* 圆角与滑动药丸 .nav-pill（999px 胶囊）保持一致，悬停高亮不再是突兀的方角矩形 */
  border-radius: 999px;
  font-size: 13.5px;
  color: var(--c-text-2);
  white-space: nowrap;
  transition: all var(--transition);
}

/* 悬停只保留文字轻微变色，不再叠加胶囊背景，避免和滑动药丸动效互相干扰 */
.nav-link:hover {
  color: var(--c-primary-dark);
}

.nav-link.active {
  color: var(--c-primary-dark);
  font-weight: 600;
  /* 背景高亮改由滑动药丸 .nav-pill 承担，这里不再单独着色，避免双层背景 */
}

/* 带未读红点的导航项：文字 + 红点 */
.nav-link--badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.nav-badge {
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--c-danger);
  color: #fff;
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1;
  display: inline-grid;
  place-items: center;
}

/* 用户区 */
.user-area {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}

.user-chip {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 3px 10px 3px 3px;
  border-radius: 999px;
  background: var(--c-surface-2);
  border: 1px solid var(--c-border);
  max-width: 160px;
  color: inherit;
  transition: all var(--transition);
}

.user-chip:hover {
  border-color: var(--c-primary-soft);
  background: var(--c-primary-light);
}

.avatar {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 12px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(135deg, #818cf8, #4f46e5);
  flex: none;
  overflow: hidden;
}

.avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.username {
  font-size: 13px;
  color: var(--c-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ---------------- 移动端汉堡按钮（桌面端隐藏） ---------------- */
.mobile-toggle {
  display: none;
  position: relative;
  width: 38px;
  height: 38px;
  flex: none;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface);
  cursor: pointer;
  place-items: center;
}

.bars {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.bars i {
  width: 18px;
  height: 2px;
  border-radius: 2px;
  background: var(--c-text);
  transition: transform 0.2s ease, opacity 0.2s ease;
}

/* 展开时三横线变 ✕ */
.bars.open i:nth-child(1) {
  transform: translateY(6px) rotate(45deg);
}
.bars.open i:nth-child(2) {
  opacity: 0;
}
.bars.open i:nth-child(3) {
  transform: translateY(-6px) rotate(-45deg);
}

/* 汉堡按钮上的汇总红点（留言 + 私信有任一未读时显示） */
.toggle-dot {
  position: absolute;
  top: 7px;
  right: 7px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--c-danger);
  box-shadow: 0 0 0 2px var(--c-surface);
}

/* ---------------- 抽屉菜单 ---------------- */
.mobile-drawer {
  position: fixed;
  inset: var(--header-height) 0 0 0;
  z-index: 99;
  background: rgba(15, 23, 42, 0.32);
}

.drawer-panel {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 12px;
  background: var(--c-surface);
  border-bottom: 1px solid var(--c-border);
  box-shadow: 0 12px 24px rgba(15, 23, 42, 0.12);
}

.drawer-link {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  border-radius: var(--radius-sm);
  font-size: 14.5px;
  color: var(--c-text);
  transition: background var(--transition);
}

.drawer-link:hover {
  background: var(--c-surface-2);
}

.drawer-link.active {
  background: var(--c-primary-light);
  color: var(--c-primary-dark);
  font-weight: 600;
}

.drawer-link--cta {
  color: var(--c-primary-dark);
  font-weight: 600;
  background: var(--c-primary-soft);
}

.drawer-link--danger {
  color: var(--c-danger);
  border: none;
  background: none;
  width: 100%;
  text-align: left;
  cursor: pointer;
  font: inherit;
  font-size: 14.5px;
}

.avatar--drawer {
  width: 22px;
  height: 22px;
  font-size: 10.5px;
}

/* 抽屉展开/收起动画 */
.drawer-enter-active,
.drawer-leave-active {
  transition: opacity 0.18s ease;
}
.drawer-enter-active .drawer-panel,
.drawer-leave-active .drawer-panel {
  transition: transform 0.18s ease;
}
.drawer-enter-from,
.drawer-leave-to {
  opacity: 0;
}
.drawer-enter-from .drawer-panel,
.drawer-leave-to .drawer-panel {
  transform: translateY(-8px);
}

/* ---------------- 响应式断点 ---------------- */
/* ≤860px：桌面导航整体收起，换汉堡菜单 */
@media (max-width: 860px) {
  .nav,
  .user-area {
    display: none;
  }

  .mobile-toggle {
    display: grid;
    margin-left: auto;
  }

  .brand-text small {
    display: none;
  }
}

/* ≤480px：进一步收紧品牌区宽度 */
@media (max-width: 480px) {
  .header-inner {
    gap: 10px;
  }

  .brand-text strong {
    font-size: 15px;
  }
}
</style>
