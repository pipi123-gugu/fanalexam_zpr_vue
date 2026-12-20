<script setup>
/**
 * 提示词交流（src/views/CommunityView.vue）
 * ------------------------------------------------------------
 * 页面职责：
 *   1. 公共社区（首要页面）：默认展示公共话题列表（section_id 为空）
 *   2. 分区讨论：顶部胶囊栏切换到用户创建的分区；分区广场可创建 / 加入分区
 *   3. 关键词搜索（命中标题或正文）
 *   4. 发起讨论：折叠式表单，发布到当前所在分区（或公共社区）
 *   5. 自己发的话题可在列表直接删除（二次确认）；管理员 demo 可置顶
 *   6. 消息提醒入口：贴主收到回复 / 评论被回复时的未读红点
 */
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import PaginationBar from '@/components/PaginationBar.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import ImageUploader from '@/components/ImageUploader.vue';
import ImageLightbox from '@/components/ImageLightbox.vue';
import { communityApi, promptApi } from '@/api';
import { authStore } from '@/stores/auth';
import { toast } from '@/stores/toast';

const route = useRoute();
const router = useRouter();

const PAGE_SIZE = 8;

/** 当前所在分区 id；0 表示公共社区 */
const currentSectionId = computed(() => {
  const value = Number(route.query.section);
  return Number.isFinite(value) && value > 0 ? value : 0;
});

const keyword = ref(typeof route.query.keyword === 'string' ? route.query.keyword : '');
const page = ref(Number(route.query.page) > 0 ? Number(route.query.page) : 1);

const list = ref([]);
const total = ref(0);
const totalPages = ref(1);
const loading = ref(false);
const errorMessage = ref('');

/** 分区列表（胶囊栏 + 当前分区信息卡） */
const sections = ref([]);

const currentSection = computed(
  () => sections.value.find((item) => Number(item.id) === currentSectionId.value) || null
);

/** 发帖表单：默认收起，点「发起讨论」展开 */
const formOpen = ref(false);
const form = reactive({ title: '', content: '', imageUrls: [], topicType: '经验分享', promptId: '' });
const TOPIC_TYPES = ['优化求助', '作品复现', '经验分享'];
const submitting = ref(false);

/** 可关联的提示词：公开的 + 自己私有的（后端按同一规则校验） */
const promptOptions = ref([]);
const promptKeyword = ref('');
const promptListOpen = ref(false);
const promptPickerRef = ref(null);

/** 按输入的关键字实时过滤候选标题 */
const filteredPromptOptions = computed(() => {
  const kw = promptKeyword.value.trim().toLowerCase();
  if (!kw) return promptOptions.value;
  return promptOptions.value.filter((item) => (item.title || '').toLowerCase().includes(kw));
});

/** 输入框内容变化时取消已选项，避免显示与提交值不一致 */
function onPromptInput() {
  form.promptId = '';
  promptListOpen.value = true;
}

/** 选中某个提示词：标题回填输入框，ID 存入表单 */
function selectPrompt(item) {
  form.promptId = String(item.id);
  promptKeyword.value = item.title;
  promptListOpen.value = false;
}

/** 点击空白处关闭候选列表 */
function onPromptDocClick(event) {
  if (promptListOpen.value && promptPickerRef.value && !promptPickerRef.value.contains(event.target)) {
    promptListOpen.value = false;
  }
}

async function fetchPromptOptions() {
  try {
    // 分页拉全部（后端单页上限 50），避免只显示前 50 条导致找不到目标提示词
    const first = await promptApi.list({ page: 1, pageSize: 50 });
    const all = [...first.data.list];
    const totalPages = first.data.totalPages || 1;
    for (let p = 2; p <= totalPages; p += 1) {
      const res = await promptApi.list({ page: p, pageSize: 50 });
      all.push(...res.data.list);
    }
    promptOptions.value = all;
  } catch (error) {
    /* 下拉加载失败不阻断发帖，只是没有可选项 */
  }
}
const titleMax = 80;
const contentMax = 5000;

/** 删除确认弹窗状态 */
const deleteTarget = ref(null);
const deleting = ref(false);

