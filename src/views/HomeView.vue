<script setup>
/**
 * 首页 / 提示词素材库（src/views/HomeView.vue）
 * ------------------------------------------------------------
 * 页面结构（自上而下）：
 *   1. 顶部打字机轮播标题（⚠️ 冻结区域：文案与动效禁止改动）
 *   2. 分类导航区块：10 张分类卡片（线性图标 + 名称 + 简短描述 + 条数 + 进入）
 *      点击卡片跳转到分类页 /category/:name（功能是跳转，不是筛选）
 *   3. 细分割线
 *   4. 推荐提示词区域：标题 + 搜索框 + 排序（最新发布 / 最早发布 / 收藏最多）
 *   5. 提示词卡片网格（自适应列数）+ 分页 + 空状态 / 加载态 / 错误态
 *
 * 动效克制：卡片 hover 轻微上浮 + 淡阴影，刷新列表时卡片依次淡入上浮（0.2~0.3s）。
 * 数据来源：
 *   GET /api/prompts/categories  分类统计（分类卡片的条数）
 *   GET /api/prompts             提示词列表（未登录只看公开，已登录含自己的私有）
 */
import { ref, reactive, computed, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import PromptCard from '@/components/PromptCard.vue';
import PaginationBar from '@/components/PaginationBar.vue';
import { promptApi } from '@/api';
import { authStore } from '@/stores/auth';

const route = useRoute();
const router = useRouter();

/**
 * 顶部大标题：打字机多词轮播交替（Typewriter Multi-Text Cycle）。
 * ⚠️ 用户明确要求冻结：此标题文案与打字机动效禁止改动。
 *   第 1 次打字 →「同学！」
 *   第 2 次打字 →「你想要的提示词」
 *   第 3 次打字 →「或许在这里！」
 *   然后回到第 1 个片段，无限循环。
 * 每次只显示当前正在打的那一个片段（不是拼成整句），右侧带闪烁竖线光标。
 * 打字机节奏：逐字输入 → 自然停顿 → 快速退格删除 → 切到下一片段。
 */
const HERO_WORDS = ['同学！', '你想要的提示词', '或许在这里！'];

const typedText = ref('');

let wordIndex = 0;      // 当前轮到第几个词
let charIndex = 0;      // 当前已打出 / 保留的字符数
let deleting = false;   // 是否处于退格阶段
let heroTimer = null;   // 定时器句柄，卸载时清理

const TYPE_SPEED = 140;      // 打字：每字间隔（ms）
const DELETE_SPEED = 55;     // 退格：每字间隔（更快，形成「快删」对比）
const HOLD_FULL = 300;      // 打满后自然停顿
const HOLD_EMPTY = 350;      // 删空后稍候再打下一个

function heroTick() {
  const word = HERO_WORDS[wordIndex];

  if (!deleting) {
    // —— 逐字输入 ——
    charIndex += 1;
    typedText.value = word.slice(0, charIndex);
    if (charIndex >= word.length) {
      // 打满：自然停顿一下，再进入退格
      deleting = true;
      heroTimer = setTimeout(heroTick, HOLD_FULL);
      return;
    }
    heroTimer = setTimeout(heroTick, TYPE_SPEED);
  } else {
    // —— 快速退格 ——
    charIndex -= 1;
    typedText.value = word.slice(0, charIndex);
    if (charIndex <= 0) {
      // 删空：切到下一个词，稍候再继续
      deleting = false;
      wordIndex = (wordIndex + 1) % HERO_WORDS.length;
      heroTimer = setTimeout(heroTick, HOLD_EMPTY);
      return;
    }
    heroTimer = setTimeout(heroTick, DELETE_SPEED);
  }
}

onMounted(() => {
  // 页面出现稍候再开始，观感更从容
  heroTimer = setTimeout(heroTick, 500);
});

onUnmounted(() => {
  if (heroTimer) clearTimeout(heroTimer);
});

// ============ 分类导航数据 ============

/**
 * 分类元信息：简短描述 + 线性图标（SVG path，viewBox 0 0 24 24）。
 * 所有分类共用同一套蓝灰色系，靠图标与文字区分，不使用高饱和彩色。
 */
const CATEGORY_META = {
  'RAG 知识库': {
    desc: '知识库切片、检索问答与引用溯源',
    icon: [
      'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3Z',
      'M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6',
      'M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
    ],
  },
  智能体: {
    desc: '角色设定、工具调用与工作流编排',
    icon: [
      'M5 8h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Z',
      'M12 8V5',
      'M12 4h.01',
      'M9 13h.01',
      'M15 13h.01',
    ],
  },
  代码提示词: {
    desc: '代码生成、调试、重构与审查',
    icon: ['m16 18 6-6-6-6', 'm8 6-6 6 6 6', 'm14 4-4 16'],
  },
  数据分析: {
    desc: '指标拆解、SQL 查询与可视化洞察',
    icon: ['M5 20v-6', 'M11 20V6', 'M17 20v-9', 'M3 20h18'],
  },
  课程学习: {
    desc: '概念讲解、错题归纳与复习规划',
    icon: ['m22 9-10-5L2 9l10 5 10-5Z', 'M6 11.5V16c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5'],
  },
  论文科研: {
    desc: '文献综述、开题报告与论文润色',
    icon: [
      'M9 3h6',
      'M10 3v5.5L4.8 18a1.7 1.7 0 0 0 1.5 2.5h11.4a1.7 1.7 0 0 0 1.5-2.5L14 8.5V3',
      'M7.5 14h9',
    ],
  },
  文档写作: {
    desc: '报告、公文、材料与页面写作',
    icon: ['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z', 'M14 3v5h5', 'M9 13h6', 'M9 17h4'],
  },
  校园活动: {
    desc: '活动策划、主持稿与社团招新',
    icon: ['M3 10v4a1 1 0 0 0 1 1h2l4 4V5L6 9H4a1 1 0 0 0-1 1Z', 'M14 8a5 5 0 0 1 0 8', 'M17 5a9 9 0 0 1 0 14'],
  },
  求职升学: {
    desc: '专升本备考、简历优化与面试演练',
    icon: [
      'M4 8h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z',
      'M8 8V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v3',
      'M2 13h20',
    ],
  },
  生活助手: {
    desc: '日常规划、生活技巧与好物建议',
    icon: ['M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Z', 'M17 9h2a3 3 0 0 1 0 6h-2', 'M6 4v1.5', 'M10 3v2.5', 'M14 4v1.5'],
  },
};

/** 兜底元信息：后端未来新增分类时不至于空白 */
const FALLBACK_META = {
  desc: '点击进入查看该分类下的提示词',
  icon: ['M4 5h16v14H4z', 'M8 9h8', 'M8 13h6'],
};

function catMeta(name) {
  return CATEGORY_META[name] || FALLBACK_META;
}

/** 分类卡片数据：名称 + 数量，来自后端统计接口 */
const categoryStats = ref([]);
const categoriesLoading = ref(true);

/** 全部分类的提示词总数（头部统计用） */
const allTotal = computed(() =>
  categoryStats.value.reduce((sum, item) => sum + Number(item.total || 0), 0)
);

/** 点卡片：进入该分类的独立浏览页 */
function goCategory(name) {
  router.push({ name: 'category', params: { name } });
}

// ============ 提示词列表 ============

const PAGE_SIZE = 8;

const SORT_OPTIONS = [
  { value: 'time_desc', label: '最新发布' },
  { value: 'time_asc', label: '最早发布' },
  { value: 'collections', label: '收藏最多' },
];

/** 筛选条件：初值从地址栏读取，方便复制链接直接定位 */
const filters = reactive({
  keyword: typeof route.query.keyword === 'string' ? route.query.keyword : '',
  sort: ['time_desc', 'time_asc', 'collections'].includes(route.query.sort)
    ? route.query.sort
    : 'time_desc',
});

const page = ref(Number(route.query.page) > 0 ? Number(route.query.page) : 1);

const list = ref([]);
const total = ref(0);
const totalPages = ref(1);
const loading = ref(false);
const errorMessage = ref('');

/** 列表批次号：每次数据更新自增，驱动卡片依次淡入上浮 */
const listTick = ref(0);

const hasFilter = computed(() => Boolean(filters.keyword.trim()));

/** 把关键词 / 排序 / 页码写回地址栏（刷新/分享后能还原） */
function syncQuery() {
  const query = {};
  if (filters.keyword.trim()) query.keyword = filters.keyword.trim();
  if (filters.sort !== 'time_desc') query.sort = filters.sort;
  if (page.value > 1) query.page = String(page.value);
  router.replace({ name: 'home', query });
}

/**
 * 拉取列表
 * @param {boolean} resetPage 条件变化时回到第 1 页
 */
async function fetchList(resetPage = false) {
  if (resetPage) page.value = 1;

  loading.value = true;
  errorMessage.value = '';
  syncQuery();

  try {
    const res = await promptApi.list({
      keyword: filters.keyword.trim(),
      sort: filters.sort,
      page: page.value,
      pageSize: PAGE_SIZE,
    });

    list.value = res.data.list;
    total.value = res.data.total;
    totalPages.value = res.data.totalPages;
    listTick.value += 1;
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

function handleSortChange() {
  fetchList(true);
}

/** 清空搜索关键词 */
function handleReset() {
  filters.keyword = '';
  fetchList(true);
}

/** 翻页：回到列表区顶部 */
function handlePageChange(target) {
  page.value = target;
  fetchList();
  const el = document.querySelector('.list-section');
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ============ 初始化 ============

onMounted(async () => {
  try {
    const res = await promptApi.categories();
    categoryStats.value = res.data.categories;
  } catch (error) {
    // 统计失败不展示分类卡片，但不影响下方列表
    categoryStats.value = [];
  } finally {
    categoriesLoading.value = false;
  }

  fetchList();
});
</script>

<template>
  <div class="page">
    <div class="container">
      <!-- 顶部介绍（原版打字机轮播标题，⚠️ 冻结区域，禁止改动） -->
      <section class="hero">
        <div class="hero-text">
          <span class="hero-kicker">提示词素材库</span>
          <h1 class="hero-title" :aria-label="HERO_WORDS.join('')">
            <!-- 打字机轮播：一次只显示一个片段（同学！/ 你想要的提示词 / 或许在这里！），右侧闪烁光标 -->
            <span class="hero-typed" aria-hidden="true">{{ typedText }}</span><span class="hero-cursor" aria-hidden="true"></span>
          </h1>
        </div>
        <!-- 发布入口只保留顶栏一个，这里只给未登录用户一个登录引导 -->
        <div class="hero-actions">
          <router-link v-if="!authStore.isLoggedIn.value" to="/login" class="btn btn-ghost">
            登录后发布提示词
          </router-link>
        </div>
      </section>

      <!-- 2. 分类导航区块：卡片式入口，点击跳转分类页 -->
      <section class="cat-section" aria-labelledby="cat-heading">
        <div class="section-head">
          <div class="section-head-text">
            <h2 id="cat-heading" class="section-title">分类导航</h2>
          </div>
          <router-link to="/community" class="section-link">去社区讨论 →</router-link>
        </div>

        <!-- 加载骨架 -->
        <div v-if="categoriesLoading" class="cat-grid">
          <div v-for="n in 10" :key="n" class="cat-card cat-card--skeleton">
            <div class="skeleton" style="width: 38px; height: 38px; border-radius: 12px"></div>
            <div class="skeleton" style="width: 60%; height: 16px"></div>
            <div class="skeleton" style="width: 85%; height: 12px"></div>
          </div>
        </div>

        <div v-else class="cat-grid">
          <button
            v-for="cat in categoryStats"
            :key="cat.name"
            class="cat-card"
            type="button"
            :aria-label="`分类：${cat.name}，${cat.total} 条提示词，进入查看`"
            @click="goCategory(cat.name)"
          >
            <span class="cat-icon" aria-hidden="true">
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                fill="none"
                stroke="currentColor"
                stroke-width="1.7"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path v-for="d in catMeta(cat.name).icon" :key="d" :d="d" />
              </svg>
            </span>
            <strong class="cat-name">{{ cat.name }}</strong>
            <span class="cat-desc">{{ catMeta(cat.name).desc }}</span>
            <span class="cat-foot">
              <span class="cat-count">{{ cat.total }} 条提示词</span>
              <span class="cat-enter">进入 <span aria-hidden="true">→</span></span>
            </span>
          </button>
        </div>
      </section>

      <!-- 3. 细化分割线：区分导航区与下方列表区 -->
      <hr class="section-divider" />

      <!-- 4 + 5. 推荐提示词区域 -->
      <section class="list-section" aria-labelledby="list-heading">
        <div class="list-head">
          <div class="list-head-text">
            <h2 id="list-heading" class="section-title">推荐提示词</h2>
            <span v-if="!loading || total > 0" class="list-count">共 {{ total }} 条</span>
          </div>

          <!-- 同行：搜索输入框 + 搜索按钮 + 排序下拉 -->
          <div class="list-tools">
            <form class="search-box" @submit.prevent="handleSearch">
              <span class="search-icon" aria-hidden="true">⌕</span>
              <input
                v-model="filters.keyword"
                class="search-input"
                type="search"
                placeholder="搜索提示词标题或正文…"
                maxlength="50"
              />
              <button class="btn btn-primary btn-sm search-btn" type="submit">搜索</button>
            </form>

            <label class="sort-box">
              <span class="sort-label">排序</span>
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
          </div>
        </div>

        <!-- 错误态 -->
        <div v-if="errorMessage && !loading" class="card error-card">
          <p class="error-title">列表加载失败</p>
          <p class="error-desc">{{ errorMessage }}</p>
          <button class="btn btn-ghost btn-sm" type="button" @click="fetchList()">重新加载</button>
        </div>

        <!-- 首屏加载骨架 -->
        <div v-else-if="loading && list.length === 0" class="prompt-grid">
          <div v-for="n in 8" :key="n" class="card skeleton-card">
            <div class="skeleton" style="width: 78px; height: 20px; border-radius: 999px"></div>
            <div class="skeleton" style="width: 80%; height: 18px"></div>
            <div class="skeleton" style="width: 100%; height: 12px"></div>
            <div class="skeleton" style="width: 62%; height: 12px"></div>
          </div>
        </div>

        <!-- 提示词网格：每次数据更新（listTick 变化）以淡入上浮入场 -->
        <div
          v-else-if="list.length > 0"
          :key="`grid-${listTick}`"
          class="prompt-grid"
          :class="{ 'is-refreshing': loading }"
        >
          <div
            v-for="(item, idx) in list"
            :key="item.id"
            class="grid-item"
            :style="{ '--i': idx }"
          >
            <PromptCard :prompt="item" />
          </div>
        </div>

        <!-- 空状态 -->
        <div v-else class="card empty">
          <div class="empty-icon" aria-hidden="true">{{ hasFilter ? '⌕' : '◇' }}</div>
          <p class="empty-title">{{ hasFilter ? '没有找到匹配的提示词' : '素材库还是空的' }}</p>
          <p class="hint">
            {{ hasFilter ? '试试换一个关键词，或清空搜索查看全部提示词' : '发布第一条提示词，开始积累你的课程素材' }}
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
      </section>
    </div>
  </div>
</template>

<style scoped>
/* ---------------- 通用区块标题 ---------------- */
.section-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.2px;
  color: var(--c-text);
}

/* ---------------- 顶部介绍（原版样式，冻结，请勿改动） ---------------- */
.hero {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 24px;
  flex-wrap: wrap;
  padding: 24px 0 18px;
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
  margin: 0;
}

.hero-typed {
  display: inline-block;
}

/* 闪烁竖线光标 */
.hero-cursor {
  display: inline-block;
  width: 2px;
  height: 1.05em;
  margin-left: 3px;
  vertical-align: -0.14em;
  background: var(--c-primary);
  animation: hero-blink 1s step-end infinite;
}

@keyframes hero-blink {
  50% {
    opacity: 0;
  }
}

.hero-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

/* ---------------- 2. 分类导航区块 ---------------- */
.cat-section {
  margin-bottom: 22px;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.section-link {
  font-size: 13px;
  font-weight: 600;
  color: var(--c-primary-dark);
  white-space: nowrap;
  transition: opacity 0.22s ease;
}

.section-link:hover {
  opacity: 0.72;
}

/* 5 列 × 2 行：10 个分类正好铺满两行 */
.cat-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 14px;
}

.cat-card {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 16px 16px 14px;
  min-height: 158px;
  text-align: left;
  font: inherit;
  color: inherit;
  cursor: pointer;
  /* 浅底色 + 柔和圆角胶囊卡片 */
  background: linear-gradient(180deg, #fbfcff 0%, #f4f7fe 100%);
  border: 1px solid #e3e8f4;
  border-radius: 18px;
  box-shadow: 0 1px 2px rgba(30, 58, 138, 0.03);
  transition: transform 0.22s ease, box-shadow 0.22s ease, border-color 0.22s ease;
}

.cat-card:hover {
  transform: translateY(-3px);
  border-color: #cddaf7;
  box-shadow: 0 10px 24px rgba(30, 58, 138, 0.08);
}

.cat-icon {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: #eaf1ff;
  color: #3b6be8;
  flex: none;
  transition: background 0.22s ease, color 0.22s ease;
}

.cat-card:hover .cat-icon {
  background: #dfe9ff;
  color: #2f5cd6;
}

.cat-name {
  font-size: 15px;
  font-weight: 680;
  line-height: 1.35;
  color: var(--c-text);
  letter-spacing: 0.1px;
}

/* 分类描述：默认收起，悬停时由下往上浮现；浅灰模糊渐变融进整张卡片 */
.cat-desc {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  /* 只占卡片下半部，避开图标与分类名，保证标题始终清晰 */
  padding: 10px 16px 14px;
  font-size: 12.5px;
  line-height: 1.6;
  color: #55606f;
  background: linear-gradient(
    180deg,
    rgba(247, 248, 250, 0) 0%,
    rgba(245, 246, 248, 0.92) 38%,
    #eef0f3 100%
  );
  -webkit-backdrop-filter: blur(7px);
  backdrop-filter: blur(7px);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  transform: translateY(100%);
  opacity: 0;
  pointer-events: none;
  transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.26s ease;
}

.cat-card:hover .cat-desc,
.cat-card:focus-visible .cat-desc {
  transform: translateY(0);
  opacity: 1;
}

/* 描述展开时盖住底部条数/进入行，避免重叠透出 */
.cat-card:hover .cat-foot,
.cat-card:focus-visible .cat-foot {
  opacity: 0;
}

.cat-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  margin-top: auto;
  padding-top: 4px;
  transition: opacity 0.18s ease;
}

.cat-count {
  font-size: 12px;
  color: var(--c-text-3);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.cat-enter {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 4px 10px;
  border-radius: 999px;
  background: #eef4ff;
  color: #2f5cd6;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  transition: background 0.22s ease, color 0.22s ease;
}

.cat-card:hover .cat-enter {
  background: #3b6be8;
  color: #fff;
}

.cat-card--skeleton {
  justify-content: flex-start;
  gap: 10px;
  cursor: default;
}

.cat-card--skeleton:hover {
  transform: none;
  border-color: #e3e8f4;
  box-shadow: 0 1px 2px rgba(30, 58, 138, 0.03);
}

/* ---------------- 3. 分割线 ---------------- */
.section-divider {
  height: 1px;
  border: none;
  background: linear-gradient(90deg, #e2e7f2 0%, #edf0f7 70%, transparent 100%);
  margin: 0 0 26px;
}

/* ---------------- 4. 推荐提示词区域头部 ---------------- */
.list-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.list-head-text {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}

.list-count {
  font-size: 12.5px;
  color: var(--c-text-3);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.list-tools {
  display: flex;
  align-items: center;
  gap: 10px;
  /* 搜索框与排序下拉始终并排一行，压缩宽度时由搜索框让出空间 */
  flex-wrap: nowrap;
  flex: 1 1 420px;
  min-width: 0;
  justify-content: flex-end;
}

/* 搜索框：输入框 + 内置搜索按钮 */
.search-box {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 260px;
  max-width: 380px;
  min-width: 0;
  height: 38px;
  padding: 0 4px 0 12px;
  background: var(--c-surface);
  border: 1px solid var(--c-border-strong);
  border-radius: 12px;
  transition: border-color 0.22s ease, box-shadow 0.22s ease;
}

.search-box:focus-within {
  border-color: #93b0f5;
  box-shadow: 0 0 0 3px rgba(59, 107, 232, 0.1);
}

.search-icon {
  color: var(--c-text-3);
  font-size: 16px;
  line-height: 1;
  flex: none;
}

.search-input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font-family: inherit;
  font-size: 13.5px;
  color: var(--c-text);
  padding: 4px 0;
}

.search-input::placeholder {
  color: #a4abbf;
}

.search-input::-webkit-search-cancel-button {
  appearance: none;
}

.search-btn {
  flex: none;
  border-radius: 9px;
}

.sort-box {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
}

.sort-label {
  font-size: 12.5px;
  color: var(--c-text-3);
  white-space: nowrap;
}

.sort-select {
  width: auto;
  min-width: 112px;
  height: 38px;
  padding: 0 30px 0 11px;
  font-size: 13px;
  border-radius: 12px;
}

.reset-btn {
  height: 38px;
  flex: none;
}

/* ---------------- 5. 提示词网格 ---------------- */
.prompt-grid {
  display: grid;
  /* 自适应列数：宽屏 4 列，随容器宽度自动收缩，页面饱满不留大片空白 */
  grid-template-columns: repeat(auto-fill, minmax(248px, 1fr));
  gap: 16px;
}

/* 刷新中：旧列表轻微变淡，提示内容正在更新 */
.prompt-grid.is-refreshing {
  opacity: 0.55;
  pointer-events: none;
  transition: opacity 0.15s ease;
}

.grid-item {
  display: flex;
  animation: rise-in 0.28s ease both;
  animation-delay: calc(var(--i, 0) * 22ms);
}

.grid-item > :deep(.p-card) {
  width: 100%;
  height: 100%;
}

@keyframes rise-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* ---------------- 骨架卡 / 错误态 ---------------- */
.skeleton-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 20px;
  min-height: 186px;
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
  gap: 10px;
}

/* ---------------- 响应式 ---------------- */
@media (max-width: 1024px) {
  .cat-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

@media (max-width: 860px) {
  .cat-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .list-tools {
    flex-basis: 100%;
    justify-content: flex-start;
    flex-wrap: nowrap;
  }

  .search-box {
    max-width: none;
    flex: 1 1 0;
    min-width: 0;
  }
}

@media (max-width: 640px) {
  .hero {
    padding: 20px 0 14px;
  }

  .hero-title {
    font-size: 24px;
  }

  .hero-actions {
    align-items: flex-start;
  }

  .cat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }

  .cat-card {
    min-height: 148px;
    padding: 13px 13px 12px;
    border-radius: 16px;
  }

  .cat-icon {
    width: 36px;
    height: 36px;
    border-radius: 11px;
  }

  .cat-name {
    font-size: 14px;
  }

  .prompt-grid {
    grid-template-columns: 1fr;
    gap: 12px;
  }

  .list-tools {
    gap: 8px;
    flex-wrap: nowrap;
  }

  /* 窄屏：搜索框与排序下拉保持同一行，隐藏「排序」文字标签收紧宽度 */
  .search-box {
    flex: 1 1 0;
    max-width: none;
    min-width: 0;
  }

  .sort-label {
    display: none;
  }

  .sort-box {
    flex: none;
  }

  .sort-select {
    width: 106px;
    min-width: 0;
    padding: 0 26px 0 10px;
  }

  .reset-btn {
    padding: 0 8px;
    font-size: 12px;
  }
}

/* 尊重系统「减少动态效果」 */
@media (prefers-reduced-motion: reduce) {
  .hero-cursor {
    animation: none;
  }

  .grid-item {
    animation: none;
  }

  .cat-card,
  .cat-icon,
  .cat-enter {
    transition: none;
  }
}
</style>
