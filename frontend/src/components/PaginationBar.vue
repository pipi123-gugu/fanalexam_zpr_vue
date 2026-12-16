<script setup>
/**
 * 分页条（src/components/PaginationBar.vue）
 * ------------------------------------------------------------
 * 只负责渲染页码并抛出事件，数据请求由父页面处理。
 * 页码最多显示 7 个（含首尾与省略号），避免页数多时把页面撑开。
 */
import { computed } from 'vue';

const props = defineProps({
  page: { type: Number, default: 1 },
  totalPages: { type: Number, default: 1 },
  total: { type: Number, default: 0 },
});

const emit = defineEmits(['update:page']);

/** 生成页码数组，元素是数字或 '...' */
const pageItems = computed(() => {
  const total = props.totalPages;
  const current = props.page;

  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  // 当前页靠近开头：1 2 3 4 5 ... last
  if (current <= 4) {
    return [1, 2, 3, 4, 5, '...', total];
  }
  // 当前页靠近结尾：1 ... last-4 ... last
  if (current >= total - 3) {
    return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
  }
  // 中间：1 ... c-1 c c+1 ... last
  return [1, '...', current - 1, current, current + 1, '...', total];
});

function go(target) {
  if (typeof target !== 'number') return;
  if (target < 1 || target > props.totalPages || target === props.page) return;
  emit('update:page', target);
}
</script>

<template>
  <nav v-if="totalPages > 1" class="pager" aria-label="分页导航">
    <button class="pager-btn" type="button" :disabled="page <= 1" @click="go(page - 1)">
      上一页
    </button>

    <div class="pager-pages">
      <template v-for="(item, index) in pageItems" :key="`${item}-${index}`">
        <span v-if="item === '...'" class="pager-ellipsis">…</span>
        <button
          v-else
          class="pager-num"
          :class="{ active: item === page }"
          type="button"
          @click="go(item)"
        >
          {{ item }}
        </button>
      </template>
    </div>

    <button
      class="pager-btn"
      type="button"
      :disabled="page >= totalPages"
      @click="go(page + 1)"
    >
      下一页
    </button>

    <span class="pager-total">共 {{ total }} 条</span>
  </nav>
</template>

<style scoped>
.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 28px;
}

.pager-btn {
  height: 34px;
  padding: 0 14px;
  border: 1px solid var(--c-border-strong);
  border-radius: var(--radius-sm);
  background: var(--c-surface);
  color: var(--c-text-2);
  font-size: 13px;
  transition: all var(--transition);
}

.pager-btn:hover:not(:disabled) {
  color: var(--c-primary);
  border-color: var(--c-primary-soft);
  background: var(--c-primary-light);
}

.pager-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.pager-pages {
  display: flex;
  align-items: center;
  gap: 4px;
}

.pager-num {
  min-width: 34px;
  height: 34px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--c-text-2);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  transition: all var(--transition);
}

.pager-num:hover {
  background: var(--c-primary-light);
  color: var(--c-primary-dark);
}

.pager-num.active {
  background: var(--c-primary);
  color: #fff;
  font-weight: 600;
  box-shadow: 0 3px 10px rgba(79, 70, 229, 0.28);
}

.pager-ellipsis {
  color: var(--c-text-3);
  padding: 0 2px;
}

.pager-total {
  margin-left: 6px;
  font-size: 12.5px;
  color: var(--c-text-3);
}

@media (max-width: 720px) {
  .pager-total {
    width: 100%;
    text-align: center;
  }
}
</style>
