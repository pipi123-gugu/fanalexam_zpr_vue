<script setup>
/**
 * 个人主页（src/views/ProfileView.vue）
 * ------------------------------------------------------------
 * 三个 Tab：
 *   1. TA 发布的提示词 —— 他人只看公开，本人可见自己的私有
 *   2. 我的收藏       —— 仅本人可见（他人 403，前端不渲染该 Tab）
 *   3. TA 关注的人     —— 公开信息
 *
 * 关注按钮是切换语义：已关注 → 取消关注，按钮状态由后端 is_following 决定。
 */
import { ref, reactive, computed, watch, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import PromptCard from '@/components/PromptCard.vue';
import PaginationBar from '@/components/PaginationBar.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import { userApi, promptApi, uploadApi } from '@/api';
import { authStore } from '@/stores/auth';
import { toast } from '@/stores/toast';
import { formatDateTime } from '@/utils/format';

const route = useRoute();
const router = useRouter();

const PAGE_SIZE = 9;

const loading = ref(true);
const errorMessage = ref('');
const profile = ref(null);

// 当前 Tab
const activeTab = ref('prompts');

// 三个 Tab 的数据与状态（各自独立，切回来不用重新请求）
const prompts = ref({ list: [], total: 0, page: 1, totalPages: 1, loaded: false, loading: false });
const collections = ref({ list: [], total: 0, page: 1, totalPages: 1, loaded: false, loading: false });
const following = ref({ list: [], loaded: false, loading: false });
const joinedSections = ref({ list: [], loaded: false, loading: false });

const followingId = computed(() => route.params.id);

const isSelf = computed(() => Boolean(profile.value?.is_self));
const isFollowing = ref(false);
const followLoading = ref(false);

// 本人提示词卡片上的删除确认
const deleteDialogVisible = ref(false);
const deleteTarget = ref(null);
const deleting = ref(false);

function requestDelete(item) {
  deleteTarget.value = item;
  deleteDialogVisible.value = true;
}

async function confirmDelete() {
  const target = deleteTarget.value;
  if (!target || deleting.value) return;
  deleting.value = true;
  try {
    await promptApi.remove(target.id);
    toast.success('提示词已删除');
    deleteDialogVisible.value = false;
    deleteTarget.value = null;
    await fetchProfile();
    const nextPage = prompts.value.list.length === 1 && prompts.value.page > 1
      ? prompts.value.page - 1
      : prompts.value.page;
    await fetchPrompts(nextPage);
  } catch (error) {
    toast.error(error.message);
  } finally {
    deleting.value = false;
  }
}

// 本人资料编辑
const profileEditorVisible = ref(false);
const profileForm = reactive({ nickname: '', avatar_url: '' });
const savingProfile = ref(false);
const uploadingAvatar = ref(false);
const avatarInputRef = ref(null);

function openProfileEditor() {
  profileForm.nickname = profile.value?.user?.nickname || profile.value?.user?.username || '';
  profileForm.avatar_url = profile.value?.user?.avatar_url || '';
  profileEditorVisible.value = true;
}

function closeProfileEditor() {
  if (savingProfile.value) return;
  profileEditorVisible.value = false;
}

async function handleAvatarChange(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    toast.error('头像只能上传图片文件');
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    toast.error('头像图片不能超过 5MB');
    return;
  }
  uploadingAvatar.value = true;
  try {
    const res = await uploadApi.uploadImage(file);
    profileForm.avatar_url = res.data.url;
    toast.success('头像已上传，记得点保存');
  } catch (error) {
    toast.error(error.message);
  } finally {
    uploadingAvatar.value = false;
  }
}

async function saveProfile() {
  if (savingProfile.value) return;
  savingProfile.value = true;
  try {
    const res = await userApi.updateProfile({
      nickname: profileForm.nickname.trim(),
      avatar_url: profileForm.avatar_url.trim() || null,
    });
    authStore.updateUser(res.data.user);
    profileEditorVisible.value = false;
    toast.success('资料保存成功');
    await fetchProfile();
  } catch (error) {
    toast.error(error.message);
  } finally {
    savingProfile.value = false;
  }
}

