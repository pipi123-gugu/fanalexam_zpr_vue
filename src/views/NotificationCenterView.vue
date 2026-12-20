<script setup>
/**
 * 消息提醒中心（src/views/NotificationCenterView.vue）
 * ------------------------------------------------------------
 * 汇总提示词留言与社区回复，按来源分类筛选：
 *   · 全部
 *   · 提示词留言（别人评论我的提示词 / 回复我的评论）
 *   · 社区回复（别人回复我的话题 / 回复我的评论）
 *   · 管理员通知（管理员发布的全体通知）
 *
 * 数据来源：
 *   GET /api/me/comments              提示词留言（打开即标记已读）
 *   GET /api/community/notifications  社区回复（打开即标记已读）
 *   GET /api/admin/notifications      管理员通知（打开即标记已读）
 * 打开后同步刷新顶栏红点。
 */
import { ref, reactive, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { commentApi, communityApi, adminApi } from '@/api';
import { authStore } from '@/stores/auth';
import { toast } from '@/stores/toast';
import { messageStore } from '@/stores/message';
import { formatFromNow } from '@/utils/format';
import ConfirmDialog from '@/components/ConfirmDialog.vue';

const route = useRoute();
const router = useRouter();

const TABS = [
  { key: 'all', label: '全部' },
  { key: 'prompt', label: '提示词留言' },
  { key: 'community', label: '社区回复' },
  { key: 'admin', label: '管理员通知' },
];

const initialTab = ['all', 'prompt', 'community', 'admin'].includes(route.query.tab)
  ? route.query.tab
  : 'all';
const activeTab = ref(initialTab);

const items = ref([]);
const loading = ref(false);
const errorMessage = ref('');

const avatarText = (name) => (name || '?').charAt(0).toUpperCase();

const promptCount = computed(() => items.value.filter((i) => i.kind === 'prompt').length);
const communityCount = computed(() => items.value.filter((i) => i.kind === 'community').length);
const adminCount = computed(() => items.value.filter((i) => i.kind === 'admin').length);

/** 管理员（demo）：可发布全员通知 */
const isAdmin = computed(() => authStore.state.user?.username === 'demo');
const publishOpen = ref(false);
const publishForm = reactive({ title: '', content: '' });
const publishing = ref(false);

const filteredItems = computed(() => {
  if (activeTab.value === 'all') return items.value;
  return items.value.filter((i) => i.kind === activeTab.value);
});

function tabCount(key) {
  if (key === 'prompt') return promptCount.value;
  if (key === 'community') return communityCount.value;
  if (key === 'admin') return adminCount.value;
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
    const [commentRes, communityRes, adminRes] = await Promise.all([
      commentApi.received({ page: 1, pageSize: 50 }),
      communityApi.notifications(),
      adminApi.list(),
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

    // 社区提醒：话题回复 / 评论被回复 / 分区解散
    const communityItems = (communityRes.data?.list || []).map((item) => {
      const isDissolved = item.type === 'section_deleted';
      return {
        kind: 'community',
        key: `community-${item.id}`,
        actor_name: item.actor_name,
        actor_avatar_url: item.actor_avatar_url || null,
        action: isDissolved
          ? '解散了你加入的社区'
          : item.type === 'reply_reply'
            ? '回复了你的评论'
            : '回复了你的话题',
        content: item.content || '',
        target_title: isDissolved
          ? item.section_name || '（社区已解散）'
          : item.topic_title || '（话题已删除）',
        targetLabel: isDissolved ? '社区' : '话题',
        create_time: item.create_time,
        to: isDissolved
          ? { name: 'community-sections' }
          : { name: 'community-detail', params: { id: item.topic_id } },
      };
    });

    // 管理员通知：全员广播
    const adminItems = (adminRes.data?.list || []).map((item) => ({
      kind: 'admin',
      key: `admin-${item.id}`,
      id: item.id,
      actor_name: item.sender_name || '管理员',
      actor_avatar_url: null,
      action: '发布了管理员通知',
      content: item.content || '',
      target_title: item.title || '',
      targetLabel: '通知',
      create_time: item.create_time,
      to: null,
    }));

    items.value = [...promptItems, ...communityItems, ...adminItems].sort(
      (a, b) => timeValue(b.create_time) - timeValue(a.create_time)
    );

    // 三个接口都会把未读标记为已读，立即刷新顶栏红点
    messageStore.refreshCommentUnread();
    messageStore.refreshCommunityUnread();
    messageStore.refreshAdminUnread();
  } catch (error) {
    errorMessage.value = error.message;
    items.value = [];
  } finally {
    loading.value = false;
  }
}

/** 管理员：发布 / 编辑全员通知；editingId 非空表示正在编辑该条 */
const editingId = ref(null);

/** 头部按钮：收起时退出编辑态 */
function togglePublish() {
  publishOpen.value = !publishOpen.value;
  if (!publishOpen.value) cancelEdit();
}

/** 打开编辑：把该条内容填进表单 */
function startEdit(item) {
  editingId.value = item.id;
  publishForm.title = item.target_title || '';
  publishForm.content = item.content || '';
  publishOpen.value = true;
}

/** 取消编辑，回到发布模式 */
function cancelEdit() {
  editingId.value = null;
  publishForm.title = '';
  publishForm.content = '';
}

/** 管理员：删除确认弹窗 */
const deleteState = reactive({ visible: false, item: null });
const deleting = ref(false);

function askDelete(item) {
  deleteState.item = item;
  deleteState.visible = true;
}

/** 发布框：Enter 发送，Shift + Enter 换行；中文输入法选字中的回车不发送 */
function onPublishKeydown(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  publishNotice();
}

/** 管理员：发布或保存全员通知（按 editingId 区分模式） */
async function publishNotice() {
  if (publishing.value) return;
  const title = publishForm.title.trim();
  const content = publishForm.content.trim();
  if (!title) {
    toast.error('请填写通知标题');
    return;
  }
  if (!content) {
    toast.error('请填写通知内容');
    return;
  }
  publishing.value = true;
  try {
    if (editingId.value) {
      await adminApi.update(editingId.value, { title, content });
      toast.success('通知已更新');
    } else {
      await adminApi.publish({ title, content });
      toast.success('通知已发布给全体用户');
    }
    cancelEdit();
    publishOpen.value = false;
    await fetchAll();
  } catch (error) {
    toast.error(error.message);
  } finally {
    publishing.value = false;
  }
}

/** 管理员：确认删除全员通知 */
async function confirmDelete() {
  if (!deleteState.item || deleting.value) return;
  deleting.value = true;
  try {
    await adminApi.remove(deleteState.item.id);
    // 若正在编辑的就是这条，退出编辑态
    if (editingId.value === deleteState.item.id) cancelEdit();
    toast.success('通知已删除');
    deleteState.visible = false;
    deleteState.item = null;
    await fetchAll();
  } catch (error) {
    toast.error(error.message);
  } finally {
    deleting.value = false;
  }
}

onMounted(fetchAll);
</script>

<template>
  <div class="page">
    <div class="container narrow">
      <div class="page-head">
        <h1 class="page-title">消息提醒</h1>
        <button
          v-if="isAdmin"
          class="btn btn-primary btn-sm"
          type="button"
          @click="togglePublish"
        >
          {{ publishOpen ? '收起发布框' : '＋ 发布管理员通知' }}
        </button>
      </div>

      <!-- 管理员发布 / 编辑全员通知（仅 demo） -->
      <section v-if="isAdmin && publishOpen" class="card publish-form">
        <p class="publish-mode-tag">
          {{ editingId ? '正在编辑一条已有通知' : '新通知将推送给全体用户' }}
          <button
            v-if="editingId"
            class="btn btn-ghost btn-sm"
            type="button"
            @click="cancelEdit(); publishOpen = false"
          >
            退出编辑
          </button>
        </p>
        <div class="field">
          <label class="label">通知标题</label>
          <input
            v-model="publishForm.title"
            class="input"
            type="text"
            maxlength="100"
            placeholder="例如：本周社区活动安排"
            @keydown="onPublishKeydown"
          />
        </div>
        <div class="field">
          <label class="label">通知内容</label>
          <textarea
            v-model="publishForm.content"
            class="textarea"
            rows="4"
            maxlength="1000"
            placeholder="填写要通知全体同学的内容…（Enter 发送，Shift + Enter 换行）"
            @keydown="onPublishKeydown"
          ></textarea>
        </div>
        <div class="publish-actions">
          <button
            class="btn btn-primary btn-sm"
            type="button"
            :disabled="publishing"
            @click="publishNotice"
          >
            <span v-if="publishing" class="spinner spinner--sm"></span>
            {{ publishing ? (editingId ? '保存中…' : '发布中…') : (editingId ? '保存修改' : '发布给全体用户') }}
          </button>
        </div>
      </section>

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
        <component
          :is="item.to ? 'router-link' : 'div'"
          v-for="item in filteredItems"
          :key="item.key"
          :to="item.to"
          class="notif-card"
          :class="{ 'notif-card--static': !item.to }"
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
                {{ item.kind === 'prompt' ? '提示词留言' : item.kind === 'admin' ? '管理员通知' : '社区回复' }}
              </span>
            </p>
            <p v-if="item.content" class="notif-content">{{ item.content }}</p>
            <div class="notif-foot">
              <span class="notif-target">
                {{ item.targetLabel }}：{{ item.target_title || '（内容已删除）' }}
              </span>
              <span class="notif-foot-right">
                <!-- 管理员：可编辑 / 删除自己发布的通知 -->
                <span v-if="isAdmin && item.kind === 'admin'" class="admin-actions">
                  <button
                    class="admin-action-btn"
                    type="button"
                    title="编辑这条通知"
                    @click="startEdit(item)"
                  >
                    编辑
                  </button>
                  <span class="admin-action-divider" aria-hidden="true">·</span>
                  <button
                    class="admin-action-btn admin-action-btn--danger"
                    type="button"
                    title="删除这条通知"
                    @click="askDelete(item)"
                  >
                    删除
                  </button>
                </span>
                <span class="notif-time" :title="item.create_time">
                  {{ formatFromNow(item.create_time) }}
                </span>
              </span>
            </div>
          </div>

          <span v-if="item.to" class="notif-go" aria-hidden="true">→</span>
        </component>
      </div>

      <!-- 空状态 -->
      <div v-else class="card empty">
        <div class="empty-icon">◇</div>
        <p class="empty-title">
          {{
            activeTab === 'prompt'
              ? '还没有提示词留言'
              :             activeTab === 'community'
                ? '还没有社区回复'
                : activeTab === 'admin'
                  ? '还没有管理员通知'
                  : '还没有消息提醒'
          }}
        </p>
        <p class="hint">
          {{
            activeTab === 'prompt'
              ? '别人评论你发布的提示词，或回复你的评论时，会在这里提醒你'
              : activeTab === 'community'
                ? '别人回复你发布的话题，或回复你的评论时，会在这里提醒你'
                : activeTab === 'admin'
                  ? '管理员发布的全员通知会在这里显示'
                  : '提示词留言、社区回复和管理员通知都会汇总在这里，按上方分类查看'
          }}
        </p>
        <div class="empty-actions">
          <router-link v-if="activeTab === 'community'" :to="{ name: 'community' }" class="btn btn-primary btn-sm">
            去社区看看
          </router-link>
          <router-link v-else to="/" class="btn btn-primary btn-sm">去提示词广场</router-link>
        </div>
      </div>

      <!-- 管理员删除通知：二次确认 -->
      <ConfirmDialog
        v-model="deleteState.visible"
        title="删除这条管理员通知？"
        :message="`「${deleteState.item?.target_title || ''}」将从所有用户的通知列表中移除，且不可恢复。`"
        confirm-text="确认删除"
        :loading="deleting"
        @confirm="confirmDelete"
      />
    </div>
  </div>
</template>

<style scoped>
.narrow {
  max-width: 820px;
}

.page-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  padding: 10px 0 8px;
  margin-bottom: 8px;
}

/* 管理员发布通知表单 */
.publish-form {
  padding: 18px 20px;
  margin-bottom: 14px;
}

.publish-mode-tag {
  margin: 0 0 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 12.5px;
  color: var(--c-text-3);
}

.publish-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--c-border);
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
  color: var(--c-accent);
  border-color: var(--c-accent);
  background: var(--c-accent-soft);
}