/** 灯箱：按话题图组打开，点击缩略图在同帖图片间切换 */
const lightboxIndex = ref(-1);
const lightboxImages = ref([]);
function openLightbox(urls, index = 0) {
  const arr = Array.isArray(urls) ? urls.filter(Boolean) : (urls ? [urls] : []);
  if (!arr.length) return;
  lightboxImages.value = arr;
  lightboxIndex.value = index;
}

/** 管理员（demo）：可置顶话题 */
const isAdmin = computed(() => authStore.state.user?.username === 'demo');

/** 置顶操作进行中的话题 id，防止重复点击 */
const pinningId = ref(null);

const hasFilter = computed(() => Boolean(keyword.value.trim()));

function syncQuery() {
  const query = {};
  if (currentSectionId.value) query.section = String(currentSectionId.value);
  if (keyword.value.trim()) query.keyword = keyword.value.trim();
  if (page.value > 1) query.page = String(page.value);
  router.replace({ name: 'community', query });
}

/** 拉取分区列表（刷新未读数，切换后红点即时消失） */
async function fetchSections() {
  try {
    const res = await communityApi.listSections();
    sections.value = res.data.sections;
  } catch (error) {
    /* 分区加载失败不影响公共话题列表 */
  }
}

async function fetchList(resetPage = false) {
  if (resetPage) page.value = 1;

  loading.value = true;
  errorMessage.value = '';
  syncQuery();

  try {
    const params = {
      keyword: keyword.value.trim(),
      page: page.value,
      pageSize: PAGE_SIZE,
    };
    if (currentSectionId.value) params.section_id = currentSectionId.value;

    const res = await communityApi.list(params);
    list.value = res.data.list;
    total.value = res.data.total;
    totalPages.value = res.data.totalPages;
  } catch (error) {
    errorMessage.value = error.message;
    list.value = [];
  } finally {
    loading.value = false;
  }
}

function handleSearch() {
  fetchList(true);
}

function handleReset() {
  keyword.value = '';
  fetchList(true);
}

function handlePageChange(target) {
  page.value = target;
  fetchList();
  window.scrollTo({ top: 200, behavior: 'smooth' });
}

/** 切换到某个分区；0 = 公共社区 */
function goSection(id) {
  const nextQuery = {};
  if (id) nextQuery.section = String(id);
  router.push({ name: 'community', query: nextQuery });
}

/** 社区切换下拉：当前按钮显示所在社区名，点击展开全部社区列表 */
const sectionMenuOpen = ref(false);
const sectionSwitcherRef = ref(null);
function pickSection(id) {
  sectionMenuOpen.value = false;
  if (Number(id) !== currentSectionId.value) goSection(id);
}
/** 点击下拉外部区域时收起菜单 */
function onDocClick(event) {
  if (sectionMenuOpen.value && sectionSwitcherRef.value && !sectionSwitcherRef.value.contains(event.target)) {
    sectionMenuOpen.value = false;
  }
}

/** 加入 / 退出分区 */
async function handleJoin(section) {
  if (!authStore.isLoggedIn.value) {
    toast.info('请先登录后再加入分区');
    router.push({ name: 'login', query: { redirect: route.fullPath } });
    return;
  }
  try {
    const res = await communityApi.toggleSectionJoin(section.id);
    toast.success(res.data.joined ? `已加入「${section.name}」` : `已退出「${section.name}」`);
    await fetchSections();
  } catch (error) {
    toast.error(error.message);
  }
}

/** 点「发起讨论」：未登录先去登录（登录后回来），已登录展开表单 */
function toggleForm() {
  if (!authStore.isLoggedIn.value) {
    toast.info('请先登录后再发起讨论');
    router.push({ name: 'login', query: { redirect: route.fullPath } });
    return;
  }
  formOpen.value = !formOpen.value;
  if (formOpen.value) fetchPromptOptions();
}

/** 发布框统一交互：Enter 发送，Shift+Enter 换行，中文输入法选字中的回车不发送 */
function onTopicKeydown(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  submitTopic();
}

