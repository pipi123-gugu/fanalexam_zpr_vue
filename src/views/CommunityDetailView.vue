<script setup>
/**
 * 社区话题详情（src/views/CommunityDetailView.vue）
 * ------------------------------------------------------------
 * 页面职责：
 *   1. 话题正文展示（游客可看）
 *   2. 楼层回复列表：两层结构（顶层楼层 + 回复），支持「回复 @某人」
 *   3. 回复表单：需登录（未登录点回复引导去登录）
 *   4. 作者可删除自己的话题 / 回复（二次确认）
 */
import { ref, reactive, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import ImageUploader from '@/components/ImageUploader.vue';
import ImageLightbox from '@/components/ImageLightbox.vue';
import { communityApi } from '@/api';
import { authStore } from '@/stores/auth';
import { toast } from '@/stores/toast';
import { formatFromNow } from '@/utils/format';

const route = useRoute();
const router = useRouter();

const topicId = computed(() => Number(route.params.id));

const topic = ref(null);
const replies = ref([]);
const replyTotal = ref(0);
const loading = ref(false);
const errorMessage = ref('');

/** 回复表单：replyTo 为 null 时直接回复话题，否则回复某楼层 */
const replyForm = reactive({ content: '', imageUrls: [] });
const replyTo = ref(null);
const submitting = ref(false);

/** 删除确认弹窗：type = 'topic' | 'reply' */
const deleteState = reactive({ visible: false, type: '', target: null });
const deleting = ref(false);

const contentMax = 500;
const replyMax = 500;

/** 管理员（demo）：可置顶话题 */
const isAdmin = computed(() => authStore.state.user?.username === 'demo');
const pinning = ref(false);

/** 返回入口：话题属于某个分区时回到该分区，否则回公共社区 */
const backTarget = computed(() =>
  topic.value?.section_id
    ? { name: 'community', query: { section: topic.value.section_id } }
    : { name: 'community' }
);
const backLabel = computed(() =>
  topic.value?.section_name ? `返回 ${topic.value.section_name}` : '返回社区讨论'
);

/** 管理员置顶 / 取消置顶 */
async function handlePin() {
  if (pinning.value) return;
  pinning.value = true;
  try {
    await communityApi.setPin(topic.value.id, !topic.value.is_pinned);
    toast.success(topic.value.is_pinned ? '已取消置顶' : '话题已置顶');
    fetchDetail();
  } catch (error) {
    toast.error(error.message);
  } finally {
    pinning.value = false;
  }
}

const avatarText = (name) => (name || '?').charAt(0).toUpperCase();

/** 灯箱：按「图组」打开——话题配图为一组，每条回复配图各为一组，避免跨楼层乱切 */
const lightboxIndex = ref(-1);
const lightboxImages = ref([]);
function openLightbox(urls, index = 0) {
  const arr = Array.isArray(urls) ? urls.filter(Boolean) : (urls ? [urls] : []);
  if (!arr.length) return;
  lightboxImages.value = arr;
  lightboxIndex.value = index;
}

async function fetchDetail() {
  loading.value = true;
  errorMessage.value = '';

  try {
    const res = await communityApi.detail(topicId.value);
    topic.value = res.data.topic;
    replies.value = res.data.replies;
    replyTotal.value = res.data.reply_total;
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    loading.value = false;
  }
}

/** 点「回复」某楼层：未登录先去登录，已登录把回复框滚到眼前并记住回复对象 */
function startReply(node) {
  if (!authStore.isLoggedIn.value) {
    toast.info('请先登录后再参与讨论');
    router.push({ name: 'login', query: { redirect: route.fullPath } });
    return;
  }
  replyTo.value = node;
  document.getElementById('reply-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function cancelReplyTo() {
  replyTo.value = null;
}

async function submitReply() {
  if (submitting.value) return;

  const content = replyForm.content.trim();
  if (!content) {
    toast.error('请填写回复内容');
    return;
  }

  submitting.value = true;
  try {
    await communityApi.createReply(
      topicId.value,
      content,
      replyTo.value ? replyTo.value.id : null,
      [...replyForm.imageUrls]
    );
    toast.success('回复成功');
    replyForm.content = '';
    replyForm.imageUrls = [];
    replyTo.value = null;
    // 重新拉取，保证楼层顺序与计数和后端一致
    fetchDetail();
  } catch (error) {
    toast.error(error.message);
  } finally {
    submitting.value = false;
  }
}

function askDeleteTopic() {
  deleteState.visible = true;
  deleteState.type = 'topic';
  deleteState.target = topic.value;
}

function askDeleteReply(node) {
  deleteState.visible = true;
  deleteState.type = 'reply';
  deleteState.target = node;
}

async function handleDelete() {
  deleting.value = true;
  try {
    if (deleteState.type === 'topic') {
      await communityApi.removeTopic(deleteState.target.id);
      toast.success('话题已删除');
      deleteState.visible = false;
      router.push({ name: 'community' });
      return;
    }

    await communityApi.removeReply(deleteState.target.id);
    toast.success('回复已删除');
    deleteState.visible = false;
    fetchDetail();
  } catch (error) {
    toast.error(error.message);
  } finally {
    deleting.value = false;
  }
}

onMounted(() => {
  fetchDetail();
});
</script>

<template>
  <div class="page">
    <div class="container container--narrow">
      <!-- 返回列表 -->
      <div class="back-row">
        <router-link :to="backTarget" class="back-link">← {{ backLabel }}</router-link>
      </div>

      <!-- 加载中 -->
      <div v-if="loading" class="card skeleton-card">
        <div class="skeleton" style="width: 55%; height: 22px"></div>
        <div class="skeleton" style="width: 100%; height: 12px"></div>
        <div class="skeleton" style="width: 100%; height: 12px"></div>
        <div class="skeleton" style="width: 70%; height: 12px"></div>
      </div>

      <!-- 错误 / 不存在 -->
      <div v-else-if="errorMessage" class="card empty">
        <div class="empty-icon">⚠</div>
        <p class="empty-title">话题加载失败</p>
        <p class="hint">{{ errorMessage }}</p>
        <div class="empty-actions">
          <button class="btn btn-ghost btn-sm" type="button" @click="fetchDetail">重新加载</button>
          <router-link to="/community" class="btn btn-ghost btn-sm">回到社区</router-link>
        </div>
      </div>

      <template v-else-if="topic">
        <!-- 话题正文 -->
        <article class="card topic-article">
          <header class="topic-head">
            <h1 class="topic-title">{{ topic.title }}</h1>
            <div class="topic-meta">
              <router-link
                :to="{ name: 'profile', params: { id: topic.user_id } }"
                class="topic-author"
              >
                <span class="topic-avatar">
                  <img
                    v-if="topic.author_avatar_url"
                    class="avatar-img"
                    :src="topic.author_avatar_url"
                    :alt="topic.author_name"
                  />
                  <template v-else>{{ avatarText(topic.author_name) }}</template>
                </span>
                {{ topic.author_name }}
              </router-link>
              <span class="meta-dot">·</span>
              <span :title="topic.create_time">{{ formatFromNow(topic.create_time) }}</span>
              <span v-if="topic.is_mine" class="mine-tag">我的话题</span>
              <span v-if="topic.is_pinned" class="pinned-tag">置顶</span>
              <router-link
                v-if="topic.section_id"
                :to="{ name: 'community', query: { section: topic.section_id } }"
                class="section-tag"
              >
                # {{ topic.section_name }}
              </router-link>

              <!-- 管理员置顶 + 作者删除：同一组右对齐，按钮间距统一不错位 -->
              <div v-if="isAdmin || topic.is_mine" class="topic-actions">
                <button
                  v-if="isAdmin"
                  class="delete-btn"
                  type="button"
                  :disabled="pinning"
                  @click="handlePin"
                >
                  {{ topic.is_pinned ? '取消置顶' : '置顶' }}
                </button>
                <button
                  v-if="topic.is_mine"
                  class="delete-btn"
                  type="button"
                  @click="askDeleteTopic"
                >
                  删除话题
                </button>
              </div>
            </div>
          </header>

          <div class="topic-content">{{ topic.content }}</div>
          <div v-if="topic.image_urls && topic.image_urls.length" class="topic-images">
            <img
              v-for="(img, imgIdx) in topic.image_urls"
              :key="imgIdx"
              class="topic-image zoomable"
              :src="img"
              alt="话题配图，点击放大"
              title="点击放大查看 / 下载"
              @click="openLightbox(topic.image_urls, imgIdx)"
            />
          </div>
        </article>

        <!-- 回复区 -->
        <section class="replies-section">
          <h2 class="replies-title">
            全部回复 <span class="replies-count">{{ replyTotal }}</span>
          </h2>

          <!-- 无回复 -->
          <div v-if="replies.length === 0" class="card empty">
            <div class="empty-icon">◇</div>
            <p class="empty-title">还没有回复</p>
            <p class="hint">抢占第一楼，说说你的看法</p>
          </div>

          <!-- 楼层列表 -->
          <div v-else class="reply-list">
            <div v-for="node in replies" :key="node.id" class="card reply-card">
              <div class="reply-head">
                <router-link
                  :to="{ name: 'profile', params: { id: node.user_id } }"
                  class="reply-author"
                >
                  <span class="topic-avatar">
                    <img
                      v-if="node.author_avatar_url"
                      class="avatar-img"
                      :src="node.author_avatar_url"
                      :alt="node.author_name"
                    />
                    <template v-else>{{ avatarText(node.author_name) }}</template>
                  </span>
                  {{ node.author_name }}
                </router-link>
                <span v-if="node.is_author" class="author-tag">楼主</span>
                <span class="reply-time" :title="node.create_time">
                  {{ formatFromNow(node.create_time) }}
                </span>

                <span class="reply-actions">
                  <button class="mini-btn" type="button" @click="startReply(node)">回复</button>
                  <button
                    v-if="node.user_id === authStore.state.user?.id"
                    class="mini-btn mini-btn--danger"
                    type="button"
                    @click="askDeleteReply(node)"
                  >
                    删除
                  </button>
                </span>
              </div>

              <p class="reply-content">{{ node.content }}</p>
              <div v-if="node.image_urls && node.image_urls.length" class="reply-images">
                <img
                  v-for="(img, imgIdx) in node.image_urls"
                  :key="imgIdx"
                  class="reply-image zoomable"
                  :src="img"
                  alt="回复配图，点击放大"
                  title="点击放大查看 / 下载"
                  @click="openLightbox(node.image_urls, imgIdx)"
                />
              </div>

              <!-- 该楼层下的回复（统一挂在顶层，最多两层展示） -->
              <div v-if="node.replies.length > 0" class="reply-children">
                <div v-for="child in node.replies" :key="child.id" class="reply-child">
                  <div class="reply-head">
                    <router-link
                      :to="{ name: 'profile', params: { id: child.user_id } }"
                      class="reply-author"
                    >
                      <span class="topic-avatar topic-avatar--sm">
                        <img
                          v-if="child.author_avatar_url"
                          class="avatar-img"
                          :src="child.author_avatar_url"
                          :alt="child.author_name"
                        />
                        <template v-else>{{ avatarText(child.author_name) }}</template>
                      </span>
                      {{ child.author_name }}
                    </router-link>
                    <span v-if="child.is_author" class="author-tag">楼主</span>
                    <template v-if="child.reply_to_name">
                      <span class="reply-to">回复</span>
                      <span class="reply-to-name">@{{ child.reply_to_name }}</span>
                    </template>
                    <span class="reply-time" :title="child.create_time">
                      {{ formatFromNow(child.create_time) }}
                    </span>

                    <span class="reply-actions">
                      <button class="mini-btn" type="button" @click="startReply(child)">回复</button>
                      <button
                        v-if="child.user_id === authStore.state.user?.id"
                        class="mini-btn mini-btn--danger"
                        type="button"
                        @click="askDeleteReply(child)"
                      >
                        删除
                      </button>
                    </span>
                  </div>
                  <p class="reply-content">{{ child.content }}</p>
                  <div v-if="child.image_urls && child.image_urls.length" class="reply-images">
                    <img
                      v-for="(img, imgIdx) in child.image_urls"
                      :key="imgIdx"
                      class="reply-image reply-image--sm zoomable"
                      :src="img"
                      alt="回复配图，点击放大"
                      title="点击放大查看 / 下载"
                      @click="openLightbox(child.image_urls, imgIdx)"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- 回复表单 -->
        <section id="reply-form" class="card reply-form-card">
          <div v-if="replyTo" class="replying-to">
            回复 <strong>@{{ replyTo.author_name }}</strong>：
            <span class="replying-quote">{{ replyTo.content.slice(0, 40) }}…</span>
            <button class="mini-btn" type="button" @click="cancelReplyTo">取消</button>
          </div>

          <template v-if="authStore.isLoggedIn.value">
            <textarea
              v-model="replyForm.content"
              class="textarea"
              rows="4"
              :maxlength="replyMax"
              placeholder="友善发言，理性讨论…（Enter 发送，Shift+Enter 换行）"
              @keydown.enter.exact.prevent="submitReply"
            ></textarea>
            <div class="reply-form-bar">
              <div class="reply-upload">
                <ImageUploader v-model="replyForm.imageUrls" />
              </div>
              <div class="reply-form-foot">
                <span class="char-hint">{{ replyForm.content.length }}/{{ replyMax }}</span>
                <button
                  class="btn btn-primary btn-sm"
                  type="button"
                  :disabled="submitting"
                  @click="submitReply"
                >
                  <span v-if="submitting" class="spinner spinner--sm"></span>
                  {{ submitting ? '发布中…' : '发表回复' }}
                </button>
              </div>
            </div>
          </template>

          <template v-else>
            <p class="login-hint">
              <router-link :to="{ name: 'login', query: { redirect: route.fullPath } }" class="link">
                登录
              </router-link>
              后参与讨论
            </p>
          </template>
        </section>
      </template>
    </div>

    <!-- 删除确认弹窗 -->
    <ConfirmDialog
      v-model="deleteState.visible"
      :title="deleteState.type === 'topic' ? '删除话题' : '删除回复'"
      :message="
        deleteState.type === 'topic'
          ? '确定删除这个话题吗？话题下的全部回复也会一并删除，操作不可恢复。'
          : '确定删除这条回复吗？'
      "
      confirm-text="确认删除"
      :loading="deleting"
      @confirm="handleDelete"
    />

    <!-- 图片放大灯箱 -->
    <ImageLightbox v-model="lightboxIndex" :images="lightboxImages" />
  </div>
</template>

<style scoped>
.container--narrow {
  max-width: 860px;
}

.back-row {
  padding: 20px 0 4px;
}

.back-link {
  font-size: 13.5px;
  color: var(--c-text-2);
  transition: color var(--transition);
}

.back-link:hover {
  color: var(--c-primary-dark);
}

/* ---------------- 话题正文 ---------------- */
.topic-article {
  padding: 22px 24px;
}

.topic-title {
  margin: 0 0 10px;
  font-size: 22px;
  font-weight: 750;
  line-height: 1.4;
  letter-spacing: -0.3px;
}

.topic-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12.5px;
  color: var(--c-text-3);
}

.topic-author {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--c-text-2);
  transition: color var(--transition);
}

