<script setup>
/**
 * 危险操作确认弹窗（src/components/ConfirmDialog.vue）
 * ------------------------------------------------------------
 * 用法：
 *   <ConfirmDialog
 *     v-model="visible"
 *     title="删除提示词"
 *     message="..."
 *     confirm-text="确认删除"
 *     :loading="deleting"
 *     @confirm="handleDelete"
 *   />
 * 点击遮罩或「取消」关闭；loading 期间禁止关闭，避免重复提交。
 */
defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: '确认操作' },
  message: { type: String, default: '' },
  confirmText: { type: String, default: '确认' },
  loading: { type: Boolean, default: false },
});

const emit = defineEmits(['update:modelValue', 'confirm']);

function close() {
  emit('update:modelValue', false);
}
</script>

<template>
  <Teleport to="body">
    <transition name="fade">
      <div v-if="modelValue" class="cd-mask" @click.self="!loading && close()">
        <div class="cd-dialog" role="alertdialog" aria-modal="true">
          <h3 class="cd-title">{{ title }}</h3>
          <p class="cd-message">{{ message }}</p>
          <div class="cd-actions">
            <button class="btn btn-ghost" type="button" :disabled="loading" @click="close">
              取消
            </button>
            <button class="btn btn-danger" type="button" :disabled="loading" @click="emit('confirm')">
              <span v-if="loading" class="spinner spinner--sm"></span>
              {{ loading ? '处理中…' : confirmText }}
            </button>
          </div>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<style scoped>
.cd-mask {
  position: fixed;
  inset: 0;
  z-index: 1600;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(30, 34, 42, 0.42);
  backdrop-filter: blur(3px);
}

.cd-dialog {
  width: min(420px, 100%);
  padding: 24px 24px 20px;
  background: var(--c-surface);
  border-radius: 16px;
  box-shadow: var(--shadow-lg);
}

.cd-title {
  font-size: 17px;
  font-weight: 700;
  color: var(--c-text);
}

.cd-message {
  margin-top: 10px;
  font-size: 13.5px;
  line-height: 1.75;
  color: var(--c-text-2);
  word-break: break-word;
}

.cd-actions {
  margin-top: 20px;
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
</style>
