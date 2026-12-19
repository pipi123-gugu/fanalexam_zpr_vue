<script setup>
/**
 * 提示词详情页（src/views/PromptDetailView.vue）
 * ------------------------------------------------------------
 * 包含：
 *   - 完整正文（{{变量}} 高亮）、备注、截图
 *   - 收藏 / 取消收藏（差异化：按钮状态由后端 is_collected 决定）
 *   - 变量填充预览入口（差异化功能 1）
 *   - 评论区：顶层评论 + 回复（两层结构），所有人都能回复，包括提示词作者
 *   - 输入框统一「Enter 发送 / Shift + Enter 换行」（中文输入法选字时的回车不发送）
 *
 * 权限：私有提示词只有作者能打开，其他人会收到后端 403，
 *       这里会渲染专门的"无权访问"界面而不是空白页。
 */
import { ref, computed, nextTick, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import VariablePreview from '@/components/VariablePreview.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import ImageLightbox from '@/components/ImageLightbox.vue';
import { promptApi, collectionApi, commentApi } from '@/api';
import { authStore } from '@/stores/auth';
import { messageStore } from '@/stores/message';
import { toast } from '@/stores/toast';
import { formatDateTime } from '@/utils/format';

const route = useRoute();
const router = useRouter();

const prompt = ref(null);
const loading = ref(true);
const loadError = ref('');
const forbidden = ref(false);

/** 截图灯箱 */
const lightboxIndex = ref(-1);
const lightboxImages = computed(() => (prompt.value?.image_url ? [prompt.value.image_url] : []));

// 收藏
const collecting = ref(false);

// 评论
const comments = ref([]);
const commentInput = ref('');
const submittingComment = ref(false);
const commentsLoading = ref(false);

// 回复：同一时间只展开一个回复框，replyTarget 记录正在回复哪条
const replyTarget = ref(null);
const replyInput = ref('');
const submittingReply = ref(false);

// 变量预览弹窗
const previewVisible = ref(false);

// 作者操作：删除确认
const deleteDialogVisible = ref(false);
const deleting = ref(false);

const promptId = computed(() => route.params.id);

/**
 * 把正文按 {{变量}} 切成片段，用于高亮展示（只读，不替换）
 */
const contentSegments = computed(() => {
  const source = prompt.value?.content || '';
  const result = [];
  const regex = /\{\{\s*([^{}]+?)\s*\}\}/g;
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(source)) !== null) {
    if (match.index > lastIndex) {
      result.push({ type: 'text', text: source.slice(lastIndex, match.index) });
    }
    result.push({ type: 'var', text: match[0], name: match[1].trim() });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < source.length) {
    result.push({ type: 'text', text: source.slice(lastIndex) });
  }
  return result;
});

/** 变量名列表（去重），用于顶部提示“含 N 个变量” */
const variableNames = computed(() => {
  const names = [];
  contentSegments.value.forEach((seg) => {
    if (seg.type === 'var' && !names.includes(seg.name)) names.push(seg.name);
  });
  return names;
});

/**
 * 加载详情
 * 403 单独标记：说明提示词存在但属于别人且设为私有
 */
async function fetchDetail() {
  loading.value = true;
  loadError.value = '';
  forbidden.value = false;

  try {
    const res = await promptApi.detail(promptId.value);
    prompt.value = res.data.prompt;
    document.title = `${res.data.prompt.title} · Prompt工坊`;
  } catch (error) {
    // 后端把「无权限」翻译成中文文案，这里按文案判断即可（也可用 code，但接口层已简化）
    if (error.message.includes('私有')) {
      forbidden.value = true;
    } else {
      loadError.value = error.message;
    }
  } finally {
    loading.value = false;
  }
}

/** 加载评论 */
async function fetchComments() {
  commentsLoading.value = true;
  try {
    const res = await commentApi.list(promptId.value);
    comments.value = res.data.list;
    // 如果当前用户就是提示词作者，后端已把该提示词下未读留言置为已读，同步刷新顶栏红点
    messageStore.refreshCommentUnread();
  } catch (error) {
    // 详情都没权限时评论自然也看不了，静默处理避免弹两次错误
  } finally {
    commentsLoading.value = false;
  }
}

/**
 * 收藏 / 取消收藏
 * 未登录时引导登录，并带上 redirect 回到当前页
 */
