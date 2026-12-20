<script setup>
/**
 * 发布提示词页（src/views/PromptCreateView.vue）
 * ------------------------------------------------------------
 * 表单字段（与后端 CREATE 接口一一对应）：
 *   标题 title、分类 category、正文 content、备注 note、
 *   截图 image_url、适配平台 platform、公开/私有 is_public
 *
 * 两个交互要点：
 *   1. 截图是「先上传拿到 URL，再随表单提交」——选完立刻能看到预览，
 *      提交失败重试时不用重新选图；
 *   2. 正文里含 {{变量}} 时，顶部会出现「变量填充预览」按钮，
 *      点开就是差异化组件 VariablePreview，可以直接试填。
 */
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import VariablePreview from '@/components/VariablePreview.vue';
import AiConfigDialog from '@/components/AiConfigDialog.vue';
import { promptApi, uploadApi, aiApi } from '@/api';
import { loadAiConfig, isAiConfigComplete } from '@/utils/aiConfig';
import { toast } from '@/stores/toast';

const route = useRoute();
const router = useRouter();

// 同一份表单复用两个场景：/create 发布，/prompts/:id/edit 编辑
const promptId = computed(() => route.params.id);
const isEdit = computed(() => Boolean(promptId.value));
const pageLoading = ref(false);
const pageError = ref('');

const form = ref({
  title: '',
  category: 'RAG 知识库',
  content: '',
  note: '',
  platform: '通用大模型',
  isPublic: 1,
});

// 分类下拉选项从后端白名单接口动态获取（保证与后端校验永远一致）
const categories = ref([]);

// 平台字段已从界面下线（广场不再按平台筛选），但仍随表单提交默认值，
// 兼容数据库 NOT NULL 约束与历史数据
const DEFAULT_PLATFORM = '通用大模型';

const submitting = ref(false);
const errorMessage = ref('');

// 模板里要展示的字面量 {{ }} 必须放在 JS 字符串里再引用，
// 否则 Vue 会把它们当成插值表达式解析（编译报错）
const varTokenName = '{{变量名}}';
const contentPlaceholder =
  '粘贴或编写提示词正文，变量用双大括号包裹，例如：\n你是一名{{角色}}，请根据{{检索内容}}回答{{用户问题}}。';

// ---------------- 截图上传 ----------------
const imageUrl = ref('');
const uploading = ref(false);
const fileInput = ref(null);

/** 图片完整地址：相对路径时浏览器会按当前域补全（开发环境走 Vite 代理） */
const imagePreview = computed(() => imageUrl.value);

/** 正文里识别到的变量数量，实时显示在正文框下方 */
const variableCount = computed(() => {
  const matches = form.value.content.match(/\{\{\s*[^{}]+\s*\}\}/g);
  return matches ? new Set(matches).size : 0;
});

const previewVisible = ref(false);

// ---------------- AI 优化（使用用户自己的模型配置） ----------------
const aiLoading = ref(false);
const aiDialogVisible = ref(false);
const aiOriginal = ref('');
const aiResult = ref('');
const aiConfigVisible = ref(false);
const aiAutoOptimize = ref(false);
/** 管理员演示默认 API：仅 demo 账号获取到，普通用户为 null */
const defaultAiConfig = ref(null);

/** 调用后端接口，用用户自备的模型配置优化正文，先展示对比结果由用户决定 */
async function performOptimize(aiConfig) {
  if (aiLoading.value) return;
  if (form.value.content.trim().length < 5) {
    toast.error('请先填写提示词正文（至少 5 个字符）');
    return;
  }

  aiLoading.value = true;
  try {
    const res = await aiApi.optimize({
      title: form.value.title.trim(),
      category: form.value.category,
      platform: form.value.platform,
      content: form.value.content,
      aiConfig,
    });
    aiOriginal.value = form.value.content;
    aiResult.value = res.data.content;
    aiDialogVisible.value = true;
    if (res.data.warning) {
      toast.info(res.data.warning);
    }
  } catch (error) {
    toast.error(error.message);
  } finally {
    aiLoading.value = false;
  }
}

/** 加载管理员演示默认 API 配置（普通用户拿不到，不影响使用自己的配置） */
async function loadDefaultAiConfig() {
  try {
    const res = await aiApi.defaultConfig();
    const config = res.data && res.data.config;
    defaultAiConfig.value = isAiConfigComplete(config) ? config : null;
  } catch (error) {
    defaultAiConfig.value = null;
  }
}

