<script setup>
/**
 * 我的收藏（src/views/MyCollectionsView.vue）
 * ------------------------------------------------------------
 * 顶栏「我的收藏」入口。数据来自 GET /api/users/:id/collections，
 * 后端会校验「只能看自己的」，所以这里带上当前登录用户的 id。
 *
 * 之前这个列表藏在个人主页的 Tab 里，入口深；现在独立成页，从任意页面一步可达。
 */
import { ref, onMounted } from 'vue';
import PromptCard from '@/components/PromptCard.vue';
import PaginationBar from '@/components/PaginationBar.vue';
import { userApi } from '@/api';
import { authStore } from '@/stores/auth';
import { toast } from '@/stores/toast';

const PAGE_SIZE = 9;

const list = ref([]);
const total = ref(0);
const totalPages = ref(1);
const page = ref(1);
const loading = ref(true);
const errorMessage = ref('');

/**
 * 拉取收藏列表
 * @param {number} target 目标页码
 */
async function fetchList(target = 1) {
  loading.value = true;
  errorMessage.value = '';
  try {
    const res = await userApi.listCollections(authStore.state.user.id, {
      page: target,
      pageSize: PAGE_SIZE,
    });
    list.value = res.data.list;
    total.value = res.data.total;
    totalPages.value = res.data.totalPages;
    page.value = res.data.page;
  } catch (error) {
    errorMessage.value = error.message;
    list.value = [];
  } finally {
    loading.value = false;
  }
}

/** 翻页：滚回列表顶部，避免停在页面底部 */
function handlePageChange(target) {
  fetchList(target);
  window.scrollTo({ top: 180, behavior: 'smooth' });
}

onMounted(() => fetchList(1));
</script>

<template>
  <div class="page">
    <div class="container">
      <div class="page-head">
        <div>
          <h1 class="page-title">我的收藏</h1>
        </div>
        <router-link :to="{ name: 'profile', params: { id: authStore.state.user.id } }" class="btn btn-ghost btn-sm">
          回到我的主页
        </router-link>
      </div>

      <!-- 加载中 -->
      <div v-if="loading" class="card card--pad loading-card">
        <span class="spinner"></span><span class="muted">正在加载收藏…</span>
      </div>

      <!-- 出错 -->
      <div v-else-if="errorMessage" class="card card--pad error-card">
        <p class="error-title">收藏加载失败</p>
        <p class="error-desc">{{ errorMessage }}</p>
        <button class="btn btn-ghost btn-sm" type="button" @click="fetchList(page)">重新加载</button>
      </div>

      <!-- 列表 -->
      <div v-else-if="list.length" class="prompt-grid">
        <PromptCard v-for="item in list" :key="item.id" :prompt="item" />
      </div>

      <!-- 空状态 -->
      <div v-else class="card empty">
        <div class="empty-icon">★</div>
        <p class="empty-title">还没有收藏任何提示词</p>
        <p class="hint">在提示词详情页点「☆ 收藏」，之后就能在这里快速找到</p>
        <div class="empty-actions">
          <router-link to="/" class="btn btn-primary btn-sm">去广场逛逛</router-link>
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
.prompt-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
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

.empty-actions {
  margin-top: 14px;
  display: flex;
  justify-content: center;
}

@media (max-width: 900px) {
  .prompt-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .prompt-grid {
    grid-template-columns: 1fr;
  }
}
</style>