async function handleCollect() {
  if (!authStore.isLoggedIn.value) {
    toast.info('登录后才能收藏');
    router.push({ name: 'login', query: { redirect: route.fullPath } });
    return;
  }

  collecting.value = true;
  try {
    const res = await collectionApi.toggle(promptId.value);
    prompt.value.is_collected = res.data.collected;
    prompt.value.collection_count = res.data.collectionCount;
    toast.success(res.message);
  } catch (error) {
    toast.error(error.message);
  } finally {
    collecting.value = false;
  }
}

/**
 * 复制原始正文（保留 {{变量}} 原样）
 */
async function copyContent() {
  const text = prompt.value?.content || '';
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    toast.success('提示词原文已复制');
  } catch (error) {
    toast.error('复制失败，请手动选中复制');
  }
}

/**
 * 发表顶层评论
 * 成功后重新拉一次列表：回复结构由后端组装，重新拉取最稳，避免前端自己拼树
 */
async function handleComment() {
  if (!authStore.isLoggedIn.value) {
    toast.info('登录后才能评论');
    router.push({ name: 'login', query: { redirect: route.fullPath } });
    return;
  }

  const content = commentInput.value.trim();
  if (!content) {
    toast.error('评论内容不能为空');
    return;
  }

  submittingComment.value = true;
  try {
    const res = await commentApi.create(promptId.value, content);
    commentInput.value = '';
    if (prompt.value) prompt.value.comment_count += 1;
    toast.success(res.message || '评论成功');
    await fetchComments();
  } catch (error) {
    toast.error(error.message);
  } finally {
    submittingComment.value = false;
  }
}

/** Enter 发送、Shift + Enter 换行；输入法选字中的回车交给输入法 */
function onCommentKeydown(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  handleComment();
}

/**
 * 展开 / 收起回复框
 * @param {object} target 被回复的评论（顶层评论或某条回复都可以）
 */
function toggleReply(target) {
  if (!authStore.isLoggedIn.value) {
    toast.info('登录后才能回复');
    router.push({ name: 'login', query: { redirect: route.fullPath } });
    return;
  }
  // 再点同一个「回复」就是收起
  if (replyTarget.value && replyTarget.value.id === target.id) {
    cancelReply();
    return;
  }
  replyTarget.value = target;
  replyInput.value = '';
}

function cancelReply() {
  replyTarget.value = null;
  replyInput.value = '';
}

/** 回复框出现时自动聚焦（函数式 ref，保证 v-for 里也能拿到 DOM） */
function focusReplyBox(el) {
  if (!el) return;
  nextTick(() => el.focus());
}

/**
 * 发表回复
 * parent_id 传被回复评论的 id，后端会校验它属于当前提示词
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
    const res = await commentApi.create(promptId.value, content, target.id);
    replyInput.value = '';
    replyTarget.value = null;
    if (prompt.value) prompt.value.comment_count += 1;
    toast.success(res.message || '回复成功');
    await fetchComments();
  } catch (error) {
    toast.error(error.message);
  } finally {
    submittingReply.value = false;
  }
}

function onReplyKeydown(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  handleReply();
}

/** 删除自己发布的提示词（含私有草稿） */
async function handleDelete() {
  if (deleting.value) return;
  deleting.value = true;
  try {
    await promptApi.remove(promptId.value);
    deleteDialogVisible.value = false;
    toast.success('提示词已删除');
    const myId = authStore.state.user?.id;
    router.replace(myId ? { name: 'profile', params: { id: myId } } : { name: 'home' });
  } catch (error) {
    toast.error(error.message);
  } finally {
    deleting.value = false;
  }
}

onMounted(async () => {
  await fetchDetail();
  if (prompt.value) fetchComments();
});
</script>

