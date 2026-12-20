<script setup>
/**
 * ============================================================
 * 变量占位实时填充预览（src/components/VariablePreview.vue）
 * ------------------------------------------------------------
 * 【差异化功能 1】纯前端字符串处理，不调用任何 AI 接口。
 *
 * 工作流程：
 *   1. 用正则 /\{\{\s*([^{}]+?)\s*\}\}/g 从提示词正文中提取所有 {{变量名}}；
 *   2. 去重并按出现顺序生成输入框（同名变量只生成一个输入框，多处联动）；
 *   3. 用户每输入一个字，预览区立即用输入值替换对应占位符（computed 自动重算）；
 *   4. 未填写的变量在预览区高亮保留 {{变量名}}，提醒用户还没填完；
 *   5. 「一键复制」输出替换完成后的完整提示词，可直接粘贴到扣子/元器里使用。
 *
 * 为什么用 computed 而不是手动替换 DOM？
 *   Vue 的响应式会在 values 变化时自动重算，不用手写防抖、不用担心漏更新，
 *   代码量小且不会出现"输入了但预览没变"的 bug。
 * ============================================================
 */
import { ref, computed, watch, nextTick } from 'vue';
import { toast } from '@/stores/toast';

const props = defineProps({
  /** 是否显示弹窗（v-model） */
  modelValue: { type: Boolean, default: false },
  /** 原始提示词正文 */
  content: { type: String, default: '' },
  /** 弹窗标题，默认“变量填充预览” */
  title: { type: String, default: '变量填充预览' },
});

const emit = defineEmits(['update:modelValue']);

// 占位符正则：允许中英文、数字、下划线、空格，且不允许内部再嵌套 { }
const PLACEHOLDER_REG = /\{\{\s*([^{}]+?)\s*\}\}/g;

// 双大括号字面量。为什么要拆成变量？
// 因为 Vue 模板里直接写 {{ }} 会被当成插值表达式解析，必须通过变量引用输出
const braceOpen = '{{';
const braceClose = '}}';

/** 变量名 → 用户填写的值 */
const values = ref({});

/** 第一个输入框 DOM，打开弹窗后自动聚焦 */
const firstInputEl = ref(null);

/** :ref 回调：只记录第一个输入框，用于自动聚焦 */
function setInputRef(el, index) {
  if (index === 0) firstInputEl.value = el;
}

/** 提取变量名（去重、保持出现顺序） */
const variableNames = computed(() => {
  const names = [];
  const seen = new Set();
  // 每次用新正则实例，避免 lastIndex 状态在多次 computed 之间串扰
  const regex = new RegExp(PLACEHOLDER_REG.source, 'g');
  let match;
  while ((match = regex.exec(props.content)) !== null) {
    const name = match[1].trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }
  return names;
});

/** 已填写的变量个数 */
const filledCount = computed(
  () => variableNames.value.filter((name) => (values.value[name] || '').trim() !== '').length
);

/** 进度百分比，用于进度条 */
const progress = computed(() =>
  variableNames.value.length === 0
    ? 0
    : Math.round((filledCount.value / variableNames.value.length) * 100)
);

/**
 * 把正文切成片段，供预览区渲染：
 *   { type:'text', text }             普通文本
 *   { type:'value', text }            已被用户替换的内容（高亮显示）
 *   { type:'var', text, name }        还没填的占位符（高亮提醒）
 */
const segments = computed(() => {
  const result = [];
  const source = props.content || '';
  const regex = new RegExp(PLACEHOLDER_REG.source, 'g');
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(source)) !== null) {
    // 占位符前面的普通文本
    if (match.index > lastIndex) {
      result.push({ type: 'text', text: source.slice(lastIndex, match.index) });
    }
    const name = match[1].trim();
    const value = (values.value[name] || '').trim();
    if (value) {
      result.push({ type: 'value', text: values.value[name] });
    } else {
      result.push({ type: 'var', text: match[0], name });
    }
    lastIndex = match.index + match[0].length;
  }

  // 末尾剩余文本
  if (lastIndex < source.length) {
    result.push({ type: 'text', text: source.slice(lastIndex) });
  }
  return result;
});

/** 替换完成后的纯文本（用于一键复制） */
const finalText = computed(() =>
  segments.value.map((seg) => seg.text).join('')
);

/**
 * 打开弹窗时：给每个变量准备空值（保留上次输入，方便反复调试同一条提示词）
 * 并用 nextTick 等 DOM 渲染完再聚焦
 */
watch(
  () => props.modelValue,
  async (visible) => {
    if (!visible) return;
    const nextValues = {};
    variableNames.value.forEach((name) => {
      nextValues[name] = values.value[name] || '';
    });
    values.value = nextValues;

    await nextTick();
    // 第一个输入框渲染完再聚焦，省去用户点一下
    firstInputEl.value?.focus?.();
  },
  { immediate: true }
);