/** 点击「AI 优化」：优先用已保存的个人配置；演示账号可用默认 API；都没有则先弹配置窗 */
function handleOptimize() {
  if (aiLoading.value) return;
  if (form.value.content.trim().length < 5) {
    toast.error('请先填写提示词正文（至少 5 个字符）');
    return;
  }

  const aiConfig = loadAiConfig() || defaultAiConfig.value;
  if (!isAiConfigComplete(aiConfig)) {
    aiAutoOptimize.value = true;
    toast.info('请先填写你自己的大模型 API 配置');
    aiConfigVisible.value = true;
    return;
  }
  performOptimize(aiConfig);
}

/** 打开配置弹窗（仅查看/修改，不自动触发优化） */
function openAiSettings() {
  aiAutoOptimize.value = false;
  aiConfigVisible.value = true;
}

/** 配置保存成功：如果是由「AI 优化」引导打开的，立即继续优化 */
function handleAiConfigSaved(aiConfig) {
  if (!aiAutoOptimize.value) return;
  aiAutoOptimize.value = false;
  performOptimize(aiConfig);
}

/** 采用优化结果：覆盖正文，用户随后可继续编辑或直接发布 */
function applyOptimized() {
  if (!aiResult.value.trim()) return;
  form.value.content = aiResult.value;
  aiDialogVisible.value = false;
  toast.success('已应用 AI 优化结果');
}

function triggerFilePicker() {
  fileInput.value?.click();
}

/** 选图后立即上传 */
async function handleFileChange(event) {
  const file = event.target.files?.[0];
  // 清空 input 的值，保证同一个文件再次选择也能触发 change
  event.target.value = '';
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    toast.error('请选择图片文件（PNG / JPG / WEBP / GIF）');
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    toast.error('图片大小不能超过 5MB');
    return;
  }

  uploading.value = true;
  try {
    const res = await uploadApi.uploadImage(file);
    imageUrl.value = res.data.url;
    toast.success('截图上传成功');
  } catch (error) {
    toast.error(error.message);
  } finally {
    uploading.value = false;
  }
}

/** 移除截图：只清空表单里的地址，服务端文件保留（课程作业不做文件删除接口） */
function removeImage() {
  imageUrl.value = '';
}

// ---------------- 提交 ----------------
function validate() {
  if (form.value.title.trim().length < 2) return '标题至少需要 2 个字符';
  if (form.value.content.trim().length < 5) return '提示词正文至少需要 5 个字符';
  if (form.value.note.length > 500) return '备注不能超过 500 个字符';
  return '';
}

async function handleSubmit() {
  errorMessage.value = '';

  const message = validate();
  if (message) {
    errorMessage.value = message;
    return;
  }

  submitting.value = true;
  try {
    const payload = {
      title: form.value.title.trim(),
      category: form.value.category,
      content: form.value.content,
      note: form.value.note,
      imageUrl: imageUrl.value,
      // 平台已不在界面选择：发布走默认值，编辑保留原值
      platform: isEdit.value ? form.value.platform : DEFAULT_PLATFORM,
      isPublic: form.value.isPublic,
    };

    if (isEdit.value) {
      const res = await promptApi.update(promptId.value, payload);
      toast.success('修改成功');
      router.push({ name: 'prompt-detail', params: { id: res.data.id } });
    } else {
      const res = await promptApi.create(payload);
      toast.success('发布成功');
      router.push({ name: 'prompt-detail', params: { id: res.data.id } });
    }
  } catch (error) {
    errorMessage.value = error.message;
  } finally {
    submitting.value = false;
  }
}

/** 编辑模式：拉取原内容回填表单（后端会校验只能看自己的私有内容） */
async function loadPromptForEdit() {
  if (!isEdit.value) return;
  pageLoading.value = true;
  pageError.value = '';
  try {
    const res = await promptApi.detail(promptId.value);
    const detail = res.data.prompt;
    if (!detail.is_owner) {
      pageError.value = '只能编辑自己发布的提示词';
      return;
    }
    form.value.title = detail.title || '';
    form.value.category = detail.category;
    form.value.content = detail.content || '';
    form.value.note = detail.note || '';
    form.value.platform = detail.platform;
    form.value.isPublic = detail.is_public ? 1 : 0;
    imageUrl.value = detail.image_url || '';
    document.title = '编辑提示词 · Prompt工坊';
  } catch (error) {
    pageError.value = error.message || '加载失败，请稍后重试';
  } finally {
    pageLoading.value = false;
  }
}