<template>
  <div class="page">
    <div class="container detail-wrap">
      <!-- 返回 -->
      <button class="back-link" type="button" @click="router.back()">← 返回列表</button>

      <!-- 加载中 -->
      <div v-if="loading" class="card card--pad loading-card">
        <span class="spinner"></span>
        <span class="muted">正在加载提示词…</span>
      </div>

      <!-- 无权限 -->
      <div v-else-if="forbidden" class="card card--pad state-card">
        <div class="state-icon">🔒</div>
        <h2 class="state-title">无权查看这条提示词</h2>
        <p class="state-desc">
          这是一条<strong>私有提示词</strong>，仅发布者本人可以查看。
          如果你确认这是自己的内容，请检查当前登录账号。
        </p>
        <div class="state-actions">
          <router-link to="/" class="btn btn-primary btn-sm">回到提示词广场</router-link>
        </div>
      </div>

      <!-- 加载失败 / 不存在 -->
      <div v-else-if="loadError" class="card card--pad state-card">
        <div class="state-icon">!</div>
        <h2 class="state-title">提示词加载失败</h2>
        <p class="state-desc">{{ loadError }}</p>
        <div class="state-actions">
          <button class="btn btn-ghost btn-sm" type="button" @click="fetchDetail">重试</button>
          <router-link to="/" class="btn btn-primary btn-sm">回到首页</router-link>
        </div>
      </div>

      <!-- 正常内容 -->
      <template v-else-if="prompt">
        <!-- 主体卡片 -->
        <article class="card prompt-main">
          <header class="prompt-head">
            <div class="prompt-tags">
              <span class="tag tag--category">{{ prompt.category }}</span>
              <span class="tag tag--platform">{{ prompt.platform }}</span>
              <span v-if="!prompt.is_public" class="tag tag--private">私有 · 仅自己可见</span>
              <span v-else class="tag tag--public">公开</span>
              <span v-if="variableNames.length" class="tag tag--muted">
                含 {{ variableNames.length }} 个变量
              </span>
            </div>

            <h1 class="prompt-title">{{ prompt.title }}</h1>

            <div class="prompt-meta">
              <!-- 作者名可点击进入个人主页 -->
              <router-link
                class="author"
                :to="{ name: 'profile', params: { id: prompt.user_id } }"
                :title="`查看 ${prompt.author_name} 的主页`"
              >
                <span class="author-avatar">
                  <img v-if="prompt.author_avatar_url" class="avatar-img" :src="prompt.author_avatar_url" :alt="prompt.author_name" />
                  <template v-else>{{ (prompt.author_name || '?').charAt(0).toUpperCase() }}</template>
                </span>
                {{ prompt.author_name }}
              </router-link>
              <span v-if="prompt.is_owner" class="owner-badge">我发布的</span>
              <span class="meta-divider">·</span>
              <span>{{ formatDateTime(prompt.create_time) }}</span>
              <span class="meta-divider">·</span>
              <span>★ {{ prompt.collection_count }} 收藏</span>
              <span class="meta-divider">·</span>
              <span>💬 {{ prompt.comment_count }} 评论</span>
            </div>
          </header>

          <!-- 操作条 -->
          <div class="action-bar">
            <button
              class="btn"
              :class="prompt.is_collected ? 'btn-primary' : 'btn-ghost'"
              type="button"
              :disabled="collecting"
              @click="handleCollect"
            >
              <span v-if="collecting" class="spinner spinner--sm"></span>
              {{ prompt.is_collected ? '★ 已收藏' : '☆ 收藏' }}
            </button>

            <button
              class="btn btn-ghost"
              type="button"
              :disabled="variableNames.length === 0"
              :title="variableNames.length ? '打开变量填充弹窗' : '这条提示词没有变量占位符'"
              @click="previewVisible = true"
            >
              ⚡ 变量填充
              <span v-if="variableNames.length" class="btn-badge">{{ variableNames.length }}</span>
            </button>

            <button class="btn btn-ghost" type="button" @click="copyContent">⧉ 复制原文</button>

            <div v-if="prompt.is_owner" class="owner-actions">
              <router-link
                :to="{ name: 'prompt-edit', params: { id: prompt.id } }"
                class="btn btn-ghost"
              >
                编辑
              </router-link>
              <button class="btn btn-ghost delete-btn" type="button" @click="deleteDialogVisible = true">
                删除
              </button>
            </div>
          </div>

          <!-- 正文 -->
          <section class="prompt-section">
            <h2 class="section-title">提示词正文</h2>
            <pre class="prompt-content"><template v-for="(seg, index) in contentSegments" :key="index"><mark
                  v-if="seg.type === 'var'"
                  class="content-var"
                  :title="`变量：${seg.name}`"
                >{{ seg.text }}</mark><template v-else>{{ seg.text }}</template></template></pre>
          </section>

          <!-- 备注 -->
          <section v-if="prompt.note" class="prompt-section">
            <h2 class="section-title">备注 / 使用说明</h2>
            <p class="prompt-note">{{ prompt.note }}</p>
          </section>

          <!-- 截图 -->
          <section v-if="prompt.image_url" class="prompt-section">
            <h2 class="section-title">截图</h2>
            <div
              class="shot-link zoomable"
              role="button"
              tabindex="0"
              title="点击放大查看 / 下载"
              @click="lightboxIndex = 0"
              @keydown.enter="lightboxIndex = 0"
            >
              <img class="prompt-image" :src="prompt.image_url" alt="提示词截图，点击放大" />
            </div>
          </section>
        </article>

        <!-- 评论区 -->
        <section class="card comment-card">
          <header class="comment-head">
            <h2 class="section-title" style="margin: 0">
              评论
              <span class="comment-count">{{ prompt.comment_count }}</span>
            </h2>
          </header>

          <!-- 发表评论 -->
          <div class="comment-editor">
            <template v-if="authStore.isLoggedIn.value">
              <textarea
                v-model="commentInput"
                class="textarea"
                style="min-height: 84px"
                maxlength="500"
                placeholder="说说你的使用体验…（Enter 发送，Shift + Enter 换行）"
                @keydown="onCommentKeydown"
              ></textarea>
              <div class="editor-foot">
                <span class="hint">{{ commentInput.length }} / 500</span>
                <button
                  class="btn btn-primary btn-sm"
                  type="button"
                  :disabled="submittingComment"
                  @click="handleComment"
                >
                  <span v-if="submittingComment" class="spinner spinner--sm"></span>
                  {{ submittingComment ? '发送中…' : '发表评论' }}
                </button>
              </div>
            </template>

            <div v-else class="login-hint">
              <span>登录后可以发表评论</span>
              <router-link
                :to="{ name: 'login', query: { redirect: route.fullPath } }"
                class="btn btn-ghost btn-sm"
              >
                去登录
              </router-link>
            </div>
          </div>

          <hr class="divider" />

          <!-- 评论列表 -->
          <div v-if="commentsLoading" class="comment-loading">
            <span class="spinner spinner--sm"></span>
            <span class="muted">正在加载评论…</span>
          </div>

          <ul v-else-if="comments.length" class="comment-list">
            <li v-for="item in comments" :key="item.id" class="comment-item">
              <span class="comment-avatar">
                <img v-if="item.author_avatar_url" class="avatar-img" :src="item.author_avatar_url" :alt="item.author_name" />
                <template v-else>{{ (item.author_name || '?').charAt(0).toUpperCase() }}</template>
              </span>
              <div class="comment-body">
                <div class="comment-meta">
                  <strong>{{ item.author_name }}</strong>
                  <span v-if="item.is_author" class="author-tag">作者</span>
                  <span class="comment-time">{{ formatDateTime(item.create_time) }}</span>
                </div>
                <p class="comment-text">{{ item.content }}</p>

                <div class="comment-actions">
                  <button class="reply-btn" type="button" @click="toggleReply(item)">
                    {{ replyTarget && replyTarget.id === item.id ? '取消回复' : '回复' }}
                  </button>
                </div>

                <!-- 该条评论下的回复（统一归到顶层评论下展示，标注回复给谁） -->
                <div v-if="item.replies.length" class="reply-list">
                  <div v-for="reply in item.replies" :key="reply.id" class="reply-item">
                    <div class="reply-meta">
                      <strong>{{ reply.author_name }}</strong>
                      <span v-if="reply.is_author" class="author-tag">作者</span>
                      <template v-if="reply.reply_to_name">
                        <span class="reply-arrow">回复</span>
                        <em class="reply-to">@{{ reply.reply_to_name }}</em>
                      </template>
                      <span class="comment-time">{{ formatDateTime(reply.create_time) }}</span>
                    </div>
                    <p class="comment-text">{{ reply.content }}</p>
                    <button
                      class="reply-btn"
                      type="button"
                      @click="toggleReply(reply)"
                    >
                      {{ replyTarget && replyTarget.id === reply.id ? '取消回复' : '回复' }}
                    </button>

                    <!-- 回复某条回复 -->
                    <div v-if="replyTarget && replyTarget.id === reply.id" class="reply-editor">
                      <textarea
                        :ref="focusReplyBox"
                        v-model="replyInput"
                        class="textarea reply-textarea"
                        maxlength="500"
                        :placeholder="`回复 @${reply.author_name}…（Enter 发送，Shift + Enter 换行）`"
                        @keydown="onReplyKeydown"
                      ></textarea>
                      <div class="editor-foot">
                        <span class="hint">{{ replyInput.length }} / 500</span>
                        <div class="reply-editor-actions">
                          <button class="btn btn-ghost btn-sm" type="button" @click="cancelReply">
                            取消
                          </button>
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
                  </div>
                </div>

                <!-- 回复这条顶层评论 -->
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
                    <div class="reply-editor-actions">
                      <button class="btn btn-ghost btn-sm" type="button" @click="cancelReply">
                        取消
                      </button>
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
              </div>
            </li>
          </ul>

          <div v-else class="empty" style="padding: 36px 12px">
            <div class="empty-icon">💬</div>
            <p class="empty-title">还没有评论</p>
            <p class="hint">来留下第一条使用反馈吧</p>
          </div>
        </section>
      </template>
    </div>

    <!-- 差异化功能 1：变量占位实时填充预览 -->
    <VariablePreview
      v-if="prompt"
      v-model="previewVisible"
      :content="prompt.content"
      :title="prompt.title"
    />

    <!-- 删除确认 -->
    <ConfirmDialog
      v-model="deleteDialogVisible"
      title="删除这条提示词？"
      message="删除后无法恢复，这条提示词下的评论和收藏也会一并移除。"
      confirm-text="删除"
      :loading="deleting"
      @confirm="handleDelete"
    />

    <!-- 截图放大灯箱 -->
    <ImageLightbox v-model="lightboxIndex" :images="lightboxImages" />
  </div>
