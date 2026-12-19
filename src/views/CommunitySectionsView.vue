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
import { ref, reactive, computed, onMounted } from 'vue';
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

/** 创建分区表单（折叠） */
const formOpen = ref(false);
const form = reactive({ name: '', description: '' });
const creating = ref(false);
const nameMax = 20;
const descMax = 100;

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

function toggleForm() {
  if (!authStore.isLoggedIn.value) {
    toast.info('请先登录后再创建分区');
    router.push({ name: 'login', query: { redirect: route.fullPath } });
    return;
  }
  formOpen.value = !formOpen.value;
}

async function submitCreate() {
  if (creating.value) return;

  const name = form.name.trim();
  const description = form.description.trim();
  if (name.length < 2) {
    toast.error('分区名称至少 2 个字');
    return;
  }
  if (!name) {
    toast.error('请填写分区名称');
    return;
  }

  creating.value = true;
  try {
    const res = await communityApi.createSection({ name, description });
    toast.success('分区创建成功，已自动加入');
    formOpen.value = false;
    form.name = '';
    form.description = '';
    // 创建完直接进入新分区，衔接自然
    router.push({ name: 'community', query: { section: String(res.data.section.id) } });
  } catch (error) {
    toast.error(error.message);
  } finally {
    creating.value = false;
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
        <router-link :to="{ name: 'community' }" class="back-link">← 返回社区讨论</router-link>
      </div>

      <!-- 页头 -->
      <section class="page-head">
        <h1 class="page-title">分区广场</h1>
        <button class="btn btn-primary" type="button" @click="toggleForm">
          {{ formOpen ? '收起表单' : '＋ 创建分区' }}
        </button>
      </section>

      <!-- 创建分区表单 -->
      <section v-if="formOpen" class="card create-form">
        <div class="field">
          <label class="label">
            分区名称 <span class="req">*</span>
            <span class="char-count">{{ form.name.length }}/{{ nameMax }}</span>
          </label>
          <input
            v-model="form.name"
            class="input"
            type="text"
            :maxlength="nameMax"
            placeholder="2~20 个字，例如：专升本交流吧、AI 学习打卡吧"
          />
        </div>
        <div class="field">
          <label class="label">
            分区简介
            <span class="char-count">{{ form.description.length }}/{{ descMax }}</span>
          </label>
          <input
            v-model="form.description"
            class="input"
            type="text"
            :maxlength="descMax"
            placeholder="一句话介绍这个分区讨论什么，方便其他同学了解"
          />
        </div>
        <div class="form-foot">
          <span class="form-hint">创建后你自动成为吧主，分区对所有同学公开可见</span>
          <button
            class="btn btn-primary btn-sm"
            type="button"
            :disabled="creating"
            @click="submitCreate"
          >
            <span v-if="creating" class="spinner spinner--sm"></span>
            {{ creating ? '创建中…' : '创建分区' }}
          </button>
        </div>
      </section>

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
              v-if="sec.is_owner || isAdmin"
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
        <p class="empty-title">还没有人创建分区</p>
        <p class="hint">创建第一个分区，比如「专升本交流吧」或「AI 学习打卡吧」</p>
        <div class="empty-actions">
          <button class="btn btn-primary btn-sm" type="button" @click="toggleForm">
            ＋ 创建分区
          </button>
        </div>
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
  color: var(--c-primary-dark);
}

.page-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  padding: 10px 0 14px;
}

.page-title {
  margin: 0;
  font-size: 26px;
  font-weight: 750;
  letter-spacing: -0.4px;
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
  border-color: var(--c-primary-soft);
  box-shadow: 0 10px 24px rgba(24, 30, 55, 0.08);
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
  background: #eef3fb;
  color: #3a5a9b;
  font-size: 11px;
  font-weight: 600;
}

.sec-badge--owner {
  background: var(--c-primary-light);
  color: var(--c-primary-dark);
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