.tab-pill.is-active {
  background: var(--c-primary);
  border-color: var(--c-primary);
  color: #fff;
  font-weight: 600;
  box-shadow: 0 4px 12px rgba(36, 40, 48, 0.24);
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
  border-color: var(--c-accent);
  box-shadow: 0 10px 24px rgba(36, 40, 48, 0.08);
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
  background: linear-gradient(135deg, #3a3e45, #3a3e45);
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
  background: var(--c-accent-soft);
  color: var(--c-accent);
}

.kind-tag--community {
  background: #e9efe8;
  color: #4a6b52;
}

.kind-tag--admin {
  background: #f5efdd;
  color: #96702c;
}

/* 管理员通知无跳转目标，去掉可点击手势 */
.notif-card--static {
  cursor: default;
}

.notif-card--static:hover {
  border-color: var(--c-border);
  box-shadow: none;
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

/* 卡片右下角：管理员操作 + 时间 */
.notif-foot-right {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex: none;
}

/* 管理员：编辑 / 删除自己发布的通知 */
.admin-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.admin-action-btn {
  border: none;
  background: none;
  padding: 2px 4px;
  font-family: inherit;
  font-size: 12px;
  color: var(--c-accent);
  cursor: pointer;
  border-radius: 6px;
  transition: opacity 0.15s ease;
}

.admin-action-btn:hover {
  opacity: 0.7;
  text-decoration: underline;
}

.admin-action-btn--danger {
  color: #a83c2c;
}

.admin-action-divider {
  color: var(--c-text-3);
  font-size: 11px;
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
  border-color: #f0d5d0;
  background: #fbefec;
}

.error-title {
  font-weight: 700;
  color: #8c3324;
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