.topic-author:hover {
  color: var(--c-primary-dark);
}

.topic-avatar {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 11px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(135deg, #a5b4fc, #6366f1);
  flex: none;
  overflow: hidden;
}

.topic-avatar--sm {
  width: 18px;
  height: 18px;
  font-size: 9.5px;
}

.avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.meta-dot {
  color: var(--c-border-strong);
}

.mine-tag,
.author-tag {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--c-primary-light);
  color: var(--c-primary-dark);
  font-size: 11px;
  font-weight: 600;
}

/* 管理员置顶徽章：实底样式，与普通标签区分 */
.pinned-tag {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--c-primary);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
}

/* 分区标签：低饱和蓝灰胶囊，和置顶/楼主标签区分 */
.section-tag {
  padding: 1px 8px;
  border-radius: 999px;
  background: #eef3fb;
  border: 1px solid #d9e4f7;
  color: #3a5a9b;
  font-size: 11px;
  font-weight: 600;
}

.section-tag:hover {
  background: #e2ecfc;
  color: #2f4f8f;
}

/* 置顶/取消置顶 + 删除话题：同一组靠右排列，gap 统一，不再各自 margin-left:auto 错位 */
.topic-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}

.delete-btn {
  padding: 2px 10px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  background: var(--c-surface);
  font-size: 12px;
  line-height: 1.5;
  color: var(--c-text-3);
  cursor: pointer;
  white-space: nowrap;
  transition: all var(--transition);
}