/** 可用的 Tab：收藏只对本人展示 */
const tabs = computed(() => {
  const base = [{ key: 'prompts', label: isSelf.value ? '我发布的' : 'TA 发布的' }];
  if (isSelf.value) base.push({ key: 'collections', label: '我的收藏' });
  base.push({ key: 'sections', label: isSelf.value ? '我加入的社区' : 'TA 加入的社区' });
  base.push({ key: 'following', label: isSelf.value ? '我关注的' : 'TA 关注的' });
  return base;
});

/** 头像字符 */
const avatarText = computed(() => (profile.value?.user?.username || '?').charAt(0).toUpperCase());

/** 页面显示的姓名：优先 nickname */
const displayName = computed(() => profile.value?.user?.nickname || profile.value?.user?.username || '');

/** 页面头像地址 */
const avatarUrl = computed(() => profile.value?.user?.avatar_url || '');

/** 加入时间只显示年月 */
const joinedAt = computed(() => {
  const value = profile.value?.user?.create_time;
  return value ? String(value).slice(0, 7) : '';
});

/**
 * 加载主页头部
 */
async function fetchProfile() {
  loading.value = true;
  errorMessage.value = '';
  try {
    const res = await userApi.getProfile(followingId.value);
    profile.value = res.data;
    isFollowing.value = res.data.is_following;
    document.title = `${res.data.user.nickname || res.data.user.username} 的主页 · Prompt工坊`;
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    loading.value = false;
  }
}

/** 加载发布列表 */
async function fetchPrompts(page = 1) {
  prompts.value.loading = true;
  try {
    const res = await userApi.listPrompts(followingId.value, { page, pageSize: PAGE_SIZE });
    prompts.value = {
      list: res.data.list,
      total: res.data.total,
      page: res.data.page,
      totalPages: res.data.totalPages,
      loaded: true,
      loading: false,
    };
  } catch (error) {
    prompts.value.loading = false;
    toast.error(error.message);
  }
}

/** 加载收藏列表（仅本人） */
async function fetchCollections(page = 1) {
  collections.value.loading = true;
  try {
    const res = await userApi.listCollections(followingId.value, { page, pageSize: PAGE_SIZE });
    collections.value = {
      list: res.data.list,
      total: res.data.total,
      page: res.data.page,
      totalPages: res.data.totalPages,
      loaded: true,
      loading: false,
    };
  } catch (error) {
    collections.value.loading = false;
    toast.error(error.message);
  }
}

/** 加载我加入的社区 */
async function fetchJoinedSections() {
  joinedSections.value.loading = true;
  try {
    const res = await userApi.listJoinedSections(followingId.value);
    joinedSections.value = { list: res.data.list, loaded: true, loading: false };
  } catch (error) {
    joinedSections.value.loading = false;
    toast.error(error.message);
  }
}

/** 加载关注列表 */
async function fetchFollowing() {
  following.value.loading = true;
  try {
    const res = await userApi.listFollowing(followingId.value);
    following.value = { list: res.data.list, loaded: true, loading: false };
  } catch (error) {
    following.value.loading = false;
    toast.error(error.message);
  }
}

/**
 * 切换 Tab：第一次访问才请求，避免来回点重复拉数据
 */
async function switchTab(key) {
  activeTab.value = key;
  if (key === 'prompts' && !prompts.value.loaded) await fetchPrompts(1);
  if (key === 'collections' && !collections.value.loaded) await fetchCollections(1);
  if (key === 'sections' && !joinedSections.value.loaded) await fetchJoinedSections();
  if (key === 'following' && !following.value.loaded) await fetchFollowing();
}

/**
 * 关注 / 取消关注
 */
