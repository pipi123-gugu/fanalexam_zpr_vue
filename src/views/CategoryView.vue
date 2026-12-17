<script setup>
/**
 * 分类浏览页（src/views/CategoryView.vue）
 * ------------------------------------------------------------
 * 首页大卡片点进来后落到这里，职责与原来的广场列表一致：
 *   1. 关键词搜索（命中标题或正文，后端 LIKE 实现）
 *   2. 分页展示该分类下的提示词
 *   3. 加载态 / 空状态 / 错误态
 *
 * 分类名从路由参数读取（/category/:name），
 * 不在后端白名单里的名字直接显示「分类不存在」引导回首页。
 *
 * 数据来源：GET /api/prompts?category=xxx
 *   未登录 → 只返回公开提示词
 *   已登录 → 公开的 + 自己的私有提示词（后端 WHERE 条件保证）
 */
import { ref, reactive, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import PromptCard from '@/components/PromptCard.vue';
import PaginationBar from '@/components/PaginationBar.vue';
import { promptApi } from '@/api';

const route = useRoute();
const router = useRouter();

const PAGE_SIZE = 9;

/** 当前分类名（路由参数，decode 由 vue-router 自动完成） */
const categoryName = computed(() => String(route.params.name || ''));

/** 分类名是否合法：从后端白名单校验 */
const nameValid = ref(true);
const nameChecking = ref(true);

const filters = reactive({
  keyword: typeof route.query.keyword === 'string' ? route.query.keyword : '',
  sort: ['time_desc', 'time_asc', 'collections'].includes(route.query.sort)
    ? route.query.sort
    : 'time_desc',
});

const SORT_OPTIONS = [
  { value: 'time_desc', label: '最新发布' },
  { value: 'time_asc', label: '最早发布' },
  { value: 'collections', label: '收藏最多' },
];

const page = ref(Number(route.query.page) > 0 ? Number(route.query.page) : 1);

const list = ref([]);
const total = ref(0);
const totalPages = ref(1);
const loading = ref(false);
const errorMessage = ref('');

const hasFilter = computed(() => Boolean(filters.keyword.trim()));

/** 把关键词 / 排序 / 页码写回地址栏（刷新/分享后能还原） */
function syncQuery() {
  const query = {};
  if (filters.keyword.trim()) query.keyword = filters.keyword.trim();
  if (filters.sort !== 'time_desc') query.sort = filters.sort;
  if (page.value > 1) query.page = String(page.value);
  router.replace({ name: 'category', params: { name: categoryName.value }, query });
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
      category: categoryName.value,
      sort: filters.sort,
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

/** 搜索：由表单提交或按钮触发 */
function handleSearch() {
  fetchList(true);
}

/** 切换排序：立即回到第 1 页重新查询 */
function handleSortChange() {
  fetchList(true);
}

/** 清空关键词 */
function handleReset() {
  filters.keyword = '';
  fetchList(true);
}

/** 翻页 */
function handlePageChange(target) {
  page.value = target;
  fetchList();
  // 翻页后滚回列表顶部，避免停在页面底部
  window.scrollTo({ top: 220, behavior: 'smooth' });
}

/**
 * 校验分类名并拉取数据。
 * 分类名不在后端白名单时标记 nameValid，模板里引导回首页。
 */
async function init() {
  nameChecking.value = true;
  try {
    const res = await promptApi.options();
    nameValid.value = res.data.categories.includes(categoryName.value);
  } catch (error) {
    // 校验接口失败时放行：列表接口自己会返回空结果，不至于白屏
    nameValid.value = true;
  } finally {
    nameChecking.value = false;
  }

  if (nameValid.value) {
    fetchList(true);
  }
}

// 同一组件在分类之间跳转会被复用，监听参数变化重新初始化
watch(
  () => route.params.name,
  (name, old) => {
    if (name !== old && route.name === 'category') {
      filters.keyword = '';
      page.value = 1;
      init();
    }
  }
);

onMounted(() => {
  init();
});
</script>

<template>
  <div class="page">
    <div class="container">
      <!-- 返回首页入口 + 页头 -->
      <div class="back-row">
        <router-link to="/" class="back-link">← 返回分类入口</router-link>
      </div>

      <!-- 分类不存在的引导页 -->
      <div v-if="!nameChecking && !nameValid" class="card empty">
        <div class="empty-icon">◇</div>
        <p class="empty-title">分类「{{ categoryName }}」不存在</p>
        <p class="hint">可能链接已过期，去首页看看都有哪些分类吧</p>
        <div class="empty-actions">
          <router-link to="/" class="btn btn-primary btn-sm">回到分类入口</router-link>
        </div>
      </div>

      <template v-else>
        <!-- 页头：分类名 + 数量 -->
        <section class="cat-head">
          <h1 class="cat-title">{{ categoryName }}</h1>
          <span v-if="!loading" class="cat-total">共 {{ total }} 条提示词</span>
        </section>

        <!-- 搜索栏 -->
        <section class="filter-bar card">
          <form class="search-box" @submit.prevent="handleSearch">
            <span class="search-icon" aria-hidden="true">⌕</span>
            <input
              v-model="filters.keyword"
              class="search-input"
              type="search"
              :placeholder="`在「${categoryName}」分类中搜索…`"
              maxlength="50"
            />
          <button class="btn btn-primary btn-sm" type="submit">搜索</button>
        </form>

        <label class="filter-item">
          <span class="filter-label">排序</span>
          <select v-model="filters.sort" class="select sort-select" @change="handleSortChange">
            <option v-for="opt in SORT_OPTIONS" :key="opt.value" :value="opt.value">
              {{ opt.label }}
            </option>
          </select>
        </label>

        <button
          v-if="hasFilter"
          class="btn btn-ghost btn-sm reset-btn"
          type="button"
          @click="handleReset"
        >
          清除搜索
        </button>
        </section>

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
          <p class="empty-title">{{ hasFilter ? '没有找到匹配的提示词' : '这个分类还没有提示词' }}</p>
          <p class="hint">
            {{ hasFilter ? '试试更换关键词' : '发布第一条提示词，充实这个分类' }}
          </p>
          <div class="empty-actions">
            <button v-if="hasFilter" class="btn btn-ghost btn-sm" type="button" @click="handleReset">
              清除搜索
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
      </template>
    </div>
  </div>
</template>

<style scoped>
.back-row {
  padding: 22px 0 0;
}

.back-link {
  font-size: 13.5px;
  color: var(--c-text-2);
  transition: color var(--transition);
}

.back-link:hover {
  color: var(--c-primary-dark);
}

/* ---------------- 页头 ---------------- */
.cat-head {
  display: flex;
  align-items: baseline;
  gap: 14px;
  flex-wrap: wrap;
  padding: 16px 0 20px;
}

.cat-title {
  margin: 0;
  font-size: 26px;
  font-weight: 750;
  letter-spacing: -0.4px;
}

.cat-total {
  font-size: 13px;
  color: var(--c-text-3);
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

.reset-btn {
  height: 36px;
}

/* 排序下拉与标签 */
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

.sort-select {
  width: auto;
  min-width: 120px;
  height: 36px;
  padding: 0 30px 0 11px;
  font-size: 13px;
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

  .cat-title {
    font-size: 22px;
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
