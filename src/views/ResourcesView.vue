<script setup>
/**
 * 教学资源（src/views/ResourcesView.vue）
 * ------------------------------------------------------------
 * 两类资源合并展示、统一筛选：
 *   1. 站点精选：src/data/resources.js 里的静态数组（3 条）
 *   2. 用户分享：后端 resource 表（游客可浏览，登录后可分享，本人或管理员 demo 可删除）
 * 只收站外 http/https 链接（网课视频 / 帖子 / 贴吧），点击卡片在新标签页打开。
 */
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import { resources } from '@/data/resources';
import { resourceApi } from '@/api';
import { authStore } from '@/stores/auth';
import { toast } from '@/stores/toast';
import bilibiliLogo from '@/assets/bilibili-logo.png';
import xiaohongshuLogo from '@/assets/xiaohongshu-logo.png';

const route = useRoute();
const router = useRouter();

// 平台展示信息：筛选标签 + 卡片徽标 + 主题色
const PLATFORMS = [
  { value: 'all', label: '全部' },
  { value: 'bilibili', label: 'B站' },
  { value: 'xiaohongshu', label: '小红书' },
  { value: 'zhihu', label: '知乎' },
  { value: 'tieba', label: '贴吧' },
  { value: 'other', label: '其他' },
];

// 发布弹窗里的平台选项（不含「全部」）
const PLATFORM_OPTIONS = PLATFORMS.filter((p) => p.value !== 'all');

const platformMeta = {
  bilibili: { label: 'B站', short: 'B', className: 'bilibili', logo: bilibiliLogo },
  xiaohongshu: { label: '小红书', short: '书', className: 'xiaohongshu', logo: xiaohongshuLogo },
  zhihu: { label: '知乎', short: '知', className: 'other' },
  tieba: { label: '贴吧', short: '贴', className: 'other' },
  other: { label: '其他', short: '链', className: 'other' },
};

const activePlatform = ref('all');
const keyword = ref('');

// ============ 用户分享的资源 ============
const sharedResources = ref([]);
const sharedLoading = ref(true);
const sharedError = ref('');

async function fetchShared() {
  sharedLoading.value = true;
  sharedError.value = '';
  try {
    const res = await resourceApi.list();
    sharedResources.value = res.data.list || [];
  } catch (error) {
    sharedError.value = error.message;
    sharedResources.value = [];
  } finally {
    sharedLoading.value = false;
  }
}

/** 把用户分享整理成与站点精选相同的卡片字段，统一交给筛选逻辑；用户分享在前 */
const allResources = computed(() => {
  const shared = sharedResources.value.map((item) => ({
    id: `shared-${item.id}`,
    rawId: item.id,
    platform: item.platform,
    title: item.title,
    url: item.url,
    summary: item.summary,
    author: item.author_name,
    tags: [],
    isShared: true,
    userId: item.user_id,
    createTime: item.create_time,
  }));
  return [...shared, ...resources.map((item) => ({ ...item, isShared: false }))];
});

/** 按平台 + 关键词（标题 / 简介 / 作者 / 标签）本地过滤 */
const filteredResources = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return allResources.value.filter((item) => {
    if (activePlatform.value !== 'all' && item.platform !== activePlatform.value) return false;
    if (!kw) return true;
    const haystack = [item.title, item.summary, item.author, ...(item.tags || [])]
      .join(' ')
      .toLowerCase();
    return haystack.includes(kw);
  });
});

/** 只放行 http/https 链接，避免异常数据导致误跳转 */
function safeUrl(url) {
  try {
    const parsed = new URL(url);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : '#';
  } catch (error) {
    return '#';
  }
}

function formatDate(value) {
  return typeof value === 'string' ? value.slice(0, 10) : '';
}

// ============ 删除分享（本人或管理员 demo） ============
const isAdmin = computed(() => authStore.state.user?.username === 'demo');
const deleteDialogVisible = ref(false);
const deleteTarget = ref(null);
const deleting = ref(false);

function canDelete(item) {
  if (!item.isShared || !authStore.isLoggedIn.value) return false;
  return item.userId === authStore.state.user?.id || isAdmin.value;
}

function askDelete(item) {
  deleteTarget.value = item;
  deleteDialogVisible.value = true;
}

const deleteMessage = computed(() =>
  deleteTarget.value
    ? `确定删除「${deleteTarget.value.title}」吗？删除后其他同学将无法再看到这条分享。`
    : ''
);

