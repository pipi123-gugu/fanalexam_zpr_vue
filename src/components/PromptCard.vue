<script setup>
/**
 * 提示词卡片（src/components/PromptCard.vue）
 * ------------------------------------------------------------
 * 列表页复用组件。纯展示，不带任何请求逻辑，点击整卡跳详情。
 */
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { formatFromNow, summarize } from '@/utils/format';

const props = defineProps({
  prompt: { type: Object, required: true },
  // 本人查看自己的列表时显示「编辑 / 删除」快捷操作
  ownerActions: { type: Boolean, default: false },
});

const emit = defineEmits(['delete']);

const router = useRouter();

function goEdit() {
  router.push({ name: 'prompt-edit', params: { id: props.prompt.id } });
}

/**
 * 点作者名进入个人主页。
 * 卡片整体是一个 router-link，内部不能再嵌 <a>，所以用 span + 阻止冒泡实现。
 */
function goAuthor() {
  router.push({ name: 'profile', params: { id: props.prompt.user_id } });
}

/** 摘要：后端已截 120 字，这里再压掉换行，保证卡片高度稳定 */
const summary = computed(() => summarize(props.prompt.summary || '', 110));

/** 正文里是否有变量占位符，有的话在卡片上打个标记，引导用户去详情页体验 */
const hasVariables = computed(() => /\{\{\s*[^{}]+\s*\}\}/.test(props.prompt.summary || ''));
</script>

<template>
  <router-link
    :to="{ name: 'prompt-detail', params: { id: prompt.id } }"
    class="p-card"
    :class="{ 'is-private': !prompt.is_public }"
  >
    <!-- 标签行 -->
    <div class="p-card-tags">
      <span class="tag tag--category">{{ prompt.category }}</span>
      <span class="tag tag--platform">{{ prompt.platform }}</span>
      <span v-if="!prompt.is_public" class="tag tag--private">私有</span>
      <span v-if="hasVariables" class="tag tag--muted">含变量</span>
    </div>

    <!-- 标题 -->
    <h3 class="p-card-title">{{ prompt.title }}</h3>

    <!-- 摘要 -->
    <p class="p-card-summary">{{ summary || '（这条提示词没有正文摘要）' }}</p>

    <!-- 本人操作 -->
    <div v-if="ownerActions" class="p-card-actions">
      <button class="p-action-btn" type="button" @click.prevent.stop="goEdit">编辑</button>
      <button
        class="p-action-btn p-action-btn--danger"
        type="button"
        @click.prevent.stop="emit('delete', prompt)"
      >
        删除
      </button>
    </div>

    <!-- 底部元信息 -->
    <footer class="p-card-foot">
      <span
        class="p-author"
        role="link"
        tabindex="0"
        :title="`查看 ${prompt.author_name} 的主页`"
        @click.prevent.stop="goAuthor"
        @keydown.enter.prevent.stop="goAuthor"
      >
        <span class="p-avatar">
          <img v-if="prompt.author_avatar_url" class="avatar-img" :src="prompt.author_avatar_url" :alt="prompt.author_name" />
          <template v-else>{{ (prompt.author_name || '?').charAt(0).toUpperCase() }}</template>
        </span>
        {{ prompt.author_name }}
      </span>
      <span class="p-meta">
        <span class="p-meta-item" :title="prompt.create_time">
          {{ formatFromNow(prompt.create_time) }}
        </span>
        <span class="p-meta-item">★ {{ prompt.collection_count }}</span>
      </span>
    </footer>
  </router-link>
</template>

<style scoped>
.p-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 20px;
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  color: inherit;
  transition: transform var(--transition), box-shadow var(--transition),
    border-color var(--transition);
}

.p-card:hover {
  transform: translateY(-3px);
  border-color: var(--c-primary-soft);
  box-shadow: 0 12px 28px rgba(24, 30, 55, 0.09);
}

/* 私有卡片左侧加一条琥珀色竖线，扫一眼就能区分 */
.p-card.is-private {
  border-left: 3px solid #fbbf24;
}

.p-card-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.p-card-title {
  font-size: 16px;
  font-weight: 650;
  line-height: 1.4;
  color: var(--c-text);
  /* 最多两行，超出省略，保证卡片高度一致 */
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.p-card-summary {
  font-size: 13px;
  line-height: 1.65;
  color: var(--c-text-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 42px;
}

.p-card-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: -2px;
}

.p-action-btn {
  padding: 3px 10px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  background: var(--c-surface);
  font-size: 12px;
  color: var(--c-text-2);
  cursor: pointer;
  transition: color var(--transition), border-color var(--transition), background var(--transition);
}

.p-action-btn:hover {
  color: var(--c-primary-dark);
  border-color: var(--c-primary-soft);
  background: var(--c-primary-light);
}

.p-action-btn--danger:hover {
  color: #dc2626;
  border-color: rgba(220, 38, 38, 0.35);
  background: rgba(220, 38, 38, 0.06);
}

.p-card-foot {
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px dashed var(--c-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12px;
  color: var(--c-text-3);
}

.p-author {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  cursor: pointer;
  border-radius: 6px;
  transition: color var(--transition);
}

/* 作者名可点，hover 给个视觉反馈 */
.p-author:hover {
  color: var(--c-primary-dark);
  text-decoration: underline;
}

.p-avatar {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 10px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(135deg, #a5b4fc, #6366f1);
  flex: none;
  overflow: hidden;
}

.avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.p-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}

.p-meta-item {
  white-space: nowrap;
}
</style>
