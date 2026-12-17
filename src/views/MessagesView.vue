<script setup>
/**
 * 私信（src/views/MessagesView.vue）
 * ------------------------------------------------------------
 * 布局参照微信电脑版：
 *   左侧：会话列表（搜索、头像、最后一条消息、时间、未读红点）
 *   右侧：聊天区（时间分隔、我的气泡在右、对方气泡在左、底部输入框）
 *
 * 交互约定：
 *   · 打开会话即把对方发来的消息标记已读（后端 GET /messages/:peerId 的副作用）
 *   · Enter 发送，Shift + Enter 换行，中文输入法选字时的回车不发送
 *   · 每 8 秒轮询一次，有对方新消息就追加气泡（课程作业不引入 WebSocket）
 *   · 左侧 ＋ 打开选人弹窗，搜到人即可发起新会话
 */
import { ref, computed, nextTick, onMounted, onUnmounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { messageApi, userApi } from '@/api';
import { authStore } from '@/stores/auth';
import { messageStore } from '@/stores/message';
import { toast } from '@/stores/toast';

const route = useRoute();
const router = useRouter();

/** 每次拉取的消息条数 */
const PAGE_SIZE = 40;
/** 轮询间隔（毫秒） */
const POLL_INTERVAL = 8000;

const conversations = ref([]);
const conversationsLoading = ref(true);
const keyword = ref('');

const activePeer = ref(null);
const messages = ref([]);
const messagesLoading = ref(false);
const historyLoading = ref(false);
const hasMore = ref(false);

const draft = ref('');
const sending = ref(false);

/**
 * 移动端（≤860px）单栏切换标记：
 * false → 只显示左侧会话列表；true → 只显示右侧对话。
 * 桌面端双栏恒显，此标记不起作用（只在媒体查询里生效）。
 */
const mobileChatOpen = ref(false);

/** 移动端对话页顶部的「‹ 返回」：回到会话列表（桌面端此按钮隐藏） */
function backToList() {
  mobileChatOpen.value = false;
}

// 选人弹窗
const picking = ref(false);
const pickKeyword = ref('');
const pickList = ref([]);
const pickLoading = ref(false);

const scrollBox = ref(null);
const inputRef = ref(null);

let pollTimer = null;
/** 请求序号：快速切换会话时，只认最后一次请求的返回结果，避免旧请求把消息写进新会话 */
let loadSeq = 0;

/** 左侧本地过滤：会话数量很少，不需要再请求后端 */
const filteredConversations = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  if (!kw) return conversations.value;
  return conversations.value.filter(
    (item) =>
      item.peer_name.toLowerCase().includes(kw) ||
      (item.last_content || '').toLowerCase().includes(kw)
  );
});

/* ---------------- 时间格式化 ---------------- */
function toDate(value) {
  return new Date(String(value).replace(' ', 'T'));
}

function pad(number) {
  return String(number).padStart(2, '0');
}