async function submitTopic() {
  if (submitting.value) return;

  const title = form.title.trim();
  const content = form.content.trim();
  if (!title) {
    toast.error('请填写话题标题');
    return;
  }
  if (!content) {
    toast.error('请填写话题内容');
    return;
  }

  submitting.value = true;
  try {
    const payload = { title, content, topic_type: form.topicType };
    if (form.promptId !== '') payload.prompt_id = Number(form.promptId);
    if (currentSectionId.value) payload.section_id = currentSectionId.value;
    if (form.imageUrls.length) payload.image_urls = [...form.imageUrls];

    const res = await communityApi.createTopic(payload);
    toast.success('话题发布成功');
    formOpen.value = false;
    form.title = '';
    form.content = '';
    form.imageUrls = [];
    form.topicType = '经验分享';
    form.promptId = '';
    promptKeyword.value = '';
    await fetchSections();
    // 发布成功后跳到新话题的详情页，衔接最自然
    router.push({ name: 'community-detail', params: { id: res.data.topic.id } });
  } catch (error) {
    toast.error(error.message);
  } finally {
    submitting.value = false;
  }
}

function askDelete(topic) {
  deleteTarget.value = topic;
}

/** 管理员置顶 / 取消置顶 */
async function handlePin(topic) {
  if (pinningId.value) return;
  pinningId.value = topic.id;
  try {
    await communityApi.setPin(topic.id, !topic.is_pinned);
    toast.success(topic.is_pinned ? '已取消置顶' : '话题已置顶');
    fetchList();
  } catch (error) {
    toast.error(error.message);
  } finally {
    pinningId.value = null;
  }
}

async function handleDelete() {
  if (!deleteTarget.value) return;

  deleting.value = true;
  try {
    await communityApi.removeTopic(deleteTarget.value.id);
    toast.success('话题已删除');
    deleteTarget.value = null;
    fetchList();
    fetchSections();
  } catch (error) {
    toast.error(error.message);
  } finally {
    deleting.value = false;
  }
}

// 当前分区切换（胶囊 / 浏览器前进后退）→ 重新拉列表
watch(
  () => route.query.section,
  () => {
    keyword.value = typeof route.query.keyword === 'string' ? route.query.keyword : '';
    page.value = 1;
    fetchList();
  }
);

onMounted(async () => {
  await Promise.all([fetchSections(), fetchList()]);
  document.addEventListener('click', onDocClick);
  document.addEventListener('click', onPromptDocClick);
});
onBeforeUnmount(() => {
  document.removeEventListener('click', onDocClick);
  document.removeEventListener('click', onPromptDocClick);
});
</script>

