<script setup>
/**
 * 全局滚动进度条（src/components/ScrollProgress.vue）
 * ------------------------------------------------------------
 * 固定于浏览器最顶部的一条细线，横向缩放比例 = 页面滚动占比。
 * 技术要点：
 *   1. 用 transform: scaleX(0~1) 而不是 width: 百分比，
 *      避免重排（reflow），只在合成层做变换，滚动时不掉帧；
 *   2. 分母用 scrollHeight - clientHeight，防止内容不足一屏时分母为 0；
 *   3. 路由切换时 Vue Router 的 scrollBehavior 会把 scrollTop 归零，
 *      但当前已在顶部时不会触发 scroll 事件，进度条会残留上一次的值，
 *      所以 watch route.fullPath 主动归零，保证新页面从 0 开始；
 *   4. pointer-events: none 避免遮挡顶部元素的点击；
 *   5. passive: true 让浏览器把 scroll 事件放到合成线程，不阻塞滚动。
 */
import { ref, onMounted, onUnmounted, watch } from 'vue';
import { useRoute } from 'vue-router';

const progress = ref(0);
const route = useRoute();

function update() {
  const doc = document.documentElement;
  const scrollable = doc.scrollHeight - doc.clientHeight;
  progress.value =
    scrollable > 0 ? Math.min(1, Math.max(0, doc.scrollTop / scrollable)) : 0;
}

// 路由切换：新页面从 0 开始，与 scrollBehavior 的 scrollTo(0) 保持一致
watch(
  () => route.fullPath,
  () => {
    progress.value = 0;
  }
);

onMounted(() => {
  update();
  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update, { passive: true });
});

onUnmounted(() => {
  window.removeEventListener('scroll', update);
  window.removeEventListener('resize', update);
});
</script>

<template>
  <!--
    进度线固定在 viewport 顶部（top: 0），高度 3px，
    transform-origin 在左侧，scaleX(0) 时整条收起，
    scaleX(1) 时铺满整屏，视觉上就是「从左到右逐渐画出来」。
  -->
  <div
    class="scroll-progress"
    :style="{ transform: `scaleX(${progress})` }"
    aria-hidden="true"
  ></div>
</template>

<style scoped>
.scroll-progress {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  /* 主色渐变，与品牌按钮（linear-gradient(135deg, var(--c-primary), #3a3e45)）呼应 */
  background: linear-gradient(90deg, var(--c-primary), #3a3e45);
  transform: scaleX(0);
  transform-origin: 0 50%;
  /* 高于 AppHeader（z-index: 100），保证进度线盖在导航栏上方 */
  z-index: 10001;
  pointer-events: none;
  will-change: transform;
}
</style>