/** 会话列表里的时间：今天 HH:mm，昨天「昨天」，一周内「周三」，更早 MM-DD */
function formatListTime(value) {
  if (!value) return '';
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return '昨天';

  if (now.getTime() - date.getTime() < 7 * 86400000) {
    return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][date.getDay()];
  }
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** 气泡上方的时间分隔：今天只显示 HH:mm，跨天补日期 */
function formatBubbleTime(value) {
  const date = toDate(value);
  if (Number.isNaN(date.getTime())) return '';

  const hm = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return hm;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return `昨天 ${hm}`;

  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${hm}`;
}

/** 与上一条间隔超过 5 分钟才显示时间，避免每条气泡上面都挂一个时间 */
function showTimeAt(index) {
  const current = messages.value[index];
  if (!current) return false;
  if (index === 0) return true;
  const prev = messages.value[index - 1];
  return toDate(current.create_time).getTime() - toDate(prev.create_time).getTime() > 5 * 60 * 1000;
}

/* ---------------- 数据加载 ---------------- */
/**
 * 会话列表
 * @param {boolean} showLoading 轮询时不需要骨架/错误提示
 */
async function fetchConversations(showLoading = true) {
  if (showLoading) conversationsLoading.value = true;
  try {
    const res = await messageApi.conversations();
    conversations.value = res.data.list;
  } catch (error) {
    if (showLoading) toast.error(error.message);
  } finally {
    conversationsLoading.value = false;
  }
}

/**
 * 打开某个会话
 * @param {number|string} peerId 对方用户 id
 * @param {{updateRoute?:boolean}} options 轮询/路由驱动时不要再改地址
 */
async function openConversation(peerId, { updateRoute = true } = {}) {
  const id = Number(peerId);
  if (!id) return;
  if (activePeer.value && activePeer.value.id === id && messages.value.length) {
    // 已经在这个会话里，只需把未读清零
    const existed = conversations.value.find((item) => item.peer_id === id);
    if (existed) existed.unread = 0;
    return;
  }

  messagesLoading.value = true;
  messages.value = [];
  hasMore.value = false;

  const seq = (loadSeq += 1);

  try {
    const res = await messageApi.history(id, { limit: PAGE_SIZE });
    // 期间又点了别的会话，这次结果直接丢弃
    if (seq !== loadSeq) return;

    activePeer.value = res.data.peer;
    messages.value = res.data.messages;
    hasMore.value = res.data.has_more;
    // 移动端：会话打开成功后切到全屏对话视图
    mobileChatOpen.value = true;

    // 会话列表里还没有这个人（直接从链接进来 / 刚发起新会话）时补一条
    const existed = conversations.value.find((item) => item.peer_id === id);
    if (existed) {
      existed.unread = 0;
    } else {
      const last = res.data.messages[res.data.messages.length - 1];
      conversations.value.unshift({
        peer_id: id,
        peer_name: res.data.peer.nickname || res.data.peer.username,
        peer_avatar_url: res.data.peer.avatar_url || null,
        last_content: last ? last.content : '',
        last_time: last ? last.create_time : '',
        last_from_me: last ? last.mine : false,
        unread: 0,
      });
    }

    if (updateRoute && String(route.params.peerId) !== String(id)) {
      router.replace({ name: 'messages', params: { peerId: id } });
    }

    messageStore.refresh();
    await nextTick();
    scrollToBottom(false);
    inputRef.value?.focus();
  } catch (error) {
    if (seq === loadSeq) toast.error(error.message);
  } finally {
    // 只有最后一次请求才关掉加载态，否则会把新会话的 loading 提前关掉
    if (seq === loadSeq) messagesLoading.value = false;
  }
}

/** 往上翻更早的历史：保持视口位置不跳动 */
async function loadMore() {
  if (!activePeer.value || !hasMore.value || historyLoading.value) return;
  const oldest = messages.value[0];
  if (!oldest) return;

  historyLoading.value = true;
  const box = scrollBox.value;
  const prevHeight = box ? box.scrollHeight : 0;

  try {
    const res = await messageApi.history(activePeer.value.id, {
      before: oldest.id,
      limit: PAGE_SIZE,
    });
    messages.value = [...res.data.messages, ...messages.value];
    hasMore.value = res.data.has_more;

    await nextTick();
    if (box) box.scrollTop = box.scrollHeight - prevHeight;
  } catch (error) {
    toast.error(error.message);
  } finally {
    historyLoading.value = false;
  }
}

/** 滚到底部 */
function scrollToBottom(smooth = false) {
  const box = scrollBox.value;
  if (!box) return;
  box.scrollTo({ top: box.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
}

/* ---------------- 发送 ---------------- */
async function handleSend() {
  const content = draft.value.trim();
  if (!content || sending.value) return;
  if (!activePeer.value) {
    toast.info('请先在左侧选择一个会话');
    return;
  }

  sending.value = true;
  try {
    const res = await messageApi.send({ receiver_id: activePeer.value.id, content });
    messages.value.push(res.data.message);
    draft.value = '';

    // 会话列表同步：这个会话挪到最前面，预览改成刚发的内容
    const index = conversations.value.findIndex((item) => item.peer_id === res.data.receiver.id);
    const next = {
      peer_id: res.data.receiver.id,
      peer_name: res.data.receiver.nickname || res.data.receiver.username,
      peer_avatar_url: res.data.receiver.avatar_url || null,
      last_content: res.data.message.content,
      last_time: res.data.message.create_time,
      last_from_me: true,
      unread: 0,
    };
    if (index >= 0) conversations.value.splice(index, 1);
    conversations.value.unshift(next);

    await nextTick();
    scrollToBottom(true);
    messageStore.refresh();
  } catch (error) {
    toast.error(error.message);
  } finally {
    sending.value = false;
    inputRef.value?.focus();
  }
}

/** Enter 发送 / Shift+Enter 换行；中文输入法选字中的回车不发送 */
function onKeydown(event) {
  if (event.key !== 'Enter' || event.shiftKey) return;
  if (event.isComposing) return;
  event.preventDefault();
  handleSend();
}

/* ---------------- 选人发起新会话 ---------------- */
async function openPicker() {
  picking.value = true;
  pickKeyword.value = '';
  await searchUsers();
}

async function searchUsers() {
  pickLoading.value = true;
  try {
    const res = await userApi.search(pickKeyword.value.trim());
    pickList.value = res.data.list;
  } catch (error) {
    toast.error(error.message);
  } finally {
    pickLoading.value = false;
  }
}

/** 选中某人：关掉弹窗并直接打开和 TA 的会话 */
function startChat(user) {
  picking.value = false;
  openConversation(user.id);
}

/* ---------------- 轮询 ---------------- */
async function poll() {
  // 记住这次轮询针对谁：await 期间用户可能已经切到别的会话
  const peer = activePeer.value;
  // 会话列表的未读数要跟着变（别人发来新消息时左侧红点立刻出现）
  await fetchConversations(false);
  if (!peer) return;

  try {
    const res = await messageApi.history(peer.id, { limit: PAGE_SIZE });
    if (!activePeer.value || activePeer.value.id !== peer.id) return;

    const lastId = messages.value.length ? messages.value[messages.value.length - 1].id : 0;
    const fresh = res.data.messages.filter((item) => item.id > lastId);
    if (fresh.length) {
      messages.value.push(...fresh);
      await nextTick();
      scrollToBottom(true);
    }
    messageStore.refresh();
  } catch (error) {
    /* 轮询失败静默：不要用 toast 反复打断用户 */
  }
}

function startPolling() {
  stopPolling();
  pollTimer = setInterval(poll, POLL_INTERVAL);
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

/* ---------------- 生命周期 ---------------- */
onMounted(async () => {
  await fetchConversations();

  const peerId = Number(route.params.peerId);
  if (peerId) await openConversation(peerId, { updateRoute: false });

  startPolling();
  // 私信页自己会轮询未读，暂停顶栏那份，避免同时打两个接口
  messageStore.stopTimer();
});

onUnmounted(() => {
  stopPolling();
  // 离开私信页，恢复顶栏红点轮询
  messageStore.start();
});

// 从「个人主页 → 私信」跳过来时地址变了但组件复用，需要重新打开会话
watch(
  () => route.params.peerId,
  (next) => {
    const id = Number(next);
    if (!id) return;
    if (activePeer.value && activePeer.value.id === id) return;
    openConversation(id, { updateRoute: false });
  }
);
</script>

<template>
  <div class="page msg-page">
    <div class="container">
      <div class="chat card" :class="{ 'chat--mobile-open': mobileChatOpen }">
        <!-- ---------- 左：会话列表 ---------- -->
        <aside class="chat-side">
          <div class="side-head">
            <div class="mini-search">
              <span class="mini-search-icon" aria-hidden="true">⌕</span>
              <input v-model="keyword" type="search" placeholder="搜索会话" maxlength="30" />
            </div>
            <button class="icon-btn" type="button" title="发起新会话" @click="openPicker">＋</button>
          </div>

          <div class="conv-scroll">
            <div v-if="conversationsLoading" class="side-empty">
              <span class="spinner spinner--sm"></span> 加载中…
            </div>

            <template v-else-if="filteredConversations.length">
              <button
                v-for="conv in filteredConversations"
                :key="conv.peer_id"
                class="conv"
                :class="{ active: activePeer && activePeer.id === conv.peer_id }"
                type="button"
                @click="openConversation(conv.peer_id)"
              >
                <span class="conv-avatar">
                  <img v-if="conv.peer_avatar_url" class="avatar-img" :src="conv.peer_avatar_url" :alt="conv.peer_name" />
                  <template v-else>{{ (conv.peer_name || '?').charAt(0).toUpperCase() }}</template>
                </span>
                <span class="conv-body">
                  <span class="conv-top">
                    <strong class="conv-name">{{ conv.peer_name }}</strong>
                    <span class="conv-time">{{ formatListTime(conv.last_time) }}</span>
                  </span>
                  <span class="conv-bottom">
                    <span class="conv-msg">
                      <template v-if="conv.last_from_me">我：</template>
                      {{ conv.last_content || '还没有消息' }}
                    </span>
                    <span v-if="conv.unread > 0" class="conv-badge">
                      {{ conv.unread > 99 ? '99+' : conv.unread }}
                    </span>
                  </span>
                </span>
              </button>
            </template>

            <div v-else class="side-empty side-empty--block">
              <p class="se-title">还没有会话</p>
              <p class="hint">点右上角 ＋ 搜索同学，发起第一次私信</p>
            </div>
          </div>
        </aside>

        <!-- ---------- 右：聊天区 ---------- -->
        <section class="chat-main">
          <template v-if="activePeer">
            <header class="chat-head">
              <button class="chat-back" type="button" aria-label="返回会话列表" @click="backToList">‹</button>
              <strong class="chat-peer">{{ activePeer.nickname || activePeer.username }}</strong>
              <router-link
                :to="{ name: 'profile', params: { id: activePeer.id } }"
                class="chat-profile-link"
              >
                个人主页 →
              </router-link>
            </header>

            <div ref="scrollBox" class="chat-body">
              <div v-if="hasMore" class="load-more">
                <button
                  class="btn btn-ghost btn-sm"
                  type="button"
                  :disabled="historyLoading"
                  @click="loadMore"
                >
                  <span v-if="historyLoading" class="spinner spinner--sm"></span>
                  加载更早的消息
                </button>
              </div>

              <div v-if="messagesLoading" class="chat-loading">
                <span class="spinner"></span>
              </div>

              <template v-else>
                <div v-for="(msg, index) in messages" :key="msg.id">
                  <div v-if="showTimeAt(index)" class="time-divider">
                    {{ formatBubbleTime(msg.create_time) }}
                  </div>
                  <div class="bubble-row" :class="msg.mine ? 'is-mine' : 'is-peer'">
                    <span class="bubble-avatar">
                      <img
                        v-if="msg.mine ? authStore.avatarUrl.value : activePeer.avatar_url"
                        class="avatar-img"
                        :src="msg.mine ? authStore.avatarUrl.value : activePeer.avatar_url"
                        :alt="msg.mine ? authStore.nickname.value : (activePeer.nickname || activePeer.username)"
                      />
                      <template v-else>
                        {{
                          (msg.mine ? authStore.nickname.value : activePeer.nickname || activePeer.username)
                            .charAt(0)
                            .toUpperCase()
                        }}
                      </template>
                    </span>
                    <div class="bubble">{{ msg.content }}</div>
                  </div>
                </div>

                <div v-if="!messages.length" class="chat-empty">
                  <div class="chat-empty-icon">✉</div>
                  <p class="chat-empty-title">和 {{ activePeer.nickname || activePeer.username }} 还没有聊过</p>
                  <p class="hint">发条消息打个招呼吧，比如「你那条 RAG 提示词挺好用的」</p>
                </div>
              </template>
            </div>

            <footer class="chat-composer">
              <textarea
                ref="inputRef"
                v-model="draft"
                class="composer-input"
                rows="3"
                maxlength="1000"
                placeholder="说点什么…（Enter 发送，Shift + Enter 换行）"
                @keydown="onKeydown"
              ></textarea>
              <div class="composer-bar">
                <span class="hint">{{ draft.length }} / 1000</span>
                <button
                  class="btn btn-primary btn-sm"
                  type="button"
                  :disabled="!draft.trim() || sending"
                  @click="handleSend"
                >
                  <span v-if="sending" class="spinner spinner--sm"></span>
                  发送
                </button>
              </div>
            </footer>
          </template>

          <!-- 未选择会话 -->
          <div v-else class="chat-placeholder">
            <div class="ph-icon">✉</div>
            <p class="ph-title">选择一个会话开始聊天</p>
            <p class="hint">也可以点左侧 ＋ 搜索同学，发起新的私信</p>
            <button class="btn btn-primary btn-sm" type="button" @click="openPicker">
              ＋ 发起私信
            </button>
          </div>
        </section>
      </div>
    </div>

    <!-- ---------- 选人弹窗 ---------- -->
    <transition name="fade">
      <div v-if="picking" class="modal-mask" @click.self="picking = false">
        <div class="picker card">
          <header class="picker-head">
            <strong>发起私信</strong>
            <button class="icon-btn" type="button" @click="picking = false">✕</button>
          </header>

          <form class="picker-search" @submit.prevent="searchUsers">
            <input
              v-model="pickKeyword"
              class="input"
              type="search"
              placeholder="搜索姓名或用户名，留空查看活跃同学"
              maxlength="50"
            />
            <button class="btn btn-primary btn-sm" type="submit">搜索</button>
          </form>

          <div class="picker-list">
            <div v-if="pickLoading" class="picker-loading">
              <span class="spinner spinner--sm"></span> 加载中…
            </div>

            <button
              v-for="user in pickList"
              :key="user.id"
              class="picker-item"
              type="button"
              @click="startChat(user)"
            >
              <span class="conv-avatar">
                <img v-if="user.avatar_url" class="avatar-img" :src="user.avatar_url" :alt="user.nickname || user.username" />
                <template v-else>{{ ((user.nickname || user.username) || '?').charAt(0).toUpperCase() }}</template>
              </span>
              <span class="picker-info">
                <strong>{{ user.nickname || user.username }}</strong>
                <small>{{ user.prompt_count }} 条提示词 · {{ user.follower_count }} 粉丝</small>
              </span>
              <span class="picker-go">聊天 →</span>
            </button>

            <p v-if="!pickLoading && !pickList.length" class="picker-empty">
              没有找到用户，换个关键词试试
            </p>
          </div>
        </div>
      </div>
    </transition>
  </div>
</template>

<style scoped>
.msg-page {
  padding: 18px 0 28px;
}

/* 两栏：左侧固定 300px，右侧自适应 */
.chat {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  height: calc(100vh - var(--header-height) - 140px);
  min-height: 540px;
  max-height: 920px;
  overflow: hidden;
}

/* ---------------- 左侧会话列表 ---------------- */
.chat-side {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--c-border);
  background: #f8f9fc;
}

.side-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px;
  border-bottom: 1px solid var(--c-border);
}

.mini-search {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 10px;
  background: #fff;
  border: 1px solid var(--c-border-strong);
  border-radius: 8px;
}

.mini-search:focus-within {
  border-color: var(--c-primary);
  box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.1);
}

.mini-search-icon {
  font-size: 13px;
  color: var(--c-text-3);
}

.mini-search input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  font-family: inherit;
  font-size: 13px;
  color: var(--c-text);
}

.icon-btn {
  width: 34px;
  height: 34px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 8px;
  border: 1px solid var(--c-border-strong);
  background: #fff;
  color: var(--c-text-2);
  font-size: 16px;
  line-height: 1;
  transition: all var(--transition);
}

.icon-btn:hover {
  color: var(--c-primary);
  border-color: var(--c-primary-soft);
  background: var(--c-primary-light);
}

.conv-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 6px;
}

.conv {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px;
  border: none;
  border-radius: 10px;
  background: transparent;
  text-align: left;
  transition: background var(--transition);
}

.conv:hover {
  background: rgba(31, 36, 55, 0.05);
}

/* 当前会话：主色浅底 + 左侧色条，扫一眼就知道在聊哪个 */
.conv.active {
  background: var(--c-primary-soft);
  box-shadow: inset 3px 0 0 var(--c-primary);
}

.conv-avatar {
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 9px;
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 16px;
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

.conv-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.conv-top {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.conv-name {
  font-size: 13.5px;
  font-weight: 650;
  color: var(--c-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conv-time {
  margin-left: auto;
  flex: none;
  font-size: 11px;
  color: var(--c-text-3);
}

.conv-bottom {
  display: flex;
  align-items: center;
  gap: 8px;
}

.conv-msg {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  color: var(--c-text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 未读红点：和微信一样的红色小角标 */
.conv-badge {
  flex: none;
  min-width: 17px;
  height: 17px;
  padding: 0 5px;
  border-radius: 9px;
  background: #fa5151;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  display: grid;
  place-items: center;
}

.side-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 32px 16px;
  font-size: 12.5px;
  color: var(--c-text-3);
}

.side-empty--block {
  flex-direction: column;
  text-align: center;
  gap: 4px;
}

.se-title {
  font-size: 13.5px;
  font-weight: 650;
  color: var(--c-text-2);
}

/* ---------------- 右侧聊天区 ---------------- */
.chat-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  /* 微信聊天区是浅灰底，气泡才有层次 */
  background: #f2f3f5;
}

.chat-head {
  flex: none;
  height: 54px;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 0 20px;
  background: #fff;
  border-bottom: 1px solid var(--c-border);
}

.chat-peer {
  font-size: 15px;
  font-weight: 650;
}

/* 移动端返回按钮：桌面恒隐藏（display:none），≤860px 才显示 */
.chat-back {
  display: none;
  flex: none;
  width: 30px;
  height: 30px;
  margin-left: -6px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--c-primary);
  font-size: 22px;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  transition: background var(--transition);
}

.chat-back:active {
  background: var(--c-primary-light);
}

.chat-profile-link {
  font-size: 12px;
  color: var(--c-text-3);
}

.chat-profile-link:hover {
  color: var(--c-primary);
}

.chat-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 20px 10px;
}

.load-more {
  text-align: center;
  margin-bottom: 10px;
}

.chat-loading {
  display: grid;
  place-items: center;
  padding: 40px 0;
}

.time-divider {
  text-align: center;
  font-size: 11.5px;
  color: #9aa0b0;
  margin: 10px 0 10px;
}

/* 气泡行：对方在左，我在右（flex-direction 反转即可） */
.bubble-row {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin-bottom: 12px;
}

.bubble-row.is-mine {
  flex-direction: row-reverse;
}

.bubble-avatar {
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 6px;
  display: grid;
  place-items: center;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  background: linear-gradient(135deg, #a5b4fc, #6366f1);
  overflow: hidden;
}

.bubble {
  max-width: 62%;
  padding: 9px 13px;
  border-radius: 6px;
  font-size: 14px;
  line-height: 1.65;
  /* 保留用户输入的换行，长英文串不撑破气泡 */
  white-space: pre-wrap;
  word-break: break-word;
  color: #1f2437;
  background: #fff;
  border: 1px solid rgba(31, 36, 55, 0.06);
}

/* 自己的消息用微信同款绿色 */
.is-mine .bubble {
  background: #95ec69;
  border-color: #89dd5f;
}

.chat-empty {
  text-align: center;
  padding: 60px 20px;
  color: var(--c-text-3);
}

.chat-empty-icon {
  font-size: 32px;
  opacity: 0.5;
  margin-bottom: 10px;
}

.chat-empty-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--c-text-2);
  margin-bottom: 4px;
}

/* 输入区 */
.chat-composer {
  flex: none;
  padding: 10px 14px 12px;
  background: #fff;
  border-top: 1px solid var(--c-border);
}

.composer-input {
  width: 100%;
  min-height: 62px;
  max-height: 150px;
  padding: 4px 2px;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  font-family: inherit;
  font-size: 14px;
  line-height: 1.65;
  color: var(--c-text);
}

.composer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

/* 未选择会话时的占位 */
.chat-placeholder {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  text-align: center;
  padding: 40px 24px;
}

.ph-icon {
  font-size: 38px;
  opacity: 0.4;
  margin-bottom: 4px;
}

.ph-title {
  font-size: 15px;
  font-weight: 650;
  color: var(--c-text-2);
}

.chat-placeholder .btn {
  margin-top: 8px;
}

/* ---------------- 选人弹窗 ---------------- */
.modal-mask {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(20, 24, 40, 0.42);
  backdrop-filter: blur(2px);
}

.picker {
  width: min(460px, 100%);
  max-height: 76vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--c-surface);
  box-shadow: var(--shadow-lg);
}

.picker-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
  border-bottom: 1px solid var(--c-border);
}

.picker-search {
  flex: none;
  display: flex;
  gap: 8px;
  padding: 12px 16px;
}

.picker-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 8px 10px;
}

.picker-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 24px;
  font-size: 12.5px;
  color: var(--c-text-3);
}

.picker-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px;
  border: none;
  border-radius: 10px;
  background: transparent;
  text-align: left;
  transition: background var(--transition);
}

.picker-item:hover {
  background: var(--c-primary-light);
}

.picker-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.picker-info strong {
  font-size: 13.5px;
  font-weight: 650;
}

.picker-info small {
  font-size: 11.5px;
  color: var(--c-text-3);
}

.picker-go {
  flex: none;
  font-size: 12px;
  font-weight: 600;
  color: var(--c-primary);
}

.picker-empty {
  padding: 24px;
  text-align: center;
  font-size: 12.5px;
  color: var(--c-text-3);
}

/* ---------------- 响应式 ---------------- */
/* ≤860px：列表 ↔ 对话 单栏切换（参考手机版微信），
   取代旧的「上 240px 列表 + 下聊天」挤压式双栏 */
@media (max-width: 860px) {
  .chat {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr);
    height: calc(100vh - var(--header-height) - 90px);
    min-height: 0;
  }

  .chat-side {
    border-right: none;
    border-bottom: none;
    grid-row: 1;
  }

  .chat-main {
    grid-row: 1;
    grid-column: 1;
  }

  /* 进入对话：列表让位，对话独占整屏 */
  .chat--mobile-open .chat-side {
    display: none;
  }

  /* 未选会话：对话栏让位，只显示列表 */
  .chat:not(.chat--mobile-open) .chat-main {
    display: none;
  }

  .chat-back {
    display: grid;
    place-items: center;
  }

  .chat-head {
    padding: 0 12px;
    gap: 8px;
  }

  .bubble {
    max-width: 76%;
  }
}
</style>