</template>

<style scoped>
.detail-wrap {
  max-width: 900px;
}

.back-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 14px;
  padding: 6px 10px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--c-text-2);
  font-size: 13px;
  transition: all var(--transition);
}

.back-link:hover {
  color: var(--c-primary);
  background: var(--c-primary-light);
}

/* ---------------- 状态卡 ---------------- */
.loading-card,
.state-card {
  text-align: center;
  padding: 56px 28px;
}

.loading-card {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.state-icon {
  width: 54px;
  height: 54px;
  margin: 0 auto 16px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--c-warning-soft);
  font-size: 24px;
}

.state-title {
  font-size: 19px;
  font-weight: 700;
}

.state-desc {
  margin: 8px auto 20px;
  max-width: 460px;
  font-size: 13.5px;
  color: var(--c-text-2);
  line-height: 1.75;
}

.state-actions {
  display: flex;
  justify-content: center;
  gap: 10px;
}

/* ---------------- 主体 ---------------- */
.prompt-main {
  overflow: hidden;
}

.prompt-head {
  padding: 26px 28px 20px;
  border-bottom: 1px solid var(--c-border);
  background: linear-gradient(180deg, #fbfbff, #ffffff);
}

.prompt-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 12px;
}

.prompt-title {
  font-size: 24px;
  font-weight: 750;
  line-height: 1.35;
  letter-spacing: -0.4px;
}