<template>
  <div class="page">
    <div class="container">
      <!-- 页头 -->
      <section class="page-head">
        <div class="page-heading">
          <h1 class="page-title">提示词交流</h1>
        </div>
      </section>

      <!-- 分区胶囊导航：社区切换器 + 分区广场/发起讨论 同一行 -->
      <nav class="section-bar" aria-label="社区分区导航">
        <div class="section-switcher" ref="sectionSwitcherRef">
          <button
            class="sec-pill section-switcher-btn"
            type="button"
            :aria-expanded="sectionMenuOpen"
            @click="sectionMenuOpen = !sectionMenuOpen"
          >
            <span class="switcher-name">{{ currentSection ? currentSection.name : '公共社区' }}</span>
            <span class="switcher-caret" :class="{ 'is-open': sectionMenuOpen }" aria-hidden="true">▾</span>
          </button>
          <div v-if="sectionMenuOpen" class="section-menu">
            <button
              class="section-menu-item"
              :class="{ 'is-current': !currentSectionId }"
              type="button"
              @click="pickSection(0)"
            >
              公共社区
            </button>
            <button
              v-for="sec in sections"
              :key="sec.id"
              class="section-menu-item"
              :class="{ 'is-current': currentSectionId === Number(sec.id) }"
              type="button"
              @click="pickSection(sec.id)"
            >
              {{ sec.name }}
            </button>
          </div>
        </div>
        <div class="head-actions">
          <router-link to="/community/sections" class="btn btn-ghost">分区广场</router-link>
          <button class="btn btn-primary" type="button" @click="toggleForm">
            {{ formOpen ? '收起表单' : '＋ 发起讨论' }}
          </button>
        </div>
      </nav>

      <!-- 当前分区信息卡（在分区里才显示） -->
      <section v-if="currentSection" class="card section-banner">
        <div class="section-banner-main">
          <div class="section-banner-title">
            <h2 class="section-banner-name">{{ currentSection.name }}</h2>
            <span class="section-owner">吧主 {{ currentSection.owner_name }}</span>
          </div>
          <p class="section-banner-desc">
            {{ currentSection.description || '这个分区还没有简介，来发第一帖吧' }}
          </p>
          <div class="section-banner-stats">
            <span>{{ currentSection.member_count }} 位成员</span>
            <span class="stat-dot">·</span>
            <span>{{ currentSection.topic_count }} 个话题</span>
          </div>
        </div>
        <button
          class="btn section-join-btn"
          :class="currentSection.joined ? 'btn-ghost' : 'btn-primary'"
          type="button"
          @click="handleJoin(currentSection)"
        >
          {{ currentSection.joined ? '已加入 · 退出' : '＋ 加入分区' }}
        </button>
      </section>

      <!-- 发帖表单（折叠式） -->
      <section v-if="formOpen" class="card topic-form">
        <p class="form-scope">
          发布到：
          <strong v-if="currentSection"># {{ currentSection.name }}</strong>
          <strong v-else>公共社区</strong>
          <span class="form-scope-hint">（当前所在板块，切换上方分区可发到其他分区）</span>
        </p>
        <div class="field">
          <label class="label">
            话题标题 <span class="req">*</span>
            <span class="char-count">{{ form.title.length }}/{{ titleMax }}</span>
          </label>
          <input
            v-model="form.title"
            class="input"
            type="text"
            :maxlength="titleMax"
            placeholder="一句话说清你想讨论的提示词问题，例如：怎么让提示词稳定输出 JSON？"
          />
        </div>
        <div class="field">
          <label class="label">
            话题内容 <span class="req">*</span>
            <span class="char-count">{{ form.content.length }}/{{ contentMax }}</span>
          </label>
          <textarea
            v-model="form.content"
            class="textarea"
            rows="6"
            :maxlength="contentMax"
            placeholder="贴出你的提示词原文、模型返回结果与想优化的点，越具体别人越好回答…（Enter 发送，Shift+Enter 换行）"
            @keydown="onTopicKeydown"
          ></textarea>
        </div>
        <div class="field">
          <label class="label">话题类型 <span class="req">*</span></label>
          <select v-model="form.topicType" class="input">
            <option v-for="type in TOPIC_TYPES" :key="type" :value="type">{{ type }}</option>
          </select>
        </div>
        <div class="field prompt-picker" ref="promptPickerRef">
          <label class="label">关联提示词（可选）</label>
          <input
            v-model="promptKeyword"
            class="input"
            type="text"
            autocomplete="off"
            placeholder="输入标题搜索并选择提示词"
            @input="onPromptInput"
            @focus="promptListOpen = true"
          />
          <ul v-if="promptListOpen && filteredPromptOptions.length" class="prompt-list">
            <li
              v-for="item in filteredPromptOptions"
              :key="item.id"
              class="prompt-list-item"
              :class="{ selected: form.promptId === String(item.id) }"
              @click="selectPrompt(item)"
            >
              {{ item.title }}
            </li>
          </ul>
          <p v-else-if="promptListOpen && promptKeyword.trim() && !filteredPromptOptions.length" class="prompt-list-empty">
            没有匹配的提示词
          </p>
        </div>
        <div class="field">
          <label class="label">配图（可选，最多 9 张）</label>
          <ImageUploader v-model="form.imageUrls" />
        </div>
        <div class="form-actions">
          <button
            class="btn btn-primary"
            type="button"
            :disabled="submitting"
            @click="submitTopic"
          >
            <span v-if="submitting" class="spinner spinner--sm"></span>
            {{ submitting ? '发布中…' : '发布话题' }}
          </button>
        </div>
      </section>

      <!-- 搜索栏 -->
      <section class="search-bar card">
        <form class="search-box" @submit.prevent="handleSearch">
          <span class="search-icon" aria-hidden="true">⌕</span>
          <input
            v-model="keyword"
            class="search-input"
            type="search"
            :placeholder="
              currentSection
                ? `在「${currentSection.name}」中搜索话题…`
                : '搜索公共社区的话题标题或内容…'
            "
            maxlength="50"
          />
          <button class="btn btn-primary btn-sm" type="submit">搜索</button>
        </form>
        <button
          v-if="hasFilter"
          class="btn btn-ghost btn-sm"
          type="button"
          @click="handleReset"
        >
          重置
        </button>
      </section>

      <!-- 结果统计 -->
      <div class="result-meta">
        <span v-if="loading" class="row muted">
          <span class="spinner spinner--sm"></span> 正在加载…
        </span>
        <span v-else class="muted">
          共 <strong class="count">{{ total }}</strong> 个话题
          <template v-if="currentSection"> · 分区「{{ currentSection.name }}」</template>
          <template v-if="hasFilter">（已按关键词筛选）</template>
        </span>
      </div>

      <!-- 错误态 -->
      <div v-if="errorMessage && !loading" class="card error-card">
        <p class="error-title">话题列表加载失败</p>
        <p class="error-desc">{{ errorMessage }}</p>
        <button class="btn btn-ghost btn-sm" type="button" @click="fetchList()">重新加载</button>
      </div>

      <!-- 加载骨架 -->
      <div v-else-if="loading && list.length === 0" class="topic-list">
        <div v-for="n in 4" :key="n" class="card skeleton-card">
          <div class="skeleton" style="width: 60%; height: 20px"></div>
          <div class="skeleton" style="width: 100%; height: 12px"></div>
          <div class="skeleton" style="width: 80%; height: 12px"></div>
        </div>
      </div>

      <!-- 话题列表 -->
      <div v-else-if="list.length > 0" class="topic-list">
        <router-link
          v-for="topic in list"
          :key="topic.id"
          :to="{ name: 'community-detail', params: { id: topic.id } }"
          class="topic-card"
        >
          <div class="topic-main">
            <h3 class="topic-title">
              <span v-if="topic.is_pinned" class="pinned-badge">置顶</span>
              <span v-if="topic.section_name" class="topic-section-badge"># {{ topic.section_name }}</span>
              <span v-if="topic.topic_type" class="topic-type-badge">{{ topic.topic_type }}</span>
              {{ topic.title }}
            </h3>
            <p class="topic-summary">{{ topic.summary || '（无正文摘要）' }}</p>
            <div v-if="topic.image_urls && topic.image_urls.length" class="topic-thumbs">
              <img
                v-for="(img, imgIdx) in topic.image_urls"
                :key="imgIdx"
                class="topic-thumb zoomable"
                :src="img"
                alt="话题配图，点击放大"
                title="点击放大查看 / 下载"
                @click.prevent.stop="openLightbox(topic.image_urls, imgIdx)"
              />
            </div>
            <footer class="topic-foot">
              <span class="topic-author">
                <span class="topic-avatar">
                  <img
                    v-if="topic.author_avatar_url"
                    class="avatar-img"
                    :src="topic.author_avatar_url"
                    :alt="topic.author_name"
                  />
                  <template v-else>{{ (topic.author_name || '?').charAt(0).toUpperCase() }}</template>
                </span>
                {{ topic.author_name }}
              </span>
              <span class="topic-meta">
              <router-link
                v-if="topic.prompt_id"
                :to="{ name: 'prompt-detail', params: { id: topic.prompt_id } }"
                class="topic-prompt-link"
                title="查看关联的提示词"
              >
                关联提示词 · {{ topic.prompt_title || '点击查看' }}
              </router-link>
                <span :title="topic.create_time">{{ topic.create_time?.slice(0, 16) }}</span>
                <span v-if="topic.last_reply_time" class="topic-replied">
                  最后回复 {{ topic.last_reply_time?.slice(5, 16) }}
                </span>
              </span>
            </footer>
          </div>

          <div class="topic-side">
            <span class="reply-count" :class="{ 'reply-count--hot': topic.reply_count > 0 }">
              {{ topic.reply_count }}
            </span>
            <span class="reply-label">回复</span>
          </div>

          <!-- 管理员：置顶 / 取消置顶 -->
          <button
            v-if="isAdmin"
            class="topic-pin"
            type="button"
            :title="topic.is_pinned ? '取消置顶' : '置顶这个话题'"
            @click.prevent.stop="handlePin(topic)"
          >
            <span v-if="pinningId === topic.id" class="spinner spinner--sm"></span>
            {{ topic.is_pinned ? '取消置顶' : '置顶' }}
          </button>

          <!-- 自己的话题：列表上直接给删除入口 -->
          <button
            v-if="topic.is_mine"
            class="topic-delete"
            type="button"
            title="删除这个话题"
            @click.prevent.stop="askDelete(topic)"
          >
            删除
          </button>
        </router-link>
      </div>

      <!-- 空状态 -->
      <div v-else class="card empty">
        <div class="empty-icon">{{ hasFilter ? '⌕' : '◇' }}</div>
        <p class="empty-title">
          {{
            hasFilter
              ? '没有找到匹配的话题'
              : currentSection
                ? `「${currentSection.name}」还没有讨论`
                : '公共社区还没有讨论'
          }}
        </p>
        <p class="hint">
          {{
            hasFilter
              ? '试试更换关键词搜索'
              : currentSection
                ? '来发第一帖，为这个分区开个头'
                : '发起第一个讨论，让同学看到你的问题'
          }}
        </p>
        <div class="empty-actions">
          <button v-if="hasFilter" class="btn btn-ghost btn-sm" type="button" @click="handleReset">
            清除搜索
          </button>
          <button v-else class="btn btn-primary btn-sm" type="button" @click="toggleForm">
            ＋ 发起讨论
          </button>
        </div>
      </div>

      <!-- 分页 -->
      <PaginationBar
        :page="page"
        :total-pages="totalPages"
        :total="total"
        @update:page="handlePageChange"
      />
    </div>

    <!-- 删除话题确认弹窗 -->
    <ConfirmDialog
      v-model="deleteTarget"
      title="删除话题"
      :message="`确定删除「${deleteTarget?.title || ''}」吗？话题下的全部回复也会一并删除，操作不可恢复。`"
      confirm-text="确认删除"
      :loading="deleting"
      @confirm="handleDelete"
    />

    <!-- 图片放大灯箱 -->
    <ImageLightbox v-model="lightboxIndex" :images="lightboxImages" />
  </div>
