<script setup>
/**
 * 消息提醒中心（src/views/NotificationCenterView.vue）
 * ------------------------------------------------------------
 * 把原来的「我的留言」（提示词评论 / 回复）和社区提醒（话题回复 / 评论回复）
 * 合并为一个入口，并在页面里按来源分类筛选：
 *   · 全部
 *   · 提示词留言（别人评论我的提示词 / 回复我的评论）
 *   · 社区回复（别人回复我的话题 / 回复我的评论）
 *
 * 数据来源：
 *   GET /api/me/comments        提示词留言（打开即标记已读）
 *   GET /api/community/notifications  社区提醒（打开即标记已读）
 * 打开后同步刷新顶栏红点。
 */
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { commentApi, communityApi } from '@/api';
import { authStore } from '@/stores/auth';
import { messageStore } from '@/stores/message';
import { formatFromNow } from '@/utils/format';

const route = useRoute();
const router = useRouter();

const TABS = [
  { key: 'all', label: '全部' },
  { key: 'prompt', label: '提示词留言' },
  { key: 'community', label: '社区回复' },
];

const initialTab = ['all', 'prompt', 'community'].includes(route.query.tab)
  ? route.query.tab
  : 'all';
const activeTab = ref(initialTab);

const items = ref([]);
const loading = ref(false);
const errorMessage = ref('');

const avatarText = (name) => (name || '?').charAt(0).toUpperCase();

const promptCount = computed(() => items.value.filter((i) => i.kind === 'prompt').length);
const communityCount = computed(() => items.value.filter((i) => i.kind === 'community').length);

const filteredItems = computed(() => {
  if (activeTab.value === 'all') return items.value;
  return items.value.filter((i) => i.kind === activeTab.value);
});

function tabCount(key) {
  if (key === 'prompt') return promptCount.value;
  if (key === 'community') return communityCount.value;
  return items.value.length;
}

function switchTab(key) {
  if (activeTab.value === key) return;
  activeTab.value = key;
  const query = { ...route.query };
  if (key === 'all') delete query.tab;
  else query.tab = key;
  router.replace({ name: 'notifications', query });
}

/** 把时间字符串统一成可比较的值（后端格式 YYYY-MM-DD HH:mm:ss） */
function timeValue(value) {
  if (!value) return 0;
  const time = new Date(String(value).replace(' ', 'T')).getTime();
  return Number.isNaN(time) ? 0 : time;
}

async function fetchAll() {
  loading.value = true;
  errorMessage.value = '';

  try {
    const myId = authStore.state.user?.id;
    const [commentRes, communityRes] = await Promise.all([
      commentApi.received({ page: 1, pageSize: 50 }),
      communityApi.notifications(),
    ]);

    // 提示词留言：只保留别人发给我的（评论我的提示词 / 回复我的评论），自己的评论不算提醒
    const promptItems = (commentRes.data?.list || [])
      .filter((item) => Number(item.user_id) !== Number(myId))
      .map((item) => ({
        kind: 'prompt',
        key: `prompt-${item.id}`,
        actor_name: item.author_name,
        actor_avatar_url: item.author_avatar_url || null,
        action: item.parent_id ? '回复了你的评论' : '评论了你的提示词',
        content: item.content || '',
        target_title: item.prompt_title || '',
        targetLabel: '提示词',
        create_time: item.create_time,
        to: { name: 'prompt-detail', params: { id: item.prompt_id } },
      }));

    // 社区提醒：话题回复 / 评论被回复
    const communityItems = (communityRes.data?.list || []).map((item) => ({
      kind: 'community',
      key: `community-${item.id}`,
      actor_name: item.actor_name,
      actor_avatar_url: item.actor_avatar_url || null,
      action: item.type === 'reply_reply' ? '回复了你的评论' : '回复了你的话题',
      content: item.content || '',
      target_title: item.topic_title || '（话题已删除）',
      targetLabel: '话题',
      create_time: item.create_time,
      to: { name: 'community-detail', params: { id: item.topic_id } },
    }));

    items.value = [...promptItems, ...communityItems].sort(
      (a, b) => timeValue(b.create_time) - timeValue(a.create_time)
    );

    // 两个接口都会把未读标记为已读，立即刷新顶栏红点
    messageStore.refreshCommentUnread();
    messageStore.refreshCommunityUnread();
  } catch (error) {
    errorMessage.value = error.message;
    items.value = [];
  } finally {
    loading.value = false;
  }
}

onMounted(fetchAll);
</script>

