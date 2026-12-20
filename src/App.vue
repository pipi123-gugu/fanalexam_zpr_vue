<script setup>
/**
 * 根组件（src/App.vue）
 * 只做四件事：渲染顶栏、渲染路由页面（带淡入过渡）、渲染全局提示条、
 * 维护「未读私信 + 未读留言」轮询（登录后每 20 秒刷一次顶栏红点）。
 */
import { watch, onMounted, onUnmounted } from 'vue';
import AppHeader from '@/components/AppHeader.vue';
import SiteFooter from '@/components/SiteFooter.vue';
import ScrollProgress from '@/components/ScrollProgress.vue';
import ToastHost from '@/components/ToastHost.vue';
import { authStore } from '@/stores/auth';
import { messageStore } from '@/stores/message';

// 登录态变化时启停轮询：登录后开始，退出后清空红点
watch(
  () => authStore.isLoggedIn.value,
  (loggedIn) => {
    if (loggedIn) messageStore.start();
    else messageStore.reset();
  }
);

onMounted(() => {
  if (authStore.isLoggedIn.value) messageStore.start();
});

onUnmounted(() => messageStore.reset());
</script>

<template>
  <div class="app-shell">
    <!-- 全局滚动进度条：固定于浏览器最顶部，横向缩放 = 页面滚动占比 -->
    <ScrollProgress />
    <AppHeader />

    <main class="app-main">
      <!-- out-in 模式：旧页面先淡出，新页面再淡入，避免两个页面重叠抖动 -->
      <router-view v-slot="{ Component }">
        <transition name="route-fade" mode="out-in">
          <component :is="Component" />
        </transition>
      </router-view>
    </main>

    <!-- 全站页脚：品牌 / 平台导航 / 快捷入口 / 联系我们（联系信息在 SiteFooter.vue 顶部填写） -->
    <SiteFooter />

    <ToastHost />
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  min-height: 100vh;
  flex-direction: column;
}

.app-main {
  flex: 1;
}
</style>