onMounted(async () => {
  loadDefaultAiConfig();
  // 动态拉取分类白名单（同步后端最新分类体系），失败则用空列表兜底
  try {
    const res = await promptApi.options();
    categories.value = res.data.categories;
  } catch (error) {
    /* 静默失败：保留空列表 */
  }
  loadPromptForEdit();
});
</script>

<template>
  <div class="page">
    <div class="container create-layout">
      <!-- 编辑模式：加载中 / 加载失败 -->
      <div v-if="pageLoading" class="card card--pad page-state">
        <span class="spinner"></span>
        <span class="muted">正在加载提示词…</span>
      </div>
      <div v-else-if="pageError" class="card card--pad page-state">
        <p class="page-error-text">{{ pageError }}</p>
        <div class="page-error-actions">
          <button class="btn btn-ghost btn-sm" type="button" @click="loadPromptForEdit">重试</button>
          <router-link to="/" class="btn btn-primary btn-sm">回到首页</router-link>
        </div>
      </div>

      <!-- 主表单 -->
      <form v-else class="card card--pad form-card" @submit.prevent="handleSubmit">
        <header class="form-header">
          <h1 class="page-title">{{ isEdit ? '编辑提示词' : '发布提示词' }}</h1>
        </header>

        <!-- 标题 -->
        <div class="field">
          <label class="label" for="f-title">
            标题<span class="req">*</span>
          </label>
          <input
            id="f-title"
            v-model="form.title"
            class="input"
            type="text"
            maxlength="100"
            placeholder="例如：RAG 知识库问答助手（带引用约束）"
          />
          <span class="hint">{{ form.title.length }} / 100</span>
        </div>

        <!-- 分类（平台字段已下线，不再展示） -->
        <div class="field">
          <label class="label" for="f-category">
            分类<span class="req">*</span>
          </label>
          <select id="f-category" v-model="form.category" class="select">
            <option v-for="item in categories" :key="item" :value="item">{{ item }}</option>
          </select>
        </div>

        <!-- 正文 -->
        <div class="field">
          <div class="label-row">
            <label class="label" for="f-content">
              提示词正文<span class="req">*</span>
            </label>
            <div class="label-actions">
              <button
                class="btn btn-ghost btn-sm"
                type="button"
                :disabled="aiLoading || submitting"
                title="使用你自己的大模型 API 优化提示词正文"
                @click="handleOptimize"
              >
                <span v-if="aiLoading" class="spinner spinner--sm"></span>
                {{ aiLoading ? 'AI 优化中…' : 'AI 优化' }}
              </button>
              <button
                class="btn btn-ghost btn-sm"
                type="button"
                :disabled="aiLoading || submitting"
                title="配置你自己的 API Key、接口地址与模型"
                @click="openAiSettings"
              >
                AI 设置
              </button>
              <button
                class="btn btn-ghost btn-sm"
                type="button"
                :disabled="variableCount === 0"
                :title="variableCount === 0 ? '正文里还没有 {{变量}} 占位符' : '打开变量填充预览'"
                @click="previewVisible = true"
              >
                变量填充预览
                <span v-if="variableCount > 0" class="badge">{{ variableCount }}</span>
              </button>
            </div>
          </div>
          <textarea
            id="f-content"
            v-model="form.content"
            class="textarea textarea--code"
            maxlength="10000"
            :placeholder="contentPlaceholder"
          ></textarea>
          <div class="hint-row">
            <span class="hint">
              识别到
              <strong :class="{ highlight: variableCount > 0 }">{{ variableCount }}</strong>
              个变量占位符（{{ varTokenName }}）
            </span>
            <span class="hint">{{ form.content.length }} / 10000</span>
          </div>
        </div>

        <!-- 截图 -->
        <div class="field">
          <label class="label">截图（可选）</label>

          <div v-if="!imageUrl" class="upload-box" :class="{ 'is-busy': uploading }">
            <input
              ref="fileInput"
              class="file-input"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              @change="handleFileChange"
            />
            <div v-if="uploading" class="upload-inner">
              <span class="spinner"></span>
              <span class="upload-title">正在上传…</span>
            </div>
            <button v-else class="upload-inner upload-trigger" type="button" @click="triggerFilePicker">
              <span class="upload-icon">＋</span>
              <span class="upload-title">点击上传截图</span>
              <span class="hint">支持 PNG / JPG / WEBP / GIF，单张不超过 5MB</span>
            </button>
          </div>

          <div v-else class="image-preview">
            <img :src="imagePreview" alt="截图预览" />
            <div class="image-actions">
              <button class="btn btn-ghost btn-sm" type="button" @click="triggerFilePicker">
                重新上传
              </button>
              <button class="btn btn-danger btn-sm" type="button" @click="removeImage">
                移除
              </button>
            </div>
          </div>
        </div>

        <!-- 备注 -->
        <div class="field">
          <label class="label" for="f-note">备注 / 使用说明（可选）</label>
          <textarea
            id="f-note"
            v-model="form.note"
            class="textarea"
            style="min-height: 92px"
            maxlength="500"
            placeholder="例如：用于第 6 周 RAG 实验，{{检索内容}} 填向量库返回的 top3 片段。"
          ></textarea>
          <span class="hint">{{ form.note.length }} / 500</span>
        </div>

        <!-- 公开 / 私有 -->
        <div class="field">
          <label class="label">可见范围<span class="req">*</span></label>
          <div class="radio-group">
            <label class="radio-card" :class="{ 'is-active': form.isPublic === 1 }">
              <input v-model.number="form.isPublic" type="radio" :value="1" />
              <span>
                <strong>公开</strong>
                <span>所有同学都能在提示词广场看到</span>
              </span>
            </label>
            <label class="radio-card" :class="{ 'is-active': form.isPublic === 0 }">
              <input v-model.number="form.isPublic" type="radio" :value="0" />
              <span>
                <strong>私有</strong>
                <span>仅自己可见，适合还没调好的草稿</span>
              </span>
            </label>
          </div>
        </div>

        <p v-if="errorMessage" class="form-error">{{ errorMessage }}</p>

        <div class="form-actions">
          <button class="btn btn-ghost" type="button" @click="router.back()">取消</button>
          <button class="btn btn-primary" type="submit" :disabled="submitting || uploading">
            <span v-if="submitting" class="spinner spinner--sm"></span>
            {{ submitting ? (isEdit ? '保存中…' : '发布中…') : (isEdit ? '保存修改' : '发布提示词') }}
          </button>
        </div>
      </form>
    </div>

    <!-- 差异化功能 1：变量填充预览 -->
    <VariablePreview v-model="previewVisible" :content="form.content" />

    <!-- 用户自己的大模型 API 配置（管理员 demo 自动回填演示默认 API） -->
    <AiConfigDialog
      v-model="aiConfigVisible"
      :default-config="defaultAiConfig"
      @saved="handleAiConfigSaved"
    />

    <!-- AI 优化结果对比弹窗 -->
    <Teleport to="body">
      <transition name="fade">
        <div v-if="aiDialogVisible" class="ai-mask" @click.self="aiDialogVisible = false">
          <div class="ai-dialog" role="dialog" aria-modal="true" aria-label="AI 优化结果">
            <header class="ai-head">
              <h3 class="ai-title">AI 优化结果</h3>
              <button class="ai-close" type="button" aria-label="关闭" @click="aiDialogVisible = false">
                ×
              </button>
            </header>

            <div class="ai-body">
              <section class="ai-panel">
                <span class="ai-panel-title">原文</span>
                <pre class="ai-pre">{{ aiOriginal }}</pre>
              </section>
              <section class="ai-panel ai-panel--result">
                <span class="ai-panel-title">优化后</span>
                <pre class="ai-pre">{{ aiResult }}</pre>
              </section>
            </div>

            <footer class="ai-foot">
              <button class="btn btn-ghost" type="button" @click="aiDialogVisible = false">
                放弃
              </button>
              <button class="btn btn-primary" type="button" @click="applyOptimized">
                采用优化结果
              </button>
            </footer>
          </div>
        </div>
      </transition>
    </Teleport>
  </div>