.prompt-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
  font-size: 12.5px;
  color: var(--c-text-3);
}

.author {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--c-text-2);
  transition: color var(--transition);
}

.author:hover {
  color: var(--c-primary-dark);
  text-decoration: underline;
}

.author-avatar {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 10px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(135deg, #818cf8, #4f46e5);
  overflow: hidden;
}

.avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.owner-badge {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--c-primary-soft);
  color: var(--c-primary-dark);
  font-size: 11px;
}

.meta-divider {
  opacity: 0.5;
}

/* ---------------- 操作条 ---------------- */
.action-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 14px 28px;
  border-bottom: 1px solid var(--c-border);
  background: var(--c-surface-2);
}

.owner-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}

.owner-actions .btn {
  text-decoration: none;
}

.delete-btn:hover:not(:disabled) {
  color: #dc2626;
  border-color: rgba(220, 38, 38, 0.35);
  background: rgba(220, 38, 38, 0.06);
}

.btn-badge {
  display: inline-grid;
  place-items: center;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  margin-left: 3px;
  border-radius: 999px;
  background: var(--c-primary-soft);
  color: var(--c-primary-dark);
  font-size: 10.5px;
  font-weight: 700;
}

/* ---------------- 内容区 ---------------- */
.prompt-section {
  padding: 22px 28px;
  border-bottom: 1px solid var(--c-border);
}

.prompt-section:last-child {
  border-bottom: none;
}

.section-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--c-text-2);
  letter-spacing: 0.3px;
  margin-bottom: 12px;
}