async function confirmDelete() {
  if (!deleteTarget.value || deleting.value) return;
  deleting.value = true;
  try {
    const res = await resourceApi.remove(deleteTarget.value.rawId);
    sharedResources.value = sharedResources.value.filter((item) => item.id !== deleteTarget.value.rawId);
    toast.success(res.message || '资源已删除');
    deleteDialogVisible.value = false;
    deleteTarget.value = null;
  } catch (error) {
    toast.error(error.message);
  } finally {
    deleting.value = false;
  }
}

// ============ 分享资源弹窗 ============
const shareOpen = ref(false);
const submitting = ref(false);
const formError = ref('');
const urlInput = ref(null);
const form = reactive({
  platform: 'other',
  url: '',
  title: '',
  summary: '',
});

function openShare() {
  if (!authStore.isLoggedIn.value) {
    toast.info('请先登录后再分享资源');
    router.push({ name: 'login', query: { redirect: route.fullPath } });
    return;
  }
  formError.value = '';
  shareOpen.value = true;
  nextTick(() => urlInput.value?.focus());
}

function closeShare() {
  if (submitting.value) return;
  shareOpen.value = false;
  formError.value = '';
}

/** 识别常见平台域名，粘贴链接后自动选中对应平台（仍可手动改） */
function detectPlatform(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (host === 'bilibili.com' || host.endsWith('.bilibili.com') || host === 'b23.tv') return 'bilibili';
    if (host === 'xiaohongshu.com' || host.endsWith('.xiaohongshu.com') || host === 'xhslink.com') return 'xiaohongshu';
    if (host === 'zhihu.com' || host.endsWith('.zhihu.com')) return 'zhihu';
    if (host === 'tieba.baidu.com' || host === 'tieba.com' || host.endsWith('.tieba.baidu.com')) return 'tieba';
    return '';
  } catch (error) {
    return '';
  }
}

function onUrlBlur() {
  const detected = detectPlatform(form.url.trim());
  if (detected) form.platform = detected;
}

/** 统一 Enter 发送（中文输入法选字中的回车不触发、Shift+Enter 不拦截） */
function onFormKeydown(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  submitShare();
}

function validateShareForm() {
  const url = form.url.trim();
  if (!url) return '请粘贴资源链接';
  let parsed;
  try {
    parsed = new URL(url);
  } catch (error) {
    return '链接格式不正确，请填写完整的 http:// 或 https:// 地址';
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return '只支持分享 http:// 或 https:// 开头的网页链接';
  }
  const title = form.title.trim();
  if (title.length < 2) return '标题至少需要 2 个字符';
  if (title.length > 80) return '标题不能超过 80 个字符';
  const summary = form.summary.trim();
  if (!summary) return '请用一句话介绍一下这条资源';
  if (summary.length > 120) return '简介不能超过 120 个字符';
  return '';
}

async function submitShare() {
  if (submitting.value) return;
  const message = validateShareForm();
  if (message) {
    formError.value = message;
    return;
  }
  submitting.value = true;
  formError.value = '';
  try {
    const detected = detectPlatform(form.url.trim());
    const platform = form.platform === 'other' && detected ? detected : form.platform;
    const res = await resourceApi.create({
      platform,
      url: form.url.trim(),
      title: form.title.trim(),
      summary: form.summary.trim(),
    });
    const created = res.data?.resource;
    if (created) {
      sharedResources.value = [{ ...created, is_mine: true }, ...sharedResources.value];
    } else {
      await fetchShared();
    }
    // 清空筛选，保证刚分享的资源立刻出现在最上面
    activePlatform.value = 'all';
    keyword.value = '';
    shareOpen.value = false;
    form.platform = 'other';
    form.url = '';
    form.title = '';
    form.summary = '';
    toast.success(res.message || '资源分享成功');
  } catch (error) {
    formError.value = error.message;
  } finally {
    submitting.value = false;
  }
}

onMounted(fetchShared);
</script>

