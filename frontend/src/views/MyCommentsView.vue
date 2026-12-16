<script setup>
/**
 * 我的留言（src/views/MyCommentsView.vue）
 * ------------------------------------------------------------
 * 「我的留言」信息流，数据来自 GET /api/me/comments，包含三类：
 *   A. 我提示词下的评论与回复（收到的留言 + 我自己在下面的回复，带「我」标）
 *   B. 我发在别人提示词下的评论（发出的留言，带「发出」标）
 *   C. 别人对我评论的回复（收到的回复）
 * 顶栏红点只统计「收到的」（A 中别人写的 + C），自己发的不算未读。
 *
 * 每条留言都带提示词标题，点标题可直接回到该提示词详情页继续讨论。
 */
import { ref, nextTick, onMounted } from 'vue';
import PaginationBar from '@/components/PaginationBar.vue';
import { commentApi } from '@/api';
import { formatFromNow } from '@/utils/format';
import { toast } from '@/stores/toast';
import { messageStore } from '@/stores/message';

const PAGE_SIZE = 10;

const list = ref([]);
const total = ref(0);
const totalPages = ref(1);
const page = ref(1);
const loading = ref(true);
const errorMessage = ref('');

// 回复：同一时间只展开一个输入框
const replyTarget = ref(null);
const replyInput = ref('');
const submittingReply = ref(false);

/**
 * 拉取收到的留言
 * @param {number} target 目标页码
 */
async function fetchList(target = 1) {
  loading.value = true;
  errorMessage.value = '';
  try {
    const res = await commentApi.received({ page: target, pageSize: PAGE_SIZE });
    list.value = res.data.list;
    total.value = res.data.total;
    totalPages.value = res.data.totalPages;
    page.value = res.data.page;
    // 后端已把这些留言标记为已读，这里立即刷新顶栏红点，不用等下一轮轮询
    messageStore.refreshCommentUnread();
  } catch (error) {
    errorMessage.value = error.message;
    list.value = [];
  } finally {
    loading.value = false;
  }
}

function handlePageChange(target) {
  fetchList(target);
  window.scrollTo({ top: 160, behavior: 'smooth' });
}

/** 展开 / 收起回复框 */
function toggleReply(item) {
  if (replyTarget.value && replyTarget.value.id === item.id) {
    cancelReply();
    return;
  }
  replyTarget.value = item;
  replyInput.value = '';
}

function cancelReply() {
  replyTarget.value = null;
  replyInput.value = '';
}

/** 回复框出现时自动聚焦 */
function focusReplyBox(el) {
  if (!el) return;
  nextTick(() => el.focus());
}

/**
 * 在这个页面直接回复某条留言
 * 走的还是「在对应提示词下发表评论」的接口，parent_id 传被回复留言的 id
 */
async function handleReply() {
  const target = replyTarget.value;
  if (!target) return;

  const content = replyInput.value.trim();
  if (!content) {
    toast.error('回复内容不能为空');
    return;
  }

  submittingReply.value = true;
  try {
    const res = await commentApi.create(target.prompt_id, content, target.id);
    replyInput.value = '';
    replyTarget.value = null;
    toast.success(res.message || '回复成功');
    // 重新拉一次：最新回复会出现在列表里（自己发的带「我」标）
    await fetchList(page.value);
  } catch (error) {
    toast.error(error.message);
  } finally {
    submittingReply.value = false;
  }
}

/** Enter 发送、Shift + Enter 换行 */
function onReplyKeydown(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  handleReply();
}

onMounted(() => fetchList(1));
</script>