.delete-btn:hover {
  color: #dc2626;
  border-color: rgba(220, 38, 38, 0.35);
  background: rgba(220, 38, 38, 0.06);
}

.topic-content {
  margin-top: 16px;
  font-size: 14.5px;
  line-height: 1.8;
  color: var(--c-text);
  white-space: pre-wrap;
  word-break: break-word;
}

.topic-images,
.reply-images {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.topic-image,
.reply-image {
  /* 1:1 正方形缩略图，cover 裁切；点击灯箱看原图比例 */
  display: block;
  width: 120px;
  height: 120px;
  margin-top: 0;
  border-radius: 12px;
  border: 1px solid #e3e8f4;
  object-fit: cover;
}

.reply-image {
  width: 96px;
  height: 96px;
  border-radius: 10px;
}

.reply-image--sm {
  width: 72px;
  height: 72px;
}

/* 配图可点击放大 */
.zoomable {
  cursor: zoom-in;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}

.zoomable:hover {
  border-color: #b9cdf5;
  box-shadow: 0 4px 16px rgba(30, 58, 138, 0.1);
}

.reply-upload {
  margin: 10px 0 12px;
}

/* ---------------- 回复区 ---------------- */
.replies-section {
  margin-top: 22px;
}

.replies-title {
  margin: 0 0 12px;
  font-size: 16px;
  font-weight: 700;
}

.replies-count {
  margin-left: 4px;
  font-size: 13px;
  font-weight: 600;
  color: var(--c-primary);
}

.reply-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.reply-card {
  padding: 14px 16px;
}

.reply-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12.5px;
  color: var(--c-text-3);
}