async function handleFollow() {
  if (!authStore.isLoggedIn.value) {
    toast.info('登录后才能关注');
    router.push({ name: 'login', query: { redirect: route.fullPath } });
    return;
  }

  followLoading.value = true;
  try {
    const res = await userApi.toggleFollow(followingId.value);
    isFollowing.value = res.data.following;
    // 粉丝数同步更新，避免数字和按钮状态不一致
    if (profile.value) profile.value.stats.follower_count = res.data.followerCount;
    toast.success(res.message);
  } catch (error) {
    toast.error(error.message);
  } finally {
    followLoading.value = false;
  }
}

/** 进入某人主页（关注列表里点击） */
function goProfile(id) {
  router.push({ name: 'profile', params: { id } });
}

/**
 * 统一初始化：路由参数变化时全部重置并重新加载
 */
async function init() {
  activeTab.value = 'prompts';
  prompts.value = { list: [], total: 0, page: 1, totalPages: 1, loaded: false, loading: false };
  collections.value = { list: [], total: 0, page: 1, totalPages: 1, loaded: false, loading: false };
  following.value = { list: [], loaded: false, loading: false };
  joinedSections.value = { list: [], loaded: false, loading: false };

  await fetchProfile();
  if (profile.value) await fetchPrompts(1);
}

onMounted(init);
// 从一个人的主页点进另一个人的主页时，组件不会重建，必须监听参数
watch(() => route.params.id, (next, prev) => {
  if (next && next !== prev) init();
});
</script>