<template>
  <div class="page">
    <div class="container narrow">
      <div class="page-head">
        <h1 class="page-title">消息提醒</h1>
      </div>

      <!-- 来源分类标签：提示词留言 / 社区回复 -->
      <nav class="tab-bar" aria-label="消息来源筛选">
        <button
          v-for="tab in TABS"
          :key="tab.key"
          class="tab-pill"
          :class="{ 'is-active': activeTab === tab.key }"
          type="button"
          :aria-pressed="activeTab === tab.key"
          @click="switchTab(tab.key)"
        >
          {{ tab.label }}
          <span class="tab-count">{{ tabCount(tab.key) }}</span>
        </button>
      </nav>

      <!-- 加载骨架 -->
      <div v-if="loading" class="notif-list">
        <div v-for="n in 4" :key="n" class="card skeleton-card">
          <div class="skeleton" style="width: 40%; height: 14px"></div>
          <div class="skeleton" style="width: 80%; height: 18px"></div>
          <div class="skeleton" style="width: 55%; height: 12px"></div>
        </div>
      </div>

      <!-- 错误态 -->
      <div v-else-if="errorMessage" class="card error-card">
        <p class="error-title">消息加载失败</p>
        <p class="error-desc">{{ errorMessage }}</p>
        <button class="btn btn-ghost btn-sm" type="button" @click="fetchAll">重新加载</button>
      </div>

      <!-- 消息列表 -->
      <div v-else-if="filteredItems.length > 0" class="notif-list">
        <router-link
          v-for="item in filteredItems"
          :key="item.key"
          :to="item.to"
          class="notif-card"
        >
          <span class="notif-avatar">
            <img
              v-if="item.actor_avatar_url"
              class="avatar-img"
              :src="item.actor_avatar_url"
              :alt="item.actor_name"
            />
            <template v-else>{{ avatarText(item.actor_name) }}</template>
          </span>

          <div class="notif-main">
            <p class="notif-line">
              <strong class="notif-actor">{{ item.actor_name }}</strong>
              <span class="notif-action">{{ item.action }}</span>
              <span class="kind-tag" :class="`kind-tag--${item.kind}`">
                {{ item.kind === 'prompt' ? '提示词留言' : '社区回复' }}
              </span>
            </p>
            <p v-if="item.content" class="notif-content">{{ item.content }}</p>
            <div class="notif-foot">
              <span class="notif-target">
                {{ item.targetLabel }}：{{ item.target_title || '（内容已删除）' }}
              </span>
              <span class="notif-time" :title="item.create_time">
                {{ formatFromNow(item.create_time) }}
              </span>
            </div>
          </div>

          <span class="notif-go" aria-hidden="true">→</span>
        </router-link>
      </div>

      <!-- 空状态 -->
      <div v-else class="card empty">
        <div class="empty-icon">◇</div>
        <p class="empty-title">
          {{
            activeTab === 'prompt'
              ? '还没有提示词留言'
              : activeTab === 'community'
                ? '还没有社区回复'
                : '还没有消息提醒'
          }}
        </p>
        <p class="hint">
          {{
            activeTab === 'prompt'
              ? '别人评论你发布的提示词，或回复你的评论时，会在这里提醒你'
              : activeTab === 'community'
                ? '别人回复你发布的话题，或回复你的评论时，会在这里提醒你'
                : '提示词留言和社区回复都会汇总在这里，按上方分类查看'
          }}
        </p>
        <div class="empty-actions">
          <router-link v-if="activeTab === 'community'" :to="{ name: 'community' }" class="btn btn-primary btn-sm">
            去社区看看
          </router-link>
          <router-link v-else to="/" class="btn btn-primary btn-sm">去提示词广场</router-link>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.narrow {
  max-width: 820px;
}

.page-head {
  padding: 26px 0 14px;
}

.page-title {
  margin: 0;
  font-size: 26px;
  font-weight: 750;
  letter-spacing: -0.4px;
}

/* ---------------- 来源分类标签 ---------------- */
.tab-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.tab-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  background: var(--c-surface);
  color: var(--c-text-2);
  font-family: inherit;
  font-size: 13px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.2s ease;
}

.tab-pill:hover {
  color: var(--c-primary-dark);
  border-color: var(--c-primary-soft);
  background: var(--c-primary-light);
}

.tab-pill.is-active {
  background: var(--c-primary);
  border-color: var(--c-primary);
  color: #fff;
  font-weight: 600;
  box-shadow: 0 4px 12px rgba(79, 70, 229, 0.24);
}

.tab-count {
  font-size: 11px;
  opacity: 0.7;
  font-variant-numeric: tabular-nums;
}

.tab-pill.is-active .tab-count {
  opacity: 0.9;
}

/* ---------------- 消息卡片 ---------------- */
.notif-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.notif-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 16px 18px;
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  color: inherit;
  transition: transform 0.22s ease, box-shadow 0.22s ease, border-color 0.22s ease;
}

.notif-card:hover {
  transform: translateY(-2px);
  border-color: var(--c-primary-soft);
  box-shadow: 0 10px 24px rgba(24, 30, 55, 0.08);
}

.notif-avatar {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  flex: none;
  overflow: hidden;
  font-size: 14px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(135deg, #a5b4fc, #6366f1);
}

.avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.notif-main {
  flex: 1;
  min-width: 0;
}

.notif-line {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 13.5px;
  color: var(--c-text-2);
}

.notif-actor {
  color: var(--c-text);
  font-weight: 650;
}

.notif-action {
  color: var(--c-text-2);
}

/* 来源小标签：提示词留言（蓝）/ 社区回复（青） */
.kind-tag {
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.6;
}

.kind-tag--prompt {
  background: var(--c-primary-light);
  color: var(--c-primary-dark);
}

.kind-tag--community {
  background: #e8f5f3;
  color: #0f766e;
}

.notif-content {
  margin: 6px 0 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--c-surface-2);
  border: 1px solid var(--c-border);
  font-size: 13px;
  line-height: 1.6;
  color: var(--c-text);
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.notif-foot {
  margin-top: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--c-text-3);
}

.notif-target {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notif-time {
  white-space: nowrap;
  flex: none;
}

.notif-go {
  align-self: center;
  color: var(--c-text-3);
  font-size: 14px;
  flex: none;
}

.skeleton-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 20px;
  min-height: 96px;
}

.error-card {
  padding: 28px;
  text-align: center;
  border-color: #fecdd3;
  background: #fff5f6;
}

.error-title {
  font-weight: 700;
  color: #9f1239;
}

.error-desc {
  margin: 6px 0 14px;
  font-size: 13px;
  color: var(--c-text-2);
}

.empty-actions {
  margin-top: 16px;
  display: flex;
  justify-content: center;
}

@media (max-width: 640px) {
  .page-title {
    font-size: 22px;
  }
}
</style>