.reply-author {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--c-text-2);
  font-weight: 600;
  transition: color var(--transition);
}

.reply-author:hover {
  color: var(--c-primary-dark);
}

.reply-time {
  font-size: 11.5px;
}

.reply-actions {
  margin-left: auto;
  display: flex;
  gap: 6px;
  opacity: 0;
  transition: opacity var(--transition);
}

.reply-card:hover .reply-actions,
.reply-child:hover .reply-actions {
  opacity: 1;
}

/* 触屏设备没有 hover：操作按钮常显 */
@media (hover: none) {
  .reply-actions {
    opacity: 1;
  }
}

.mini-btn {
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  background: var(--c-surface);
  font-size: 11.5px;
  color: var(--c-text-3);
  cursor: pointer;
  transition: all var(--transition);
}

.mini-btn:hover {
  color: var(--c-primary-dark);
  border-color: var(--c-primary-soft);
  background: var(--c-primary-light);
}

.mini-btn--danger:hover {
  color: #dc2626;
  border-color: rgba(220, 38, 38, 0.35);
  background: rgba(220, 38, 38, 0.06);
}

.reply-content {
  margin: 8px 0 0;
  font-size: 14px;
  line-height: 1.7;
  color: var(--c-text);
  white-space: pre-wrap;
  word-break: break-word;
}