<template>
  <div class="page">
    <div class="container narrow">
      <div class="page-head">
        <div>
          <h1 class="page-title">我的留言</h1>
        </div>
        <router-link to="/" class="btn btn-ghost btn-sm">去广场</router-link>
      </div>

      <div v-if="loading" class="card card--pad loading-card">
        <span class="spinner"></span><span class="muted">正在加载留言…</span>
      </div>

      <div v-else-if="errorMessage" class="card card--pad error-card">
        <p class="error-title">留言加载失败</p>
        <p class="error-desc">{{ errorMessage }}</p>
        <button class="btn btn-ghost btn-sm" type="button" @click="fetchList(page)">重新加载</button>
      </div>

      <div v-else-if="list.length" class="comment-list card">
        <article v-for="item in list" :key="item.id" class="comment-item">
          <header class="item-head">
            <span class="item-avatar">
              <img v-if="item.author_avatar_url" class="avatar-img" :src="item.author_avatar_url" :alt="item.author_name" />
              <template v-else>{{ (item.author_name || '?').charAt(0).toUpperCase() }}</template>
            </span>
            <div class="item-meta">
              <strong>{{ item.author_name }}</strong>
              <span v-if="item.is_sent" class="me-tag me-tag--sent">发出</span>
              <span v-else-if="item.is_mine" class="me-tag">我</span>
              <span v-if="item.parent_author_name" class="reply-to">
                回复 @{{ item.parent_author_name }}
              </span>
              <span class="item-time">{{ formatFromNow(item.create_time) }}</span>
            </div>
            <router-link
              :to="{ name: 'prompt-detail', params: { id: item.prompt_id } }"
              class="item-prompt"
              :title="item.prompt_title"
            >
              评论于 “{{ item.prompt_title }}”
              <span v-if="!item.is_public" class="tag tag--private">私有</span>
            </router-link>
          </header>

          <p class="item-content">{{ item.content }}</p>

          <div class="item-actions">
            <button
              class="reply-btn"
              type="button"
              @click="toggleReply(item)"
            >
              {{ replyTarget && replyTarget.id === item.id ? '取消回复' : '回复' }}
            </button>
          </div>

          <!-- 直接在这里回复，不用跳回详情页 -->
          <div v-if="replyTarget && replyTarget.id === item.id" class="reply-editor">
            <textarea
              :ref="focusReplyBox"
              v-model="replyInput"
              class="textarea reply-textarea"
              maxlength="500"
              :placeholder="`回复 @${item.author_name}…（Enter 发送，Shift + Enter 换行）`"
              @keydown="onReplyKeydown"
            ></textarea>
            <div class="editor-foot">
              <span class="hint">{{ replyInput.length }} / 500</span>
              <div class="reply-actions">
                <button class="btn btn-ghost btn-sm" type="button" @click="cancelReply">取消</button>
                <button
                  class="btn btn-primary btn-sm"
                  type="button"
                  :disabled="submittingReply"
                  @click="handleReply"
                >
                  <span v-if="submittingReply" class="spinner spinner--sm"></span>
                  回复
                </button>
              </div>
            </div>
          </div>
        </article>
      </div>

      <div v-else class="card empty">
        <div class="empty-icon">✎</div>
        <p class="empty-title">还没有留言</p>
        <p class="hint">收到的评论、回复，以及你发出的评论都会显示在这里</p>
        <div class="empty-actions">
          <router-link to="/create" class="btn btn-primary btn-sm">去发布提示词</router-link>
        </div>
      </div>

      <PaginationBar
        v-if="!loading && totalPages > 1"
        :page="page"
        :total-pages="totalPages"
        :total="total"
        @update:page="handlePageChange"
      />
    </div>
  </div>
</template>

<style scoped>
.narrow {
  max-width: 820px;
}

.loading-card {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 40px;
}

.error-card {
  text-align: center;
  padding: 40px 24px;
}

.error-title {
  font-size: 16px;
  font-weight: 700;
  margin-bottom: 6px;
}

.error-desc {
  font-size: 13px;
  color: var(--c-text-2);
  margin-bottom: 16px;
}

.comment-list {
  padding: 4px 0;
}

/* 每条留言之间用细分隔线，比一条条卡片更紧凑 */
.comment-item {
  padding: 16px 22px;
  border-bottom: 1px solid var(--c-border);
}

.comment-item:last-child {
  border-bottom: none;
}

.item-head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.item-avatar {
  width: 30px;
  height: 30px;
  flex: none;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 12.5px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(135deg, #a5b4fc, #6366f1);
  overflow: hidden;
}

.avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.item-meta {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex: none;
}

.item-meta strong {
  font-size: 13.5px;
  font-weight: 650;
}

.item-time {
  font-size: 11.5px;
  color: var(--c-text-3);
}

/* 关联的提示词标题靠右，点击回到详情页 */
.item-prompt {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 60%;
  font-size: 12.5px;
  color: var(--c-text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-prompt:hover {
  color: var(--c-primary-dark);
}

.item-content {
  margin: 9px 0 0 40px;
  padding: 10px 14px;
  border-radius: 10px;
  background: var(--c-surface-2);
  border: 1px solid var(--c-border);
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--c-text);
  white-space: pre-wrap;
  word-break: break-word;
}

/* ---------------- 回复 ---------------- */
/* 「我」标：我在自己提示词留言下的回复 */
.me-tag {
  padding: 0 6px;
  border-radius: 999px;
  background: var(--c-primary-soft);
  color: var(--c-primary-dark);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 16px;
}

/* 「发出」标：我发在别人提示词下的评论 */
.me-tag--sent {
  background: #fde9d9;
  color: #b45309;
}

.reply-to {
  font-size: 12px;
  color: var(--c-text-3);
}

.item-actions {
  margin: 6px 0 0 40px;
}

.reply-btn {
  padding: 2px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--c-text-3);
  font-size: 12px;
  transition: all var(--transition);
}

.reply-btn:hover {
  color: var(--c-primary);
  background: var(--c-primary-light);
}

.reply-editor {
  margin: 10px 0 0 40px;
}

.reply-textarea {
  min-height: 68px;
  font-size: 13px;
}

.editor-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 8px;
}

.reply-actions {
  display: flex;
  gap: 8px;
}

.empty-actions {
  margin-top: 14px;
  display: flex;
  justify-content: center;
}

@media (max-width: 640px) {
  .comment-item {
    padding: 14px 16px;
  }

  .item-prompt {
    max-width: 100%;
    margin-left: 40px;
  }

  .item-content {
    margin-left: 0;
  }

  .item-actions,
  .reply-editor {
    margin-left: 0;
  }
}
</style>