</template>

<style scoped>
.create-layout {
  display: grid;
  grid-template-columns: minmax(0, 860px);
  gap: 22px;
  align-items: start;
  justify-content: center;
}

.form-card {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.page-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 48px 24px;
  text-align: center;
}

.page-error-text {
  font-size: 14px;
  color: var(--c-text-2);
}

.page-error-actions {
  display: flex;
  gap: 10px;
}

.form-header {
  padding-bottom: 16px;
  border-bottom: 1px solid var(--c-border);
}

.form-header code {
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--c-accent-soft);
  color: var(--c-accent);
  font-size: 12.5px;
}

.grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.label-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.badge {
  display: inline-grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  margin-left: 2px;
  border-radius: 999px;
  background: var(--c-primary);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
}

.hint-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.highlight {
  color: var(--c-accent);
}

/* ---------------- 上传 ---------------- */
.file-input {
  display: none;
}

.upload-box {
  border: 1.5px dashed var(--c-border-strong);
  border-radius: var(--radius);
  background: var(--c-surface-2);
  transition: all var(--transition);
}

.upload-box:hover {
  border-color: var(--c-accent);
  background: var(--c-accent-soft);
}

.upload-inner {
  width: 100%;
  padding: 26px 16px;
  border: none;
  background: transparent;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  text-align: center;
}

