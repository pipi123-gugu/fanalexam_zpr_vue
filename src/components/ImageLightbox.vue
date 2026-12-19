<script setup>
/**
 * 图片灯箱（src/components/ImageLightbox.vue）
 * ------------------------------------------------------------
 * 点击缩略图放大查看，支持下载、多图左右切换、键盘/遮罩关闭。
 *
 * 用法：
 *   const lightbox = ref(-1)            // -1 = 关闭，>=0 = 打开且指向 images[index]
 *   const images = computed(() => [...]) // 图片 URL 数组
 *   <img :src="url" @click="lightbox = 0" />
 *   <ImageLightbox v-model="lightbox" :images="images" />
 */
import { computed, watch, onMounted, onBeforeUnmount } from 'vue';

const props = defineProps({
  modelValue: { type: Number, default: -1 },
  images: { type: Array, default: () => [] },
});
const emit = defineEmits(['update:modelValue']);

const open = computed(() => props.modelValue >= 0 && props.modelValue < props.images.length);
const current = computed(() => (open.value ? props.images[props.modelValue] : ''));
const multiple = computed(() => props.images.length > 1);

/** 从 URL 里取一个体面的文件名，取不到就给默认名 */
function fileName(url) {
  try {
    const path = new URL(url, window.location.origin).pathname;
    const name = decodeURIComponent(path.split('/').pop() || '');
    return name && /\.(jpe?g|png)$/i.test(name) ? name : 'image.jpg';
  } catch {
    return 'image.jpg';
  }
}

function close() {
  emit('update:modelValue', -1);
}

function step(delta) {
  if (!open.value || !multiple.value) return;
  const next = (props.modelValue + delta + props.images.length) % props.images.length;
  emit('update:modelValue', next);
}

/**
 * 下载图片：同源直接走 <a download>；跨域（图床/CDN）降级为新窗口打开，
 * 因为浏览器不允许跨域 download 覆盖文件名。
 */
function download() {
  if (!open.value) return;
  const url = current.value;
  let sameOrigin = false;
  try {
    sameOrigin = new URL(url, window.location.origin).origin === window.location.origin;
  } catch {
    sameOrigin = false;
  }
  if (sameOrigin) {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName(url);
    document.body.appendChild(a);
    a.click();
    a.remove();
  } else {
    window.open(url, '_blank', 'noopener');
  }
}

function onKeydown(e) {
  if (!open.value) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    close();
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    step(-1);
  } else if (e.key === 'ArrowRight') {
    e.preventDefault();
    step(1);
  }
}

/** 打开时锁滚动，关闭时恢复 */
watch(open, (val) => {
  document.body.style.overflow = val ? 'hidden' : '';
});

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  document.body.style.overflow = '';
});
</script>

<template>
  <Teleport to="body">
    <transition name="lb-fade">
      <div
        v-if="open"
        class="lb-mask"
        role="dialog"
        aria-modal="true"
        aria-label="图片查看"
        @click.self="close"
      >
        <!-- 顶部工具条 -->
        <div class="lb-toolbar">
          <span class="lb-count">
            {{ multiple ? `${modelValue + 1} / ${images.length}` : fileName(current) }}
          </span>
          <div class="lb-actions">
            <button class="lb-btn" type="button" title="下载图片" aria-label="下载图片" @click="download">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>下载</span>
            </button>
            <button class="lb-btn lb-btn--close" type="button" title="关闭" aria-label="关闭" @click="close">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        <!-- 图片主体 -->
        <div class="lb-stage" @click.self="close">
          <button
            v-if="multiple"
            class="lb-nav lb-nav--prev"
            type="button"
            aria-label="上一张"
            @click="step(-1)"
          >
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>

          <img class="lb-image" :src="current" :alt="fileName(current)" @click.stop />

          <button
            v-if="multiple"
            class="lb-nav lb-nav--next"
            type="button"
            aria-label="下一张"
            @click="step(1)"
          >
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>

        <!-- 底部提示 -->
        <div class="lb-hint">
          <span>{{ fileName(current) }}</span>
          <span v-if="multiple" class="lb-hint-keys">← → 切换 · Esc 关闭</span>
          <span v-else class="lb-hint-keys">Esc 关闭</span>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<style scoped>
.lb-mask {
  position: fixed;
  inset: 0;
  z-index: 1800;
  display: flex;
  flex-direction: column;
  background: rgba(14, 18, 32, 0.9);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
}

.lb-toolbar {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 20px;
  color: rgba(255, 255, 255, 0.92);
}

.lb-count {
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.72);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lb-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.lb-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 8px 12px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.18s ease, border-color 0.18s ease;
}

.lb-btn:hover {
  background: rgba(255, 255, 255, 0.18);
  border-color: rgba(255, 255, 255, 0.32);
}

.lb-btn--close {
  padding: 8px;
}

.lb-stage {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 0 20px;
}

.lb-image {
  max-width: min(1100px, calc(100vw - 140px));
  max-height: calc(100vh - 150px);
  object-fit: contain;
  border-radius: 10px;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.5);
  cursor: default;
  user-select: none;
}

.lb-nav {
  flex: none;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
  cursor: pointer;
  transition: background 0.18s ease, transform 0.18s ease;
}

.lb-nav:hover {
  background: rgba(255, 255, 255, 0.2);
  transform: scale(1.06);
}

.lb-hint {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 16px;
  flex-wrap: wrap;
  padding: 12px 20px 18px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.55);
}

.lb-hint-keys {
  color: rgba(255, 255, 255, 0.4);
}

.lb-fade-enter-active,
.lb-fade-leave-active {
  transition: opacity 0.2s ease;
}

.lb-fade-enter-from,
.lb-fade-leave-to {
  opacity: 0;
}

@media (max-width: 640px) {
  .lb-stage {
    gap: 8px;
    padding: 0 8px;
  }

  .lb-image {
    max-width: calc(100vw - 100px);
    max-height: calc(100vh - 170px);
  }

  .lb-nav {
    width: 36px;
    height: 36px;
  }

  .lb-btn span {
    display: none;
  }

  .lb-btn {
    padding: 8px;
  }
}
</style>