/* 子回复：缩进 + 左侧竖线，两层封顶不无限嵌套 */
.reply-children {
  margin-top: 10px;
  padding-left: 14px;
  border-left: 2px solid var(--c-primary-light);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.reply-child {
  padding: 10px 12px;
  border-radius: var(--radius);
  background: var(--c-surface-2);
  border: 1px solid var(--c-border);
}

.reply-to {
  color: var(--c-text-3);
  font-size: 11.5px;
}

.reply-to-name {
  color: var(--c-primary-dark);
  font-size: 12px;
  font-weight: 600;
}

/* ---------------- 回复表单 ---------------- */
.reply-form-card {
  margin-top: 20px;
  padding: 16px 18px;
}

.replying-to {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  background: var(--c-primary-light);
  font-size: 12.5px;
  color: var(--c-text-2);
}

.replying-quote {
  color: var(--c-text-3);
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 上传图片 与 发表回复 同一行横向对齐 */
.reply-form-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
}

.reply-upload {
  display: flex;
  align-items: center;
  min-width: 0;
}

.reply-form-foot {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}

.char-hint {
  font-size: 11.5px;
  color: var(--c-text-3);
}

.login-hint {
  margin: 0;
  font-size: 13.5px;
  color: var(--c-text-2);
  text-align: center;
}

.link {
  color: var(--c-primary-dark);
  font-weight: 600;
}

.empty-actions {
  margin-top: 14px;
  display: flex;
  justify-content: center;
  gap: 10px;
}

.skeleton-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 22px 24px;
  min-height: 160px;
}
</style>