<template>
  <div class="page">
    <div class="container profile-wrap">
      <!-- 加载中 -->
      <div v-if="loading" class="card card--pad loading-card">
        <span class="spinner"></span>
        <span class="muted">正在加载主页…</span>
      </div>

      <!-- 加载失败 -->
      <div v-else-if="errorMessage" class="card card--pad state-card">
        <div class="state-icon">!</div>
        <h2 class="state-title">主页加载失败</h2>
        <p class="state-desc">{{ errorMessage }}</p>
        <div class="state-actions">
          <button class="btn btn-ghost btn-sm" type="button" @click="init">重试</button>
          <router-link to="/" class="btn btn-primary btn-sm">回到广场</router-link>
        </div>
      </div>

      <template v-else-if="profile">
        <!-- 个人信息卡 -->
        <section class="card profile-head">
          <div class="head-bg"></div>
          <div class="head-body">
            <div class="avatar">
              <img v-if="avatarUrl" class="avatar-img" :src="avatarUrl" :alt="displayName" />
              <template v-else>{{ avatarText }}</template>
            </div>

            <div class="head-main">
              <h1 class="username">{{ displayName }}</h1>
              <p class="join-time">
                <span v-if="joinedAt">{{ joinedAt }} 加入</span>
                <span v-else>Prompt工坊成员</span>
              </p>

              <div class="stats">
                <div class="stat">
                  <strong>{{ profile.stats.prompt_count }}</strong>
                  <span>{{ isSelf ? '发布' : '公开提示词' }}</span>
                </div>
                <div class="stat">
                  <strong>{{ profile.stats.following_count }}</strong>
                  <span>关注</span>
                </div>
                <div class="stat">
                  <strong>{{ profile.stats.follower_count }}</strong>
                  <span>粉丝</span>
                </div>
                <div class="stat">
                  <strong>{{ profile.stats.received_collection_count }}</strong>
                  <span>被收藏</span>
                </div>
                <div v-if="isSelf" class="stat">
                  <strong>{{ profile.stats.collection_count }}</strong>
                  <span>我的收藏</span>
                </div>
                <div v-if="isSelf && profile.stats.private_count > 0" class="stat">
                  <strong class="warn">{{ profile.stats.private_count }}</strong>
                  <span>私有草稿</span>
                </div>
              </div>
            </div>

            <div class="head-actions">
              <button v-if="isSelf" class="btn btn-ghost" type="button" @click="openProfileEditor">
                编辑资料
              </button>
              <router-link v-if="isSelf" to="/create" class="btn btn-primary">＋ 发布</router-link>
              <template v-else>
                <!-- 关注按钮后直接给一个私信入口：看完 TA 的作品，下一步就是聊两句 -->
                <router-link
                  :to="{ name: 'messages', params: { peerId: followingId } }"
                  class="btn btn-ghost"
                >
                  私信
                </router-link>
                <button
                  class="btn"
                  :class="isFollowing ? 'btn-ghost' : 'btn-primary'"
                  type="button"
                  :disabled="followLoading"
                  @click="handleFollow"
                >
                  <span v-if="followLoading" class="spinner spinner--sm"></span>
                  {{ isFollowing ? '已关注' : '＋ 关注' }}
                </button>
              </template>
            </div>
          </div>
        </section>

        <!-- Tab 切换 -->
        <div class="tabs">
          <button
            v-for="tab in tabs"
            :key="tab.key"
            class="tab"
            :class="{ active: activeTab === tab.key }"
            type="button"
            @click="switchTab(tab.key)"
          >
            {{ tab.label }}
            <!-- 未加载时先显示头部统计里的数字，避免出现「收藏 0」但统计是 11 的矛盾 -->
            <span v-if="tab.key === 'prompts'" class="tab-count">{{ prompts.loaded ? prompts.total : profile.stats.prompt_count }}</span>
            <span v-else-if="tab.key === 'collections'" class="tab-count">{{ collections.loaded ? collections.total : profile.stats.collection_count }}</span>
            <span v-else-if="tab.key === 'sections'" class="tab-count">{{ joinedSections.list.length }}</span>
            <span v-else-if="tab.key === 'following'" class="tab-count">{{ following.loaded ? following.list.length : profile.stats.following_count }}</span>
          </button>
        </div>

        <!-- Tab 1：发布的提示词 -->
        <div v-show="activeTab === 'prompts'">
          <div v-if="prompts.loading" class="card card--pad loading-card">
            <span class="spinner spinner--sm"></span><span class="muted">加载中…</span>
          </div>

          <div v-else-if="prompts.list.length" class="prompt-grid">
            <PromptCard
              v-for="item in prompts.list"
              :key="item.id"
              :prompt="item"
              :owner-actions="isSelf"
              @delete="requestDelete"
            />
          </div>

          <div v-else class="card empty">
            <div class="empty-icon">◇</div>
            <p class="empty-title">{{ isSelf ? '你还没有发布提示词' : 'TA 还没有公开的提示词' }}</p>
            <p class="hint">{{ isSelf ? '把课程里调好的提示词存进来吧' : '可以关注 TA，等 TA 更新' }}</p>
            <div v-if="isSelf" class="empty-actions">
              <router-link to="/create" class="btn btn-primary btn-sm">去发布</router-link>
            </div>
          </div>

          <PaginationBar
            v-if="prompts.totalPages > 1"
            :page="prompts.page"
            :total-pages="prompts.totalPages"
            :total="prompts.total"
            @update:page="fetchPrompts"
          />
        </div>

        <!-- Tab 2：我的收藏（仅本人） -->
        <div v-if="isSelf" v-show="activeTab === 'collections'">
          <div v-if="collections.loading" class="card card--pad loading-card">
            <span class="spinner spinner--sm"></span><span class="muted">加载中…</span>
          </div>

          <div v-else-if="collections.list.length" class="prompt-grid">
            <PromptCard v-for="item in collections.list" :key="item.id" :prompt="item" />
          </div>

          <div v-else class="card empty">
            <div class="empty-icon">★</div>
            <p class="empty-title">还没有收藏任何提示词</p>
            <p class="hint">在详情页点「☆ 收藏」，之后就能在这里快速找到</p>
            <div class="empty-actions">
              <router-link to="/" class="btn btn-primary btn-sm">去广场逛逛</router-link>
            </div>
          </div>

          <PaginationBar
            v-if="collections.totalPages > 1"
            :page="collections.page"
            :total-pages="collections.totalPages"
            :total="collections.total"
            @update:page="fetchCollections"
          />
        </div>

        <!-- Tab 3：加入的社区 -->
        <div v-show="activeTab === 'sections'">
          <div v-if="joinedSections.loading" class="card card--pad loading-card">
            <span class="spinner spinner--sm"></span><span class="muted">加载中…</span>
          </div>

          <div v-else-if="joinedSections.list.length" class="user-grid">
            <router-link
              v-for="sec in joinedSections.list"
              :key="sec.id"
              :to="{ name: 'community', query: { section: String(sec.id) } }"
              class="user-cell"
            >
              <span class="user-avatar section-avatar">#</span>
              <span class="user-info">
                <strong>{{ sec.name }}</strong>
                <small>{{ sec.member_count }} 位成员 · {{ sec.topic_count }} 个话题 · 吧主 {{ sec.owner_name }}</small>
              </span>
              <span class="user-arrow">→</span>
            </router-link>
          </div>

          <div v-else class="card empty">
            <div class="empty-icon">◇</div>
            <p class="empty-title">{{ isSelf ? '你还没有加入任何社区' : 'TA 还没有加入任何社区' }}</p>
            <p class="hint">{{ isSelf ? '去分区广场看看，加入感兴趣的社区吧' : '' }}</p>
            <div v-if="isSelf" class="empty-actions">
              <router-link :to="{ name: 'community-sections' }" class="btn btn-primary btn-sm">
                去分区广场
              </router-link>
            </div>
          </div>
        </div>

        <!-- Tab 4：关注的人 -->
        <div v-show="activeTab === 'following'">
          <div v-if="following.loading" class="card card--pad loading-card">
            <span class="spinner spinner--sm"></span><span class="muted">加载中…</span>
          </div>

          <div v-else-if="following.list.length" class="user-grid">
            <button
              v-for="user in following.list"
              :key="user.id"
              class="user-cell"
              type="button"
              @click="goProfile(user.id)"
            >
              <span class="user-avatar">
                <img v-if="user.avatar_url" class="avatar-img" :src="user.avatar_url" :alt="user.nickname || user.username" />
                <template v-else>{{ ((user.nickname || user.username) || '?').charAt(0).toUpperCase() }}</template>
              </span>
              <span class="user-info">
                <strong>{{ user.nickname || user.username }}</strong>
                <small>{{ user.prompt_count }} 条提示词 · {{ user.follower_count }} 粉丝</small>
              </span>
              <span class="user-arrow">→</span>
            </button>
          </div>

          <div v-else class="card empty">
            <div class="empty-icon">◎</div>
            <p class="empty-title">{{ isSelf ? '还没有关注任何人' : 'TA 还没有关注别人' }}</p>
            <p class="hint">{{ isSelf ? '在别人的主页点「＋ 关注」，就能在这里看到 TA 的更新' : '' }}</p>
          </div>
        </div>
      </template>
    </div>

    <!-- 本人资料编辑 -->
    <div v-if="profileEditorVisible" class="profile-editor-mask" @click.self="closeProfileEditor">
      <div class="profile-editor card">
        <header class="profile-editor-head">
          <strong>编辑个人资料</strong>
          <button class="icon-btn" type="button" @click="closeProfileEditor">✕</button>
        </header>

        <div class="profile-editor-body">
          <label class="field">
            <span class="field-label">显示姓名</span>
            <input
              v-model="profileForm.nickname"
              class="input"
              type="text"
              maxlength="30"
              placeholder="留空则继续使用登录用户名"
            />
          </label>

          <label class="field">
            <span class="field-label">头像</span>
            <div class="avatar-upload">
              <div class="avatar-preview">
                <img v-if="profileForm.avatar_url" class="avatar-img" :src="profileForm.avatar_url" alt="头像预览" />
                <template v-else>{{ (profileForm.nickname || '头').charAt(0).toUpperCase() }}</template>
              </div>
              <div class="avatar-upload-actions">
                <input
                  ref="avatarInputRef"
                  type="file"
                  accept="image/*"
                  class="avatar-file-input"
                  @change="handleAvatarChange"
                />
                <button class="btn btn-ghost btn-sm" type="button" :disabled="uploadingAvatar" @click="avatarInputRef?.click()">
                  <span v-if="uploadingAvatar" class="spinner spinner--sm"></span>
                  {{ profileForm.avatar_url ? '更换头像' : '上传头像' }}
                </button>
                <button
                  v-if="profileForm.avatar_url"
                  class="btn btn-ghost btn-sm"
                  type="button"
                  :disabled="uploadingAvatar || savingProfile"
                  @click="profileForm.avatar_url = ''"
                >
                  移除头像
                </button>
              </div>
            </div>
            <small class="field-hint">支持 PNG / JPG，大小不超过 5MB；上传成功后需要点保存。</small>
          </label>
        </div>

        <footer class="profile-editor-foot">
          <button class="btn btn-ghost" type="button" :disabled="savingProfile" @click="closeProfileEditor">取消</button>
          <button class="btn btn-primary" type="button" :disabled="savingProfile" @click="saveProfile">
            <span v-if="savingProfile" class="spinner spinner--sm"></span>
            保存资料
          </button>
        </footer>
      </div>
    </div>

    <!-- 删除确认 -->
    <ConfirmDialog
      v-model="deleteDialogVisible"
      title="删除这条提示词？"
      :message="`「${deleteTarget?.title || ''}」删除后无法恢复，相关评论和收藏也会一并移除。`"
      confirm-text="删除"
      :loading="deleting"
      @confirm="confirmDelete"
    />
  </div>