.prompt-content {
  margin: 0;
  padding: 18px;
  border-radius: var(--radius);
  background: #fbfcff;
  border: 1px solid var(--c-border);
  font-family: 'JetBrains Mono', 'Cascadia Code', Consolas, monospace;
  font-size: 13.5px;
  line-height: 1.85;
  color: var(--c-text);
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 560px;
  overflow: auto;
}

/* 正文中的变量高亮 */
.content-var {
  background: #eef2ff;
  color: #4338ca;
  border-radius: 4px;
  padding: 1px 3px;
  font-weight: 600;
  outline: 1px dashed #c7d2fe;
}

.prompt-note {
  font-size: 13.5px;
  line-height: 1.85;
  color: var(--c-text-2);
  white-space: pre-wrap;
}

.shot-link {
  display: block;
  border-radius: var(--radius);
  overflow: hidden;
  border: 1px solid var(--c-border);
  cursor: pointer;
}

.prompt-image {
  width: 100%;
  max-height: 480px;
  object-fit: contain;
  background: #f8f9fd;
  transition: opacity var(--transition);
}

.shot-link:hover .prompt-image {
  opacity: 0.92;
}

.shot-link:focus-visible {
  outline: 2px solid var(--c-primary);
  outline-offset: 2px;
}

/* ---------------- 评论 ---------------- */
.comment-card {
  margin-top: 20px;
  padding: 22px 28px 26px;
}

.comment-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 14px;
}

.comment-count {
  display: inline-grid;
  place-items: center;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  margin-left: 4px;
  border-radius: 999px;
  background: #f1f3f9;
  color: var(--c-text-2);
  font-size: 11.5px;
  font-weight: 600;
}

.comment-editor {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.editor-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.login-hint {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 18px;
  border: 1px dashed var(--c-border-strong);
  border-radius: var(--radius);
  background: var(--c-surface-2);
  font-size: 13px;
  color: var(--c-text-2);
}

.comment-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 24px;
  font-size: 13px;
}

.comment-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.comment-item {
  display: flex;
  gap: 10px;
}

.comment-avatar {
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  background: linear-gradient(135deg, #a5b4fc, #6366f1);
  overflow: hidden;
}

.comment-body {
  flex: 1;
  min-width: 0;
  padding: 10px 14px;
  border-radius: 4px 12px 12px 12px;
  background: #f8f9fd;
  border: 1px solid var(--c-border);
}

.comment-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  margin-bottom: 3px;
}

.comment-meta strong {
  color: var(--c-text);
}

.comment-time {
  color: var(--c-text-3);
  font-size: 11.5px;
}

.comment-text {
  font-size: 13.5px;
  line-height: 1.7;
  color: var(--c-text-2);
  white-space: pre-wrap;
  word-break: break-word;
}

/* ---------------- 回复 ---------------- */
/* 「作者」小标：让作者本人的回复一眼可见 */
.author-tag {
  padding: 0 6px;
  border-radius: 999px;
  background: var(--c-primary-soft);
  color: var(--c-primary-dark);
  font-size: 10.5px;
  font-weight: 600;
  line-height: 16px;
}

.comment-actions {
  margin-top: 6px;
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

/* 回复列表：缩进 + 左侧竖线，和顶层评论区分开 */
.reply-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 10px;
  padding-left: 12px;
  border-left: 2px solid var(--c-border);
}

.reply-item {
  padding: 8px 10px;
  border-radius: 8px;
  background: #fff;
  border: 1px solid var(--c-border);
}

.reply-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 2px;
  font-size: 12.5px;
}

.reply-meta strong {
  color: var(--c-text);
}

.reply-arrow {
  font-size: 11.5px;
  color: var(--c-text-3);
}

.reply-to {
  font-style: normal;
  font-size: 12px;
  font-weight: 600;
  color: var(--c-primary-dark);
}

/* 回复输入区 */
.reply-editor {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--c-border);
}

.reply-textarea {
  min-height: 64px;
  font-size: 13px;
}

.reply-editor-actions {
  display: flex;
  gap: 8px;
}

@media (max-width: 720px) {
  .prompt-head,
  .prompt-section,
  .action-bar {
    padding-left: 18px;
    padding-right: 18px;
  }

  .prompt-title {
    font-size: 20px;
  }

  .comment-card {
    padding: 18px;
  }
}
</style>