</template>

<style scoped>
.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 10px 0 8px;
  margin-bottom: 8px;
}

.page-heading {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.page-title {
  margin: 0;
  font-size: 26px;
  font-weight: 750;
  letter-spacing: -0.4px;
}

.head-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  margin-left: auto;
}

/* ---------------- 分区胶囊导航 ---------------- */
.section-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: nowrap;
  padding: 2px 2px 8px;
  margin-bottom: 12px;
}

.sec-pill {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  background: var(--c-surface);
  color: var(--c-text-2);
  font-size: 13px;
  font-family: inherit;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.2s ease;
}

.sec-pill:hover {
  color: var(--c-accent);
  border-color: var(--c-accent);
  background: var(--c-accent-soft);
}

.sec-pill.is-active {
  background: var(--c-primary);
  border-color: var(--c-primary);
  color: #fff;
  font-weight: 600;
  box-shadow: 0 4px 12px rgba(36, 40, 48, 0.24);
}

/* ---------------- 社区切换器 ---------------- */
.section-switcher {
  position: relative;
  flex: none;
}

.section-switcher-btn {
  background: var(--c-primary);
  border-color: var(--c-primary);
  color: #fff;
  font-weight: 600;
  box-shadow: 0 4px 12px rgba(36, 40, 48, 0.24);
}