</template>

<style scoped>
.profile-wrap {
  max-width: 980px;
}

/* ---------------- 加载与错误 ---------------- */
.loading-card {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 40px;
  margin-bottom: 18px;
}

.state-card {
  text-align: center;
  padding: 56px 24px;
}

.state-icon {
  width: 52px;
  height: 52px;
  margin: 0 auto 14px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--c-warning-soft);
  font-size: 22px;
}

.state-title {
  font-size: 18px;
  font-weight: 700;
}

.state-desc {
  margin: 8px 0 18px;
  font-size: 13.5px;
  color: var(--c-text-2);
}

.state-actions {
  display: flex;
  justify-content: center;
  gap: 10px;
}

/* ---------------- 信息卡 ---------------- */
.profile-head {
  position: relative;
  overflow: hidden;
  margin-bottom: 18px;
}

/* 顶部渐变条，比纯白卡片更有个人主页感 */
.head-bg {
  height: 96px;
  background: linear-gradient(120deg, #4f46e5, #6366f1 45%, #0ea5e9);
  position: relative;
}

.head-bg::after {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at 82% 20%, rgba(255, 255, 255, 0.28), transparent 45%);
}

.head-body {
  display: flex;
  align-items: flex-start;
  gap: 18px;
  padding: 0 24px 22px;
  margin-top: -36px;
  position: relative;
}