<template>
  <div class="page">
    <div class="container">
      <!-- 页头 -->
      <section class="res-head">
        <div>
          <h1 class="page-title">教学资源</h1>
          <p class="res-intro">网课视频、实用帖子、贴吧讨论……把刷到的好资源分享给同学。</p>
        </div>
        <button class="btn btn-primary" type="button" @click="openShare">
          <span aria-hidden="true">＋</span> 分享资源
        </button>
      </section>

      <!-- 筛选工具条 -->
      <section class="card toolbar">
        <div class="filter-tabs" role="group" aria-label="按平台筛选">
          <button
            v-for="p in PLATFORMS"
            :key="p.value"
            class="filter-tab"
            :class="{ active: activePlatform === p.value }"
            type="button"
            @click="activePlatform = p.value"
          >
            {{ p.label }}
          </button>
        </div>
        <input
          v-model="keyword"
          class="input search-input"
          type="search"
          placeholder="搜索标题、简介、作者或标签…"
          aria-label="搜索教学资源"
        />
      </section>

      <p class="result-count">
        共 {{ filteredResources.length }} 条资源
        <span v-if="sharedLoading" class="count-hint">· 正在加载用户分享…</span>
      </p>

      <!-- 用户分享加载失败：保留站点精选，给出重试入口 -->
      <div v-if="sharedError" class="card share-error" role="alert">
        <span>用户分享暂时没加载出来：{{ sharedError }}</span>
        <button class="btn btn-ghost btn-sm" type="button" @click="fetchShared">重新加载</button>
      </div>

      <!-- 资源卡片网格 -->
      <div v-if="filteredResources.length" class="resource-grid">
        <article v-for="item in filteredResources" :key="item.id" class="card resource-card">
          <a
            class="res-card-link"
            :href="safeUrl(item.url)"
            target="_blank"
            rel="noopener noreferrer"
            :aria-label="`在新标签页打开：${item.title}`"
          >
            <!-- 卡片头部：白底 + 模糊的平台 logo 作为品牌背景；无 logo 的平台用大字水印 -->
            <div class="res-cover">
              <img
                v-if="platformMeta[item.platform]?.logo"
                class="res-cover-logo"
                :class="`res-cover-logo--${platformMeta[item.platform]?.className || 'other'}`"
                :src="platformMeta[item.platform].logo"
                alt=""
                aria-hidden="true"
              />
              <span v-else class="res-cover-mark" aria-hidden="true">
                {{ platformMeta[item.platform]?.short || '链' }}
              </span>
              <span class="res-cover-arrow" aria-hidden="true">↗</span>
            </div>

            <div class="res-body">
              <div class="res-title-row">
                <span
                  class="platform-badge"
                  :class="`platform-badge--${platformMeta[item.platform]?.className || 'other'}`"
                >
                  {{ platformMeta[item.platform]?.label || '其他' }}
                </span>
                <h3 class="res-title">{{ item.title }}</h3>
              </div>

              <p class="res-summary">{{ item.summary }}</p>

              <div v-if="item.tags?.length" class="res-tags">
                <span v-for="tag in item.tags" :key="tag" class="tag tag--muted">#{{ tag }}</span>
              </div>
            </div>
          </a>

          <!-- 卡片脚：来源 / 分享者信息；本人或管理员 demo 可删除自己的分享 -->
          <div class="res-meta">
            <span class="res-author">
              {{ item.isShared ? '分享者' : '作者' }}：{{ item.author }}
            </span>
            <span class="res-meta-right">
              <span class="res-origin" :class="{ 'res-origin--pick': !item.isShared }">
                {{ item.isShared ? '用户分享' : '站点精选' }}
              </span>
              <span v-if="item.isShared && item.createTime" class="res-date">
                {{ formatDate(item.createTime) }}
              </span>
              <button
                v-if="canDelete(item)"
                class="res-delete"
                type="button"
                :aria-label="`删除分享：${item.title}`"
                @click="askDelete(item)"
              >
                删除
              </button>
            </span>
          </div>
        </article>
      </div>

      <!-- 空状态 -->
      <div v-else class="card empty">
        <div class="empty-icon">◇</div>
        <p class="empty-title">没有找到相关资源</p>
        <p class="hint">换个关键词，或切换到其他平台看看</p>
      </div>
    </div>

    <!-- 分享资源弹窗 -->
    <Teleport to="body">
      <transition name="fade">
        <div v-if="shareOpen" class="share-mask" @click.self="closeShare">
          <div class="share-dialog" role="dialog" aria-modal="true" aria-labelledby="share-dialog-title">
            <div class="share-head">
              <h3 id="share-dialog-title" class="share-title">分享资源</h3>
              <button class="share-close" type="button" aria-label="关闭" @click="closeShare">×</button>
            </div>

            <form class="share-form" novalidate @submit.prevent="submitShare">
              <div class="form-row">
                <span class="form-label">平台</span>
                <div class="platform-options" role="radiogroup" aria-label="资源平台">
                  <button
                    v-for="p in PLATFORM_OPTIONS"
                    :key="p.value"
                    class="platform-option"
                    :class="{ active: form.platform === p.value }"
                    type="button"
                    role="radio"
                    :aria-checked="form.platform === p.value"
                    @click="form.platform = p.value"
                  >
                    {{ p.label }}
                  </button>
                </div>
              </div>

              <label class="form-row">
                <span class="form-label">链接 <em>*</em></span>
                <input
                  ref="urlInput"
                  v-model="form.url"
                  class="input"
                  type="url"
                  inputmode="url"
                  maxlength="500"
                  placeholder="https://…（B站 / 小红书 / 知乎 / 贴吧等）"
                  @blur="onUrlBlur"
                  @keydown="onFormKeydown"
                />
              </label>

              <label class="form-row">
                <span class="form-label">标题 <em>*</em></span>
                <input
                  v-model="form.title"
                  class="input"
                  type="text"
                  maxlength="80"
                  placeholder="一句话说清这条资源讲什么"
                  @keydown="onFormKeydown"
                />
              </label>

              <label class="form-row">
                <span class="form-label">简介 <em>*</em></span>
                <input
                  v-model="form.summary"
                  class="input"
                  type="text"
                  maxlength="120"
                  placeholder="这条资源值得一看的点"
                  @keydown="onFormKeydown"
                />
              </label>

              <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>

              <div class="share-actions">
                <button class="btn btn-ghost" type="button" :disabled="submitting" @click="closeShare">
                  取消
                </button>
                <button class="btn btn-primary" type="submit" :disabled="submitting">
                  <span v-if="submitting" class="spinner spinner--sm"></span>
                  {{ submitting ? '发布中…' : '发布分享' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      </transition>
    </Teleport>

    <!-- 删除确认 -->
    <ConfirmDialog
      v-model="deleteDialogVisible"
      title="删除分享的资源"
      :message="deleteMessage"
      confirm-text="确认删除"
      :loading="deleting"
      @confirm="confirmDelete"
    />
  </div>
</template>

<style scoped>
.res-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 10px 0 18px;
}

.res-intro {
  margin: 8px 0 0;
  font-size: 13px;
  color: var(--c-text-2);
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  padding: 12px 16px;
}

.filter-tabs {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.filter-tab {
  padding: 6px 14px;
  border: none;
  border-radius: 999px;
  background: transparent;
  color: var(--c-text-2);
  font-size: 13.5px;
  transition: all var(--transition);
}

.filter-tab:hover {
  background: var(--c-surface-2);
  color: var(--c-accent);
}

.filter-tab.active {
  background: var(--c-accent-soft);
  color: var(--c-accent);
  font-weight: 600;
}

.search-input {
  width: 260px;
  max-width: 100%;
}

.result-count {
  margin: 16px 2px 12px;
  font-size: 12.5px;
  color: var(--c-text-3);
}

.count-hint {
  color: var(--c-text-3);
}

.share-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
  padding: 12px 16px;
  border-color: transparent;
  background: var(--c-danger-soft);
  font-size: 13px;
  color: var(--c-danger);
}

.resource-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
  gap: 14px;
}

