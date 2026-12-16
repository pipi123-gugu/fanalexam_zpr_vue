<script setup>
/**
 * 我的关注（src/views/MyFollowingView.vue）
 * ------------------------------------------------------------
 * 顶栏「我的关注」入口。数据来自 GET /api/users/:id/following（公开信息）。
 *
 * 每一行除了「查看主页」，还直接给一个「私信」按钮——
 * 关注一个人之后最自然的下一步就是聊两句，把两个功能串起来。
 */
import { ref, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { userApi } from '@/api';
import { authStore } from '@/stores/auth';
import { toast } from '@/stores/toast';

const router = useRouter();

const list = ref([]);
const loading = ref(true);
const errorMessage = ref('');

/** 加载我关注的人 */
async function fetchList() {
  loading.value = true;
  errorMessage.value = '';
  try {
    const res = await userApi.listFollowing(authStore.state.user.id);
    list.value = res.data.list;
  } catch (error) {
    errorMessage.value = error.message;
    list.value = [];
  } finally {
    loading.value = false;
  }
}

function goProfile(id) {
  router.push({ name: 'profile', params: { id } });
}

function goChat(user) {
  router.push({ name: 'messages', params: { peerId: user.id } });
}

onMounted(fetchList);
</script>

<template>
  <div class="page">
    <div class="container">
      <div class="page-head">
        <div>
          <h1 class="page-title">我的关注</h1>
        </div>
        <router-link to="/" class="btn btn-ghost btn-sm">去广场找人</router-link>
      </div>

      <div v-if="loading" class="card card--pad loading-card">
        <span class="spinner"></span><span class="muted">正在加载关注列表…</span>
      </div>

      <div v-else-if="errorMessage" class="card card--pad error-card">
        <p class="error-title">加载失败</p>
        <p class="error-desc">{{ errorMessage }}</p>
        <button class="btn btn-ghost btn-sm" type="button" @click="fetchList">重新加载</button>
      </div>

      <div v-else-if="list.length" class="user-grid">
        <div v-for="user in list" :key="user.id" class="user-cell">
          <span class="user-avatar">
            <img v-if="user.avatar_url" class="avatar-img" :src="user.avatar_url" :alt="user.nickname || user.username" />
            <template v-else>{{ ((user.nickname || user.username) || '?').charAt(0).toUpperCase() }}</template>
          </span>
          <div class="user-info">
            <strong>{{ user.nickname || user.username }}</strong>
            <small>{{ user.prompt_count }} 条提示词 · {{ user.follower_count }} 粉丝</small>
          </div>
          <div class="user-actions">
            <button class="btn btn-ghost btn-sm" type="button" @click="goProfile(user.id)">主页</button>
            <button class="btn btn-primary btn-sm" type="button" @click="goChat(user)">私信</button>
          </div>
        </div>
      </div>

      <div v-else class="card empty">
        <div class="empty-icon">◎</div>
        <p class="empty-title">还没有关注任何人</p>
        <p class="hint">在别人的主页点「＋ 关注」，之后就能在这里找到 TA</p>
        <div class="empty-actions">
          <router-link to="/" class="btn btn-primary btn-sm">去广场逛逛</router-link>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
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

/* 两列卡片，单列太宽会显得空 */
.user-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.user-cell {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid var(--c-border);
  border-radius: var(--radius);
  background: var(--c-surface);
  transition: all var(--transition);
}

.user-cell:hover {
  border-color: var(--c-primary-soft);
  box-shadow: var(--shadow-sm);
}

.user-avatar {
  width: 42px;
  height: 42px;
  flex: none;
  border-radius: 12px;
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 17px;
  font-weight: 700;
  background: linear-gradient(135deg, #a5b4fc, #6366f1);
  overflow: hidden;
}

.avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.user-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.user-info strong {
  font-size: 14px;
  font-weight: 650;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-info small {
  font-size: 11.5px;
  color: var(--c-text-3);
}

.user-actions {
  flex: none;
  display: flex;
  gap: 8px;
}

.empty-actions {
  margin-top: 14px;
  display: flex;
  justify-content: center;
}

@media (max-width: 900px) {
  .user-grid {
    grid-template-columns: 1fr;
  }
}
</style>