.avatar {
  width: 84px;
  height: 84px;
  flex: none;
  border-radius: 22px;
  display: grid;
  place-items: center;
  font-size: 34px;
  font-weight: 800;
  color: #fff;
  background: linear-gradient(135deg, #818cf8, #4f46e5);
  border: 4px solid #fff;
  box-shadow: 0 8px 20px rgba(79, 70, 229, 0.26);
  overflow: hidden;
}

.avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.head-main {
  flex: 1;
  min-width: 0;
  padding-top: 42px;
}

.username {
  font-size: 22px;
  font-weight: 750;
  letter-spacing: -0.3px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.join-time {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--c-text-3);
}

/* 统计行 */
.stats {
  display: flex;
  flex-wrap: wrap;
  gap: 22px;
  margin-top: 14px;
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 56px;
}

.stat strong {
  font-size: 18px;
  font-weight: 700;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}

.stat strong.warn {
  color: var(--c-warning);
}

.stat span {
  font-size: 11.5px;
  color: var(--c-text-3);
}

.head-actions {
  flex: none;
  padding-top: 44px;
  display: flex;
  gap: 8px;
}

/* ---------------- Tab ---------------- */
.tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--c-border);
  overflow-x: auto;
}

.tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 11px 14px;
  border: none;
  background: transparent;
  color: var(--c-text-2);
  font-size: 14px;
  white-space: nowrap;
  transition: color var(--transition);
}