.resource-card {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: inherit;
  transition: transform 0.22s ease, box-shadow 0.22s ease, border-color 0.22s ease;
}

.resource-card:hover {
  transform: translateY(-2px);
  border-color: var(--c-accent);
  box-shadow: 0 10px 24px rgba(36, 40, 48, 0.08);
}

/* 整卡主体是链接（新标签打开外站） */
.res-card-link {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  color: inherit;
}

/* 卡片头：白底 + 模糊的平台 logo 作为品牌背景 */
.res-cover {
  position: relative;
  height: 82px;
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  padding: 12px 16px;
  background: var(--c-surface);
  border-bottom: 1px solid var(--c-border);
  overflow: hidden;
}

.res-cover-logo {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transform: translate(-50%, -50%);
  filter: blur(1.5px);
  opacity: 0.7;
  pointer-events: none;
  user-select: none;
}

/* 小红书 logo 原图是正方形且撑满整张图，B站原图四周留白多；
   单独缩小小红书，让两者在卡片头里视觉大小一致 */
.res-cover-logo--xiaohongshu {
  transform: translate(-50%, -50%) scale(0.6);
}

/* 无平台 logo 的资源（知乎 / 贴吧 / 其他）：用大字水印占住卡片头 */
.res-cover-mark {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  font-size: 44px;
  font-weight: 800;
  line-height: 1;
  color: var(--c-accent);
  opacity: 0.16;
  pointer-events: none;
  user-select: none;
}

