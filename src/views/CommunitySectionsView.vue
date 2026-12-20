<script setup>
/**
 * 分区广场（src/views/CommunitySectionsView.vue）
 * ------------------------------------------------------------
 * 类似贴吧的「吧」列表：
 *   1. 所有用户创建的分区公开可见（游客可浏览）
 *   2. 登录用户可以创建分区（名称 2~20 字，唯一），创建者自动成为吧主 + 成员
 *   3. 登录用户可以自行加入 / 退出分区
 *   4. 点「进入分区」回到 /community?section=id 查看该分区下的话题
 */
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import { communityApi } from '@/api';
import { authStore } from '@/stores/auth';
import { toast } from '@/stores/toast';

const route = useRoute();
const router = useRouter();

const sections = ref([]);
const loading = ref(false);
const errorMessage = ref('');

/** 预置分区：由站点统一维护，不允许创建 / 解散 */
const PRESET_SECTIONS = ['提示词优化求助', 'AI 作品复现', '课程学习互助'];

/** 正在加入 / 退出的分区 id，防止重复点击 */
const joiningId = ref(null);

/** 管理员（demo）：可解散任意分区 */
const isAdmin = computed(() => authStore.state.user?.username === 'demo');

/** 解散分区确认弹窗 */
const deleteTarget = ref(null);
const deleting = ref(false);

async function fetchSections() {
  loading.value = true;
  errorMessage.value = '';
  try {
    const res = await communityApi.listSections();
    sections.value = res.data.sections;
  } catch (error) {
    errorMessage.value = error.message;
    sections.value = [];
  } finally {
    loading.value = false;
  }
}

async function handleJoin(section) {
  if (!authStore.isLoggedIn.value) {
    toast.info('请先登录后再加入分区');
    router.push({ name: 'login', query: { redirect: route.fullPath } });
    return;
  }
  if (joiningId.value) return;
  joiningId.value = section.id;
  try {
    const res = await communityApi.toggleSectionJoin(section.id);
    toast.success(res.data.joined ? `已加入「${section.name}」` : `已退出「${section.name}」`);
    await fetchSections();
  } catch (error) {
    toast.error(error.message);
  } finally {
    joiningId.value = null;
  }
}

function askDelete(section) {
  deleteTarget.value = section;
}

/** 确认解散：仅吧主或管理员，成功后刷新列表并提示已通知成员 */
async function confirmDelete() {
  if (!deleteTarget.value || deleting.value) return;
  deleting.value = true;
  try {
    const res = await communityApi.removeSection(deleteTarget.value.id);
    toast.success(res.message || '分区已解散，已通知全体成员');
    deleteTarget.value = null;
    await fetchSections();
  } catch (error) {
    toast.error(error.message);
  } finally {
    deleting.value = false;
  }
}

onMounted(fetchSections);
</script>