.section-switcher-btn:hover {
  background: var(--c-primary-dark, var(--c-primary));
  border-color: var(--c-primary);
  color: #fff;
}

.switcher-name {
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.switcher-caret {
  font-size: 11px;
  line-height: 1;
  transition: transform 0.2s ease;
}

.switcher-caret.is-open {
  transform: rotate(180deg);
}

.section-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 30;
  min-width: 180px;
  max-height: 320px;
  overflow-y: auto;
  padding: 6px;
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: 12px;
  box-shadow: 0 12px 32px rgba(36, 40, 48, 0.16);
}

.section-menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 8px 12px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--c-text-2);
  font-size: 13px;
  font-family: inherit;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}

.section-menu-item:hover {
  background: var(--c-accent-soft);
  color: var(--c-accent);
}

.section-menu-item.is-current {
  color: var(--c-accent);
  font-weight: 600;
}

.section-menu-item.is-current::after {
  content: '✓';
  color: var(--c-accent);
}

/* ---------------- 当前分区信息卡 ---------------- */
.section-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 16px 18px;
  margin-bottom: 16px;
  background: linear-gradient(180deg, #fafbfc 0%, #eef1f3 100%);
  border-color: #e4e8ea;
}

.section-banner-main {
  min-width: 0;
  flex: 1 1 320px;
}