.upload-trigger {
  cursor: pointer;
}

.upload-icon {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--c-accent-soft);
  color: var(--c-accent);
  font-size: 20px;
  line-height: 1;
}

.upload-title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--c-text);
}

.image-preview {
  position: relative;
  border: 1px solid var(--c-border);
  border-radius: var(--radius);
  overflow: hidden;
  background: #fafbfc;
}

.image-preview img {
  width: 100%;
  max-height: 320px;
  object-fit: contain;
}

.image-actions {
  display: flex;
  gap: 8px;
  padding: 10px 12px;
  border-top: 1px solid var(--c-border);
  background: var(--c-surface);
}

/* ---------------- 底部操作 ---------------- */
.form-error {
  padding: 9px 12px;
  border-radius: var(--radius-sm);
  background: var(--c-danger-soft);
  color: #8c3324;
  font-size: 12.5px;
  border: 1px solid #f0d5d0;
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 16px;
  border-top: 1px solid var(--c-border);
}

/* ---------------- AI 优化对比弹窗 ---------------- */
.ai-mask {
  position: fixed;
  inset: 0;
  z-index: 1500;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(30, 34, 42, 0.42);
  backdrop-filter: blur(3px);
}

.ai-dialog {
  width: min(980px, 100%);
  max-height: calc(100vh - 48px);
  display: flex;
  flex-direction: column;
  background: var(--c-surface);
  border-radius: 18px;
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}

.ai-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px 24px;
  border-bottom: 1px solid var(--c-border);
  background: linear-gradient(180deg, #fafbfc, #ffffff);
}

.ai-title {
  font-size: 17px;
  font-weight: 700;
}

.ai-close {
  flex: none;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--c-text-3);
  font-size: 22px;
  line-height: 1;
  transition: all var(--transition);
}

.ai-close:hover {
  background: var(--c-accent-soft);
  color: var(--c-accent);
}

.ai-body {
  display: grid;
  grid-template-columns: 1fr 1fr;
  min-height: 0;
  flex: 1;
}

.ai-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  padding: 16px 20px 18px;
}

.ai-panel--result {
  border-left: 1px solid var(--c-border);
  background: var(--c-surface-2);
}

.ai-panel-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--c-text);
}

.ai-pre {
  margin: 0;
  padding: 14px;
  flex: 1;
  min-height: 180px;
  max-height: 50vh;
  overflow: auto;
  font-family: 'JetBrains Mono', 'Cascadia Code', Consolas, 'Courier New', monospace;
  font-size: 13px;
  line-height: 1.75;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--c-text);
  background: #fff;
  border: 1px solid var(--c-border);
  border-radius: var(--radius);
}

.ai-foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  padding: 14px 24px;
  border-top: 1px solid var(--c-border);
  background: #fafbfc;
}

/* ---------------- 响应式 ---------------- */
@media (max-width: 820px) {
  .ai-mask {
    padding: 12px;
  }

  .ai-body {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }

  .ai-panel--result {
    border-left: none;
    border-top: 1px solid var(--c-border);
  }

  .ai-pre {
    max-height: 34vh;
  }
}

@media (max-width: 560px) {
  .grid-2 {
    grid-template-columns: 1fr;
  }
}
</style>