<template>
  <div class="page">
    <div class="container">
      <!-- 返回 -->
      <div class="back-row">
        <router-link :to="{ name: 'community' }" class="back-link">← 返回提示词交流</router-link>
      </div>

      <!-- 页头 -->
      <section class="page-head">
        <h1 class="page-title">交流分区</h1>
      </section>

      <p class="section-notice">分区由站点统一维护，聚焦提示词交流，暂不支持自行创建。</p>

      <!-- 加载骨架 -->
      <div v-if="loading" class="section-grid">
        <div v-for="n in 6" :key="n" class="card skeleton-card">
          <div class="skeleton" style="width: 45%; height: 18px"></div>
          <div class="skeleton" style="width: 100%; height: 12px"></div>
          <div class="skeleton" style="width: 70%; height: 12px"></div>
        </div>
      </div>

      <!-- 错误态 -->
      <div v-else-if="errorMessage" class="card error-card">
        <p class="error-title">分区加载失败</p>
        <p class="error-desc">{{ errorMessage }}</p>
        <button class="btn btn-ghost btn-sm" type="button" @click="fetchSections">重新加载</button>
      </div>

      <!-- 分区卡片网格 -->
      <div v-else-if="sections.length > 0" class="section-grid">
        <article v-for="sec in sections" :key="sec.id" class="card sec-card">
          <div class="sec-card-head">
            <h2 class="sec-name">{{ sec.name }}</h2>
            <span v-if="sec.is_owner" class="sec-badge sec-badge--owner">吧主</span>
            <span v-else-if="sec.joined" class="sec-badge">已加入</span>
          </div>
          <p class="sec-desc">{{ sec.description || '这个分区还没有简介' }}</p>
          <div class="sec-stats">
            <span>吧主 {{ sec.owner_name }}</span>
            <span class="dot">·</span>
            <span>{{ sec.member_count }} 位成员</span>
            <span class="dot">·</span>
            <span>{{ sec.topic_count }} 个话题</span>
          </div>
          <div class="sec-actions">
            <router-link
              :to="{ name: 'community', query: { section: String(sec.id) } }"
              class="btn btn-primary btn-sm"
            >
              进入分区
            </router-link>
            <button
              class="btn btn-ghost btn-sm"
              type="button"
              :disabled="joiningId === sec.id"
              @click="handleJoin(sec)"
            >
              <span v-if="joiningId === sec.id" class="spinner spinner--sm"></span>
              {{ sec.joined ? '已加入 · 退出' : '＋ 加入' }}
            </button>
            <button
              v-if="(sec.is_owner || isAdmin) && !PRESET_SECTIONS.includes(sec.name)"
              class="btn btn-danger btn-sm sec-delete"
              type="button"
              title="解散分区将通知全体成员"
              @click="askDelete(sec)"
            >
              解散
            </button>
          </div>
        </article>
      </div>

      <!-- 空状态 -->
      <div v-else class="card empty">
        <div class="empty-icon">◇</div>
        <p class="empty-title">暂无交流分区</p>
        <p class="hint">分区由站点统一维护，请稍后再来查看</p>
      </div>
    </div>

    <!-- 解散分区确认弹窗 -->
    <ConfirmDialog
      v-model="deleteTarget"
      title="解散分区"
      :message="`确定解散「${deleteTarget?.name || ''}」吗？分区话题将移回公共社区，并通知全体成员，操作不可恢复。`"
      confirm-text="确认解散"
      :loading="deleting"
      @confirm="confirmDelete"
    />
  </div>
</template>

<style scoped>
.back-row {
  padding: 20px 0 4px;
}

.back-link {
  font-size: 13.5px;
  color: var(--c-text-2);
  transition: color var(--transition);
}

.back-link:hover {
  color: var(--c-accent);
}

.page-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 10px 0 8px;
  margin-bottom: 8px;
}

.page-title {
  margin: 0;
  font-size: 26px;
  font-weight: 750;
  letter-spacing: -0.4px;
}

.section-notice {
  margin: 0 0 8px;
  font-size: 13px;
  color: var(--c-text-2);
}

/* 创建分区表单 */
.create-form {
  padding: 18px 20px;
  margin-bottom: 14px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.char-count {
  float: right;
  font-size: 11.5px;
  font-weight: 400;
  color: var(--c-text-3);
}

.form-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.form-hint {
  font-size: 12px;
  color: var(--c-text-3);
}

/* 分区卡片网格 */
.section-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 14px;
}

.sec-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 18px 18px 16px;
  transition: transform 0.22s ease, box-shadow 0.22s ease, border-color 0.22s ease;
}

.sec-card:hover {
  transform: translateY(-2px);
  border-color: var(--c-accent);
  box-shadow: 0 10px 24px rgba(36, 40, 48, 0.08);
}

.sec-card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.sec-name {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  color: var(--c-text);
  line-height: 1.4;
}

.sec-badge {
  padding: 1px 8px;
  border-radius: 999px;
  background: #eef1f3;
  color: #5c636b;
  font-size: 11px;
  font-weight: 600;
}

.sec-badge--owner {
  background: var(--c-accent-soft);
  color: var(--c-accent);
}

.sec-desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--c-text-2);
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 42px;
}

.sec-stats {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--c-text-3);
}

.dot {
  opacity: 0.6;
}

.sec-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}

.skeleton-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 20px;
  min-height: 150px;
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

.empty-actions {
  margin-top: 16px;
  display: flex;
  justify-content: center;
}

@media (max-width: 640px) {
  .page-title {
    font-size: 22px;
  }

  .section-grid {
    grid-template-columns: 1fr;
  }
}
</style>