/** 正文变化（用户返回编辑改了变量）时，清理已不存在的变量值 */
watch(variableNames, (names) => {
  const nextValues = {};
  names.forEach((name) => {
    nextValues[name] = values.value[name] || '';
  });
  values.value = nextValues;
});

function close() {
  emit('update:modelValue', false);
}

/** 清空所有输入 */
function resetAll() {
  const cleared = {};
  variableNames.value.forEach((name) => {
    cleared[name] = '';
  });
  values.value = cleared;
  toast.info('已清空全部变量');
}

/**
 * 一键复制
 * 优先用 Clipboard API；部分非 HTTPS 环境（如局域网 IP 访问）不可用，
 * 降级到 textarea + execCommand，保证课程演示时任何环境都能复制成功。
 */
async function copyResult() {
  const text = finalText.value;
  if (!text.trim()) {
    toast.error('没有可复制的内容');
    return;
  }

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }

    const missing = variableNames.value.length - filledCount.value;
    if (missing > 0) {
      toast.success(`已复制，但还有 ${missing} 个变量未填写`);
    } else {
      toast.success('已复制替换完成后的提示词');
    }
  } catch (error) {
    toast.error('复制失败，请手动选中预览内容复制');
  }
}
</script>

<template>
  <Teleport to="body">
    <transition name="fade">
      <div v-if="modelValue" class="vp-mask" @click.self="close">
        <div class="vp-dialog" role="dialog" aria-modal="true" :aria-label="title">
          <!-- 头部 -->
          <header class="vp-head">
            <div>
              <h3 class="vp-title">{{ title }}</h3>
              <p class="vp-sub">
                共识别到 <strong>{{ variableNames.length }}</strong> 个变量，
                已填写 <strong>{{ filledCount }}</strong> 个
              </p>
            </div>
            <button class="vp-close" type="button" aria-label="关闭" @click="close">×</button>
          </header>

          <!-- 无变量时的引导 -->
          <div v-if="variableNames.length === 0" class="vp-empty">
            <div class="empty-icon">◇</div>
            <p class="empty-title">这段提示词里没有变量占位符</p>
            <p class="hint">
              在正文中用双大括号写变量，例如：
              <code class="mono">{{ braceOpen }}用户问题{{ braceClose }}</code>
              ，保存后就能在这里实时填充预览。
            </p>
          </div>

          <!-- 有变量：左侧输入、右侧预览 -->
          <div v-else class="vp-body">
            <!-- 左：变量输入 -->
            <section class="vp-panel">
              <div class="vp-panel-head">
                <span class="vp-panel-title">填写变量</span>
                <button class="vp-link" type="button" @click="resetAll">清空</button>
              </div>

              <div class="vp-fields">
                <label
                  v-for="(name, index) in variableNames"
                  :key="name"
                  class="vp-field"
                  :class="{ 'is-filled': (values[name] || '').trim() }"
                >
                  <span class="vp-field-name mono">{{ braceOpen }}{{ name }}{{ braceClose }}</span>
                  <input
                    :ref="(el) => setInputRef(el, index)"
                    v-model="values[name]"
                    class="input"
                    type="text"
                    :placeholder="`填写「${name}」的内容`"
                  />
                </label>
              </div>

              <div class="vp-progress">
                <div class="vp-progress-bar">
                  <div class="vp-progress-inner" :style="{ width: `${progress}%` }"></div>
                </div>
                <span class="vp-progress-text">{{ filledCount }} / {{ variableNames.length }}</span>
              </div>
            </section>

            <!-- 右：实时预览 -->
            <section class="vp-panel vp-panel--preview">
              <div class="vp-panel-head">
                <span class="vp-panel-title">实时预览</span>
                <span class="vp-tip">填充内容会即时替换</span>
              </div>
              <pre class="vp-preview"><template v-for="(seg, index) in segments" :key="index"><mark
                    v-if="seg.type === 'value'"
                    class="vp-hl-value"
                  >{{ seg.text }}</mark><mark
                    v-else-if="seg.type === 'var'"
                    class="vp-hl-var"
                  >{{ seg.text }}</mark><template v-else>{{ seg.text }}</template></template></pre>
            </section>
          </div>

          <!-- 底部操作 -->
          <footer class="vp-foot">
            <span class="vp-foot-hint">
              <template v-if="variableNames.length && filledCount < variableNames.length">
                还有 {{ variableNames.length - filledCount }} 个变量未填写
              </template>
              <template v-else-if="variableNames.length">全部变量已填写完成</template>
              <template v-else>保存提示词后即可使用此功能</template>
            </span>
            <div class="row">
              <button class="btn btn-ghost" type="button" @click="close">关闭</button>
              <button
                class="btn btn-primary"
                type="button"
                :disabled="!content.trim()"
                @click="copyResult"
              >
                一键复制结果
              </button>
            </div>
          </footer>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<style scoped>