.section-banner-title {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
}

.section-banner-name {
  margin: 0;
  font-size: 18px;
  font-weight: 720;
  color: var(--c-text);
}

.section-owner {
  font-size: 12px;
  color: var(--c-text-3);
}

.section-banner-desc {
  margin: 4px 0 0;
  font-size: 13px;
  color: var(--c-text-2);
  line-height: 1.6;
}

.section-banner-stats {
  margin-top: 6px;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--c-text-3);
}

.stat-dot {
  opacity: 0.6;
}

.section-join-btn {
  flex: none;
  height: 36px;
  padding: 0 16px;
  font-size: 13px;
}

/* ---------------- 发帖表单 ---------------- */
.topic-form {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding: 18px 20px;
  margin-bottom: 18px;
}

.form-scope {
  margin: 0;
  font-size: 13px;
  color: var(--c-text-2);
}

.form-scope strong {
  color: var(--c-accent);
}

.form-scope-hint {
  margin-left: 4px;
  font-size: 12px;
  color: var(--c-text-3);
}

.char-count {
  float: right;
  font-size: 11.5px;
  font-weight: 400;
  color: var(--c-text-3);
}

/* 可搜索的关联提示词选择框 */
.prompt-picker {
  position: relative;
}

.prompt-list {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  z-index: 30;
  max-height: 220px;
  overflow-y: auto;
  margin: 4px 0 0;
  padding: 4px;
  list-style: none;
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: 10px;
  box-shadow: 0 12px 32px rgba(30, 34, 42, 0.14);
}

.prompt-list-item {
  padding: 8px 10px;
  border-radius: 7px;
  font-size: 13px;
  color: var(--c-text);
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.prompt-list-item:hover {
  background: var(--c-surface-2);
}

.prompt-list-item.selected {
  color: var(--c-accent);
  background: var(--c-accent-soft);
}

.prompt-list-empty {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  z-index: 30;
  margin: 4px 0 0;
  padding: 10px;
  font-size: 12.5px;
  color: var(--c-text-2);
  text-align: center;
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: 10px;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
}

/* ---------------- 搜索栏 ---------------- */
.search-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  margin-bottom: 18px;
}

.search-box {
  flex: 1 1 320px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 4px 4px 12px;
  border: 1px solid var(--c-border-strong);
  border-radius: 10px;
  background: var(--c-surface);
  transition: all var(--transition);
}

.search-box:focus-within {
  border-color: var(--c-accent);
  box-shadow: 0 0 0 3px rgba(6, 66, 50, 0.16);
}

.search-icon {
  color: var(--c-text-3);
  font-size: 17px;
  line-height: 1;
}

.search-input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font-family: inherit;
  font-size: 14px;
  color: var(--c-text);
  padding: 6px 0;
}

.search-input::placeholder {
  color: #9aa3ad;
}

.search-input::-webkit-search-cancel-button {
  appearance: none;
}

/* ---------------- 结果统计 ---------------- */
.result-meta {
  margin-bottom: 14px;
  font-size: 13px;
}

.count {
  color: var(--c-accent);
  font-size: 15px;
}

.muted {
  color: var(--c-text-3);
}

/* ---------------- 话题列表 ---------------- */
.topic-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.topic-card {
  position: relative;
  display: flex;
  gap: 16px;
  align-items: stretch;
  padding: 16px 18px;
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  color: inherit;
  transition: transform var(--transition), box-shadow var(--transition),
    border-color var(--transition);
}

.topic-card:hover {
  transform: translateY(-2px);
  border-color: var(--c-accent);
  box-shadow: 0 10px 24px rgba(36, 40, 48, 0.08);
}

.topic-main {
  flex: 1;
  min-width: 0;
}