.tab:hover {
  color: var(--c-primary-dark);
}

.tab.active {
  color: var(--c-primary-dark);
  font-weight: 650;
}

/* 选中态下划线 */
.tab.active::after {
  content: '';
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: -1px;
  height: 2px;
  border-radius: 2px;
  background: var(--c-primary);
}

.tab-count {
  min-width: 18px;
  padding: 0 5px;
  height: 18px;
  border-radius: 999px;
  background: #f1f3f9;
  color: var(--c-text-2);
  font-size: 11px;
  font-weight: 600;
  display: inline-grid;
  place-items: center;
}

.tab.active .tab-count {
  background: var(--c-primary-soft);
  color: var(--c-primary-dark);
}

/* ---------------- 列表 ---------------- */
.prompt-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

/* 关注列表 */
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
  text-align: left;
  transition: all var(--transition);
}

.user-cell:hover {
  border-color: var(--c-primary-soft);
  background: var(--c-primary-light);
  transform: translateY(-2px);
}

.user-avatar {
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 12px;
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  background: linear-gradient(135deg, #a5b4fc, #6366f1);
  overflow: hidden;
}

.section-avatar {
  background: linear-gradient(135deg, #93c5fd, #3b6be8);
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
  color: var(--c-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-info small {
  font-size: 11.5px;
  color: var(--c-text-3);
}

.user-arrow {
  flex: none;
  color: var(--c-text-3);
  font-size: 14px;
}

.empty-actions {
  margin-top: 14px;
  display: flex;
  justify-content: center;
}

/* ---------------- 资料编辑弹窗 ---------------- */
.profile-editor-mask {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(17, 24, 39, 0.36);
}

.profile-editor {
  width: min(520px, 100%);
  border: none;
  box-shadow: 0 18px 48px rgba(17, 24, 39, 0.18);
}

.profile-editor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 18px;
  border-bottom: 1px solid var(--c-border);
  font-size: 15px;
}

.profile-editor-body {
  padding: 18px;
  display: grid;
  gap: 16px;
}

.profile-editor-foot {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding: 14px 18px;
  border-top: 1px solid var(--c-border);
}

.field {
  display: grid;
  gap: 8px;
}

.field-label {
  font-size: 13px;
  font-weight: 650;
  color: var(--c-text-2);
}

.field-hint {
  color: var(--c-text-3);
  font-size: 12px;
}

.avatar-upload {
  display: grid;
  grid-template-columns: 72px minmax(0, 1fr);
  gap: 14px;
  align-items: center;
}

.avatar-preview {
  width: 72px;
  height: 72px;
  border-radius: 18px;
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 26px;
  font-weight: 800;
  background: linear-gradient(135deg, #a5b4fc, #6366f1);
  overflow: hidden;
  border: 1px solid var(--c-border);
}

.avatar-upload-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.avatar-file-input {
  display: none;
}

/* ---------------- 响应式 ---------------- */
@media (max-width: 900px) {
  .prompt-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .user-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .prompt-grid {
    grid-template-columns: 1fr;
  }

  .head-body {
    flex-wrap: wrap;
    padding: 0 16px 18px;
  }

  .head-main {
    padding-top: 8px;
    flex-basis: 100%;
  }

  .head-actions {
    padding-top: 0;
    width: 100%;
  }

  .head-actions .btn {
    width: 100%;
  }

  .avatar {
    width: 68px;
    height: 68px;
    font-size: 28px;
    border-radius: 18px;
  }

  .stats {
    gap: 16px;
  }
}
</style>