.res-cover-arrow {
  position: relative;
  font-size: 18px;
  color: var(--c-text-3);
  opacity: 0.7;
}

.res-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
  padding: 16px 18px 14px;
}

.res-title-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.platform-badge {
  flex: none;
  margin-top: 2px;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: #eef1f3;
  color: #5c636b;
}

.platform-badge--bilibili {
  background: #ffe4ef;
  color: #c92f6d;
}

.platform-badge--xiaohongshu {
  background: #ffe6e6;
  color: #c81f38;
}

.platform-badge--other {
  background: var(--c-accent-soft);
  color: var(--c-accent);
}

.res-title {
  font-size: 15.5px;
  font-weight: 700;
  line-height: 1.45;
  color: var(--c-text);
}

.res-summary {
  font-size: 13px;
  line-height: 1.65;
  color: var(--c-text-2);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.res-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

/* 卡片脚：作者 / 来源标签 / 日期 / 删除 */
.res-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 10px 18px 12px;
  border-top: 1px solid var(--c-border);
  font-size: 12px;
  color: var(--c-text-3);
}

.res-author {
  min-width: 0;
  overflow-wrap: anywhere;
}

.res-meta-right {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  flex-wrap: wrap;
  margin-left: auto;
}

.res-origin {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--c-accent-soft);
  color: var(--c-accent);
  font-size: 11px;
  font-weight: 600;
}

.res-origin--pick {
  background: #eef1f3;
  color: #5c636b;
}

.res-delete {
  padding: 2px 6px;
  border: none;
  border-radius: 6px;
  background: transparent;
  font: inherit;
  font-size: 12px;
  color: var(--c-text-3);
  cursor: pointer;
  transition: color var(--transition), background var(--transition);
}

.res-delete:hover {
  color: var(--c-danger);
  background: var(--c-danger-soft);
}

/* ---------- 分享资源弹窗 ---------- */
.share-mask {
  position: fixed;
  inset: 0;
  z-index: 1600;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(30, 34, 42, 0.42);
  backdrop-filter: blur(3px);
}

.share-dialog {
  width: min(480px, 100%);
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  padding: 22px 22px 20px;
  background: var(--c-surface);
  border-radius: 16px;
  box-shadow: var(--shadow-lg);
}

.share-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.share-title {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  color: var(--c-text);
}

.share-close {
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: none;
  border-radius: 8px;
  background: transparent;
  font-size: 20px;
  line-height: 1;
  color: var(--c-text-3);
  cursor: pointer;
  transition: color var(--transition), background var(--transition);
}

.share-close:hover {
  color: var(--c-text);
  background: var(--c-surface-2);
}

.share-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-top: 14px;
}

.form-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--c-text-2);
}

.form-label em {
  margin-left: 2px;
  font-style: normal;
  color: var(--c-danger);
}

.platform-options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.platform-option {
  padding: 6px 14px;
  border: 1px solid var(--c-border);
  border-radius: 999px;
  background: var(--c-surface);
  font: inherit;
  font-size: 13px;
  color: var(--c-text-2);
  cursor: pointer;
  transition: color var(--transition), border-color var(--transition), background var(--transition);
}

.platform-option:hover {
  border-color: var(--c-accent);
  color: var(--c-accent);
}

.platform-option.active {
  border-color: var(--c-accent);
  background: var(--c-accent-soft);
  color: var(--c-accent);
  font-weight: 600;
}

.form-error {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--c-danger);
}

.share-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 2px;
}

@media (max-width: 640px) {
  .resource-grid {
    grid-template-columns: 1fr;
  }

  .search-input {
    width: 100%;
  }

  .share-mask {
    padding: 16px;
  }

  .share-dialog {
    padding: 18px 16px 16px;
  }
}
</style>