/* ---------------- 遮罩与弹窗 ---------------- */
.vp-mask {
  position: fixed;
  inset: 0;
  z-index: 1500;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(30, 34, 42, 0.42);
  backdrop-filter: blur(3px);
}

.vp-dialog {
  width: min(980px, 100%);
  max-height: calc(100vh - 48px);
  display: flex;
  flex-direction: column;
  background: var(--c-surface);
  border-radius: 18px;
  box-shadow: var(--shadow-lg);
  overflow: hidden;
  animation: vp-in 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}

@keyframes vp-in {
  from {
    opacity: 0;
    transform: translateY(12px) scale(0.985);
  }
}

/* ---------------- 头部 ---------------- */
.vp-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding: 20px 24px 16px;
  border-bottom: 1px solid var(--c-border);
  background: linear-gradient(180deg, #fafbfc, #ffffff);
}

.vp-title {
  font-size: 17px;
  font-weight: 700;
}

.vp-sub {
  margin-top: 3px;
  font-size: 12.5px;
  color: var(--c-text-3);
}

.vp-sub strong {
  color: var(--c-accent);
}

.vp-close {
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

.vp-close:hover {
  background: var(--c-accent-soft);
  color: var(--c-accent);
}

/* ---------------- 空状态 ---------------- */
.vp-empty {
  padding: 56px 24px;
  text-align: center;
}

.vp-empty code {
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--c-accent-soft);
  color: var(--c-accent);
  font-size: 12px;
}

/* ---------------- 主体两栏 ---------------- */
.vp-body {
  display: grid;
  grid-template-columns: minmax(280px, 0.85fr) minmax(0, 1.15fr);
  gap: 0;
  min-height: 0;
  flex: 1;
}

.vp-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 16px 20px 18px;
  overflow-y: auto;
}

.vp-panel--preview {
  border-left: 1px solid var(--c-border);
  background: var(--c-surface-2);
}

.vp-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
  flex: none;
}

.vp-panel-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--c-text);
}

.vp-tip {
  font-size: 11.5px;
  color: var(--c-text-3);
}

.vp-link {
  border: none;
  background: none;
  padding: 0;
  font-size: 12px;
  color: var(--c-accent);
}

.vp-link:hover {
  text-decoration: underline;
}

/* ---------------- 变量输入 ---------------- */
.vp-fields {
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
  padding-right: 2px;
}

.vp-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.vp-field-name {
  font-size: 12px;
  color: var(--c-text-2);
  background: #eef1f3;
  border: 1px solid var(--c-border);
  border-radius: 6px;
  padding: 2px 8px;
  align-self: flex-start;
  transition: all var(--transition);
}

/* 已填写的变量标签变绿，一眼看出进度 */
.vp-field.is-filled .vp-field-name {
  color: #4a6b52;
  background: #e9efe8;
  border-color: #cddacd;
}

/* ---------------- 进度条 ---------------- */
.vp-progress {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 16px;
  flex: none;
}

.vp-progress-bar {
  flex: 1;
  height: 6px;
  border-radius: 999px;
  background: #e4e8ea;
  overflow: hidden;
}

.vp-progress-inner {
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #3a3e45, #8a9199);
  transition: width 0.25s ease;
}

.vp-progress-text {
  font-size: 12px;
  color: var(--c-text-3);
  font-variant-numeric: tabular-nums;
}

/* ---------------- 预览区 ---------------- */
.vp-preview {
  margin: 0;
  padding: 16px;
  flex: 1;
  min-height: 180px;
  max-height: 46vh;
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

/* 已替换内容：淡绿底，视觉上“这块已经被填好了” */
.vp-hl-value {
  background: #e9efe8;
  color: #34543c;
  border-radius: 4px;
  padding: 1px 2px;
  font-weight: 500;
}

/* 未填占位符：淡黄底 + 虚线，提醒还需填写 */
.vp-hl-var {
  background: #f5efdd;
  color: #7a5c22;
  border-radius: 4px;
  padding: 1px 2px;
  font-weight: 600;
  outline: 1px dashed var(--c-accent-bright);
}

/* ---------------- 底部 ---------------- */
.vp-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 24px;
  border-top: 1px solid var(--c-border);
  background: #fafbfc;
  flex: none;
}

.vp-foot-hint {
  font-size: 12.5px;
  color: var(--c-text-3);
}

/* ---------------- 小屏：上下堆叠 ---------------- */
@media (max-width: 820px) {
  .vp-mask {
    padding: 12px;
  }

  .vp-body {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }

  .vp-panel--preview {
    border-left: none;
    border-top: 1px solid var(--c-border);
  }

  .vp-preview {
    max-height: 34vh;
  }

  .vp-foot {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }

  .vp-foot .row {
    justify-content: flex-end;
  }
}
</style>
