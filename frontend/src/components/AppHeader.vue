<script setup>
/**
 * 顶部导航（src/components/AppHeader.vue）
 * ------------------------------------------------------------
 * 左侧品牌，中间主导航，右侧操作区。
 *
 * 导航设计说明（答辩可讲）：
 *   之前的「发布提示词」导航、「＋ 新建」按钮、首页大按钮三个入口指向同一个页面，
 *   属于重复入口。现在只保留右侧一个「＋ 发布」按钮，
 *   腾出的位置放真正缺少的个人功能页：我的关注 / 我的收藏 / 我的留言 / 私信。
 *   未登录时这几个页面本来也进不去（后端 requireAuth），所以只给游客显示「提示词广场」。
 *
 * 私信红点读 messageStore.unread，留言红点读 messageStore.commentUnread；
 * 登录后由 App.vue 统一轮询刷新，打开对应页面后后端标记已读、红点消失。
 */
import { computed } from 'vue';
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
const commentBadgeText = computed(() => (messageStore.commentUnread.value > 99 ? '99+' : messageStore.commentUnread.value));

function handleLogout() {
  authStore.clearAuth();
  messageStore.reset();
  toast.success('已退出登录');
  router.push({ name: 'home' });
}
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

      <!-- 主导航 -->
      <nav class="nav">
        <router-link to="/" class="nav-link" :class="{ active: route.name === 'home' }">
          提示词广场
        </router-link>

        <template v-if="authStore.isLoggedIn.value">
          <router-link
            to="/me/following"
            class="nav-link"
            :class="{ active: route.name === 'my-following' }"
          >
            我的关注
          </router-link>
          <router-link
            to="/me/collections"
            class="nav-link"
            :class="{ active: route.name === 'my-collections' }"
          >
            我的收藏
          </router-link>
          <router-link
            to="/me/comments"
            class="nav-link nav-link--badge"
            :class="{ active: route.name === 'my-comments' }"
          >
            我的留言
            <span v-if="messageStore.commentUnread.value > 0" class="nav-badge">{{ commentBadgeText }}</span>
          </router-link>
          <router-link
            to="/messages"
            class="nav-link nav-link--badge"
            :class="{ active: route.name === 'messages' }"
          >
            私信
            <span v-if="messageStore.unread.value > 0" class="nav-badge">{{ badgeText }}</span>
          </router-link>
        </template>
      </nav>

      <!-- 用户区 -->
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
    </div>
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
  display: flex;
  align-items: center;
  gap: 2px;
  flex: 1;
  min-width: 0;
  margin-left: 4px;
}

.nav-link {
  position: relative;
  padding: 6px 10px;
  border-radius: var(--radius-sm);
  font-size: 13.5px;
  color: var(--c-text-2);
  white-space: nowrap;
  transition: all var(--transition);
}

.nav-link:hover {
  color: var(--c-primary-dark);
  background: var(--c-primary-light);
}

.nav-link.active {
  color: var(--c-primary-dark);
  font-weight: 600;
  background: var(--c-primary-light);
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

/* 小屏：隐藏次要文字，保证不换行 */
@media (max-width: 720px) {
  .brand-text small,
  .username {
    display: none;
  }

  .nav {
    margin-left: 0;
  }

  .nav-link {
    padding: 6px 8px;
    font-size: 13px;
  }
}
</style>
