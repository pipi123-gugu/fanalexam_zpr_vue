<script setup>
/**
 * 首页 / 提示词广场（src/views/HomeView.vue）
 * ------------------------------------------------------------
 * 页面职责：
 *   1. 关键词搜索（命中标题或正文，后端 LIKE 实现）
 *   2. 平台筛选下拉（差异化功能 2：只做标签过滤，不调用任何平台接口）
 *   3. 分页展示
 *   4. 加载态 / 空状态 / 错误态
 *
 * 数据来源：GET /api/prompts
 *   未登录 → 只返回公开提示词
 *   已登录 → 公开的 + 自己的私有提示词（后端 WHERE 条件保证）
 */
import { ref, reactive, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import PromptCard from '@/components/PromptCard.vue';
import PaginationBar from '@/components/PaginationBar.vue';
import { promptApi } from '@/api';
import { authStore } from '@/stores/auth';
import { toast } from '@/stores/toast';

const route = useRoute();
const router = useRouter();

const PAGE_SIZE = 9;

/** 筛选条件：初值从地址栏读取，方便复制链接直接定位到某个筛选结果 */
const filters = reactive({
  keyword: typeof route.query.keyword === 'string' ? route.query.keyword : '',
  platform: typeof route.query.platform === 'string' ? route.query.platform : '',
  category: typeof route.query.category === 'string' ? route.query.category : '',
});

const page = ref(Number(route.query.page) > 0 ? Number(route.query.page) : 1);

const list = ref([]);
const total = ref(0);
const totalPages = ref(1);
const loading = ref(false);
const errorMessage = ref('');

/** 下拉选项从后端取，保证与后端校验白名单一致 */
const platforms = ref(['扣子', '腾讯元器', '通用大模型']);
const categories = ref(['RAG 知识库', '智能体', '代码提示词', '文本创作', '数据分析']);

/** 是否有任何筛选条件，用于空状态的文案区分 */
const hasFilter = computed(
  () => Boolean(filters.keyword.trim() || filters.platform || filters.category)
);

/** 把当前筛选条件写回地址栏（刷新/分享后能还原） */
function syncQuery() {
  const query = {};
  if (filters.keyword.trim()) query.keyword = filters.keyword.trim();
  if (filters.platform) query.platform = filters.platform;
  if (filters.category) query.category = filters.category;
  if (page.value > 1) query.page = String(page.value);
  router.replace({ name: 'home', query });
}

/**
 * 拉取列表
 * @param {boolean} resetPage 筛选条件变化时回到第 1 页
 */
async function fetchList(resetPage = false) {
  if (resetPage) page.value = 1;

  loading.value = true;
  errorMessage.value = '';
  syncQuery();

  try {
    const res = await promptApi.list({
      keyword: filters.keyword.trim(),
      platform: filters.platform,
      category: filters.category,
      page: page.value,
      pageSize: PAGE_SIZE,
    });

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

/** 平台下拉变更：立即查询（体验上比再点一次搜索更顺） */
function handlePlatformChange() {
  fetchList(true);
}

function handleCategoryChange() {
  fetchList(true);
}

/** 搜索：由表单提交或按钮触发 */
function handleSearch() {
  fetchList(true);
}

/** 重置所有筛选 */
function handleReset() {
  filters.keyword = '';
  filters.platform = '';
  filters.category = '';
  fetchList(true);
}

/** 翻页 */
function handlePageChange(target) {
  page.value = target;
  fetchList();
  // 翻页后滚回列表顶部，避免停在页面底部
  window.scrollTo({ top: 220, behavior: 'smooth' });
}

onMounted(async () => {
  fetchList();
  // 下拉选项单独请求，失败也不影响列表展示（用默认值兜底）
  try {
    const res = await promptApi.options();
    platforms.value = res.data.platforms;
    categories.value = res.data.categories;
  } catch (error) {
    /* 静默失败：保留默认选项 */
  }
});
</script>

<template>
  <div class="page">
    <div class="container">
      <!-- 顶部介绍 -->
      <section class="hero">
        <div class="hero-text">
          <span class="hero-kicker">提示词素材库</span>
          <h1 class="hero-title">同学，你想要的提示词或许在这里</h1>
        </div>
        <!-- 发布入口只保留顶栏一个，这里只给未登录用户一个登录引导 -->
        <div class="hero-actions">
          <router-link v-if="!authStore.isLoggedIn.value" to="/login" class="btn btn-ghost">
            登录后发布提示词
          </router-link>
        </div>
      </section>

      <!-- 筛选栏 -->
      <section class="filter-bar card">
        <form class="search-box" @submit.prevent="handleSearch">
          <span class="search-icon" aria-hidden="true">⌕</span>
          <input
            v-model="filters.keyword"
            class="search-input"
            type="search"
            placeholder="搜索标题或正文关键词…"
            maxlength="50"
          />
          <button class="btn btn-primary btn-sm" type="submit">搜索</button>
        </form>

        <div class="filter-selects">
          <!-- 差异化功能 2：平台筛选下拉 -->
          <label class="filter-item">
            <span class="filter-label">适配平台</span>
            <select v-model="filters.platform" class="select" @change="handlePlatformChange">
              <option value="">全部平台</option>
              <option v-for="item in platforms" :key="item" :value="item">{{ item }}</option>
            </select>
          </label>

          <label class="filter-item">
            <span class="filter-label">分类</span>
            <select v-model="filters.category" class="select" @change="handleCategoryChange">
              <option value="">全部分类</option>
              <option v-for="item in categories" :key="item" :value="item">{{ item }}</option>
            </select>
          </label>

          <button
            v-if="hasFilter"
            class="btn btn-ghost btn-sm reset-btn"
            type="button"
            @click="handleReset"
          >
            重置筛选
          </button>
        </div>
      </section>

      <!-- 结果统计 -->
      <div class="result-meta">
        <span v-if="loading" class="row muted">
          <span class="spinner spinner--sm"></span> 正在加载…
        </span>
        <span v-else class="muted">
          共 <strong class="count">{{ total }}</strong> 条提示词
          <template v-if="hasFilter">（已按条件筛选）</template>
        </span>
      </div>

      <!-- 错误态 -->
      <div v-if="errorMessage && !loading" class="card error-card">
        <p class="error-title">列表加载失败</p>
        <p class="error-desc">{{ errorMessage }}</p>
        <button class="btn btn-ghost btn-sm" type="button" @click="fetchList()">重新加载</button>
      </div>

      <!-- 加载骨架 -->
      <div v-else-if="loading && list.length === 0" class="prompt-grid">
        <div v-for="n in 6" :key="n" class="card skeleton-card">
          <div class="skeleton" style="width: 90px; height: 20px"></div>
          <div class="skeleton" style="width: 75%; height: 18px"></div>
          <div class="skeleton" style="width: 100%; height: 12px"></div>
          <div class="skeleton" style="width: 60%; height: 12px"></div>
        </div>
      </div>

      <!-- 列表 -->
      <div v-else-if="list.length > 0" class="prompt-grid">
        <PromptCard v-for="item in list" :key="item.id" :prompt="item" />
      </div>

      <!-- 空状态 -->
      <div v-else class="card empty">
        <div class="empty-icon">{{ hasFilter ? '⌕' : '◇' }}</div>
        <p class="empty-title">{{ hasFilter ? '没有找到匹配的提示词' : '素材库还是空的' }}</p>
        <p class="hint">
          {{
            hasFilter
              ? '试试更换关键词，或把平台筛选切回「全部平台」'
              : '发布第一条提示词，开始积累你的课程素材'
          }}
        </p>
        <div class="empty-actions">
          <button v-if="hasFilter" class="btn btn-ghost btn-sm" type="button" @click="handleReset">
            清除筛选
          </button>
          <router-link v-else to="/create" class="btn btn-primary btn-sm">去发布</router-link>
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
  </div>
</template>

<style scoped>
/* ---------------- 顶部介绍 ---------------- */
.hero {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  flex-wrap: wrap;
  padding: 26px 0 24px;
}

.hero-kicker {
  display: inline-block;
  padding: 3px 10px;
  border-radius: 999px;
  background: var(--c-primary-soft);
  color: var(--c-primary-dark);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.5px;
  margin-bottom: 10px;
}

.hero-title {
  font-size: 30px;
  line-height: 1.3;
  font-weight: 750;
  letter-spacing: -0.6px;
}

.hero-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

/* ---------------- 筛选栏 ---------------- */
.filter-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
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
  border-color: var(--c-primary);
  box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.1);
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
  color: #a9aec0;
}

/* 去掉搜索框自带的清除按钮，保持视觉统一 */
.search-input::-webkit-search-cancel-button {
  appearance: none;
}

.filter-selects {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.filter-item {
  display: flex;
  align-items: center;
  gap: 7px;
}

.filter-label {
  font-size: 12.5px;
  color: var(--c-text-3);
  white-space: nowrap;
}

.filter-item .select {
  width: auto;
  min-width: 132px;
  height: 36px;
  padding: 0 32px 0 11px;
  font-size: 13px;
}

.reset-btn {
  height: 36px;
}

/* ---------------- 结果统计 ---------------- */
.result-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
  font-size: 13px;
}

.count {
  color: var(--c-primary);
  font-size: 15px;
}

/* ---------------- 列表栅格 ---------------- */
.prompt-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
}

@media (max-width: 980px) {
  .prompt-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .prompt-grid {
    grid-template-columns: 1fr;
  }

  .hero-title {
    font-size: 24px;
  }

  .hero-actions {
    align-items: flex-start;
  }
}

/* ---------------- 骨架卡 ---------------- */
.skeleton-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 20px;
  min-height: 190px;
}

/* ---------------- 错误态 ---------------- */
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
  gap: 10px;
}
</style>