.topic-title {
  margin: 0 0 6px;
  font-size: 15.5px;
  font-weight: 650;
  line-height: 1.45;
  color: var(--c-text);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

/* 管理员置顶徽章 */
.pinned-badge {
  display: inline-block;
  padding: 1px 7px;
  margin-right: 6px;
  border-radius: 4px;
  background: var(--c-primary);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  vertical-align: 2px;
}

/* 分区徽章：低饱和蓝灰，区别于置顶 */
.topic-section-badge {
  display: inline-block;
  padding: 1px 7px;
  margin-right: 6px;
  border-radius: 4px;
  background: #eef1f3;
  border: 1px solid #e4e8ea;
  color: #5c636b;
  font-size: 11px;
  font-weight: 600;
  vertical-align: 1px;
}

.topic-type-badge {
  display: inline-block;
  padding: 1px 7px;
  margin-right: 6px;
  border-radius: 4px;
  background: var(--c-accent-soft);
  color: var(--c-accent);
  font-size: 11px;
  font-weight: 600;
  vertical-align: 1px;
}

.topic-prompt-link {
  color: var(--c-accent);
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 管理员置顶按钮：悬停卡片右上角出现（与删除按钮同排左侧） */
.topic-pin {
  position: absolute;
  top: 10px;
  right: 62px;
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid var(--c-accent);
  background: var(--c-accent-soft);
  font-size: 11.5px;
  color: var(--c-accent);
  cursor: pointer;
  opacity: 0;
  transition: all var(--transition);
}

.topic-thumbs {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 6px 0 2px;
}

.topic-thumb {
  /* 1:1 正方形缩略图，cover 裁切；点击灯箱看原图比例 */
  display: block;
  width: 108px;
  height: 108px;
  border-radius: 10px;
  border: 1px solid #e4e8ea;
  object-fit: cover;
}

/* 配图可点击放大 */
.zoomable {
  cursor: zoom-in;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}

.zoomable:hover {
  border-color: #cdd4d8;
  box-shadow: 0 4px 16px rgba(36, 40, 48, 0.1);
}

.topic-card:hover .topic-pin {
  opacity: 1;
}

.topic-pin:hover {
  background: var(--c-accent-bright);
}

/* 触屏设备没有 hover：直接常显 */
@media (hover: none) {
  .topic-pin {
    opacity: 1;
  }
}

.topic-summary {
  margin: 0 0 10px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--c-text-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.topic-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--c-text-3);
}

.topic-author {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.topic-avatar {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-size: 10px;
  font-weight: 700;
  color: #fff;
  background: linear-gradient(135deg, #3a3e45, #3a3e45);
  flex: none;
  overflow: hidden;
}

.avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.topic-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.topic-replied {
  color: var(--c-accent);
}

/* 右侧回复数徽章 */
.topic-side {
  flex: none;
  width: 52px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  border-left: 1px dashed var(--c-border);
  padding-left: 14px;
}

.reply-count {
  font-size: 17px;
  font-weight: 750;
  color: var(--c-text-3);
  font-variant-numeric: tabular-nums;
}

.reply-count--hot {
  color: var(--c-accent);
}

.reply-label {
  font-size: 11px;
  color: var(--c-text-3);
}

/* 自己话题的删除按钮（悬停卡片右上角出现） */
.topic-delete {
  position: absolute;
  top: 10px;
  right: 12px;
  padding: 2px 9px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  background: var(--c-surface);
  font-size: 11.5px;
  color: var(--c-text-3);
  cursor: pointer;
  opacity: 0;
  transition: all var(--transition);
}

.topic-card:hover .topic-delete {
  opacity: 1;
}

.topic-delete:hover {
  color: #a83c2c;
  border-color: rgba(168, 60, 44, 0.35);
  background: rgba(168, 60, 44, 0.06);
}

/* 触屏设备没有 hover：直接常显删除按钮 */
@media (hover: none) {
  .topic-delete {
    opacity: 1;
  }
}

.empty-actions {
  margin-top: 16px;
  display: flex;
  justify-content: center;
}

/* ---------------- 骨架 / 错误 ---------------- */
.skeleton-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 20px;
  min-height: 110px;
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

@media (max-width: 640px) {
  .page-head {
    padding-top: 18px;
  }

  .page-title {
    font-size: 22px;
  }

  .section-bar {
    flex-wrap: wrap;
    overflow-x: visible;
  }

  .head-actions .btn {
    height: 36px;
    padding: 0 12px;
    font-size: 13px;
  }

  .topic-side {
    width: 44px;
    padding-left: 10px;
  }

  .reply-count {
    font-size: 15px;
  }
}
</style>
