<script setup>
/**
 * 全局提示条（src/components/ToastHost.vue）
 * 固定在右下角，成功/失败/信息三种颜色，2~3 秒自动消失。
 */
import { toast } from '@/stores/toast';

const ICONS = {
  success: '✓',
  error: '!',
  info: 'i',
};
</script>

<template>
  <div class="toast-host">
    <transition-group name="toast">
      <div
        v-for="item in toast.state.items"
        :key="item.id"
        class="toast"
        :class="`toast--${item.type}`"
        role="status"
      >
        <span class="toast-icon">{{ ICONS[item.type] || 'i' }}</span>
        <span class="toast-text">{{ item.message }}</span>
        <button class="toast-close" type="button" @click="toast.dismiss(item.id)">×</button>
      </div>
    </transition-group>
  </div>
</template>

<style scoped>
.toast-host {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 2000;
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: min(360px, calc(100vw - 32px));
}

.toast {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border-radius: var(--radius);
  background: #1f2437;
  color: #fff;
  font-size: 13.5px;
  line-height: 1.5;
  box-shadow: var(--shadow-lg);
}

.toast--success {
  background: #0f766e;
}

.toast--error {
  background: #be123c;
}

.toast--info {
  background: #334155;
}

.toast-icon {
  flex: none;
  width: 18px;
  height: 18px;
  margin-top: 1px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.22);
  font-size: 12px;
  font-weight: 700;
  display: grid;
  place-items: center;
}

.toast-text {
  flex: 1;
  word-break: break-word;
}

.toast-close {
  flex: none;
  border: none;
  background: none;
  color: rgba(255, 255, 255, 0.7);
  font-size: 16px;
  line-height: 1;
  padding: 0;
}

.toast-close:hover {
  color: #fff;
}

/* 进出场动画 */
.toast-enter-active,
.toast-leave-active {
  transition: all 0.24s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateX(20px) scale(0.97);
}
</style>
