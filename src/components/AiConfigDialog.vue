<script setup>
/**
 * 用户自备大模型配置弹窗（src/components/AiConfigDialog.vue）
 * ------------------------------------------------------------
 * 选择常用服务商预设或自定义，填写 API Key / 接口地址 / 模型名称。
 * 配置只写入当前浏览器 localStorage，调用时随单次请求发送给后端转发。
 */
import { ref, computed, watch, nextTick } from 'vue';
import {
  AI_PRESETS,
  loadAiConfig,
  saveAiConfig,
  clearAiConfig,
  validateAiConfig,
} from '@/utils/aiConfig';
import { toast } from '@/stores/toast';

const props = defineProps({
  /** 是否显示弹窗（v-model） */
  modelValue: { type: Boolean, default: false },
  /** 管理员演示默认 API 配置（仅 demo 账号有值，普通用户为 null） */
  defaultConfig: { type: Object, default: null },
});

const emit = defineEmits(['update:modelValue', 'saved', 'removed']);

const provider = ref('deepseek');
const form = ref({
  apiKey: '',
  baseUrl: AI_PRESETS[0].baseUrl,
  model: AI_PRESETS[0].model,
});
const showKey = ref(false);
const error = ref('');
const hasSaved = ref(false);
const keyInput = ref(null);

function findPresetByBaseUrl(baseUrl) {
  const normalized = String(baseUrl || '').trim().replace(/\/+$/, '').toLowerCase();
  return AI_PRESETS.find((item) => item.baseUrl.toLowerCase() === normalized) || null;
}

/** 是否正在使用演示默认配置（未保存到本地且表单未被改动） */
const isDefaultPrefilled = computed(() => {
  if (hasSaved.value || !props.defaultConfig) return false;
  const def = props.defaultConfig;
  return (
    form.value.apiKey === def.apiKey &&
    form.value.baseUrl === def.baseUrl &&
    form.value.model === def.model
  );
});

/** 打开时回填：已保存的个人配置 > 管理员演示默认 API > 默认预设 */
function resetForm() {
  error.value = '';
  showKey.value = false;
  const saved = loadAiConfig();
  hasSaved.value = Boolean(saved);

  const fallback = saved || props.defaultConfig;
  if (fallback) {
    form.value = {
      apiKey: fallback.apiKey,
      baseUrl: fallback.baseUrl,
      model: fallback.model,
    };
    const preset = findPresetByBaseUrl(fallback.baseUrl);
    provider.value = preset ? preset.id : 'custom';
  } else {
    const first = AI_PRESETS[0];
    provider.value = first.id;
    form.value = {
      apiKey: '',
      baseUrl: first.baseUrl,
      model: first.model,
    };
  }
}

watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return;
    resetForm();
    nextTick(() => keyInput.value?.focus());
  }
);

function choosePreset(preset) {
  provider.value = preset.id;
  form.value.baseUrl = preset.baseUrl;
  form.value.model = preset.model;
  error.value = '';
}

function chooseCustom() {
  provider.value = 'custom';
  error.value = '';
}

function onManualEdit() {
  if (provider.value !== 'custom') {
    const preset = AI_PRESETS.find((item) => item.id === provider.value);
    if (!preset || preset.baseUrl !== form.value.baseUrl.trim() || preset.model !== form.value.model.trim()) {
      provider.value = 'custom';
    }
  }
  error.value = '';
}

function close() {
  emit('update:modelValue', false);
}

function handleSave() {
  const message = validateAiConfig(form.value);
  if (message) {
    error.value = message;
    return;
  }

  const config = {
    apiKey: form.value.apiKey.trim(),
    baseUrl: form.value.baseUrl.trim(),
    model: form.value.model.trim(),
  };
  if (!saveAiConfig(config)) {
    error.value = '当前浏览器禁用了本地存储，无法保存配置';
    return;
  }
  emit('saved', config);
  close();
}

function handleClear() {
  clearAiConfig();
  emit('removed');
  toast.success('已移除本地保存的模型配置');
  close();
}
</script>

<template>
  <Teleport to="body">
    <transition name="fade">
      <div v-if="modelValue" class="ai-mask" @click.self="close">
        <div class="ai-dialog" role="dialog" aria-modal="true" aria-label="我的大模型 API 配置">
          <header class="ai-head">
            <div>
              <h3 class="ai-title">我的大模型 API</h3>
              <p class="ai-sub">使用你自己的模型账号，调用费用由你的服务商账户承担</p>
            </div>
            <button class="ai-close" type="button" aria-label="关闭" @click="close">×</button>
          </header>

          <form class="ai-form" @submit.prevent="handleSave">
            <div class="ai-field">
              <span class="ai-label">模型服务</span>
              <div class="ai-presets">
                <button
                  v-for="preset in AI_PRESETS"
                  :key="preset.id"
                  type="button"
                  class="ai-preset"
                  :class="{ 'is-active': provider === preset.id }"
                  @click="choosePreset(preset)"
                >
                  {{ preset.name }}
                </button>
                <button
                  type="button"
                  class="ai-preset"
                  :class="{ 'is-active': provider === 'custom' }"
                  @click="chooseCustom"
                >
                  自定义
                </button>
              </div>
            </div>

            <div class="ai-field">
              <label class="ai-label" for="ai-key">API Key</label>
              <div class="ai-key-wrap">
                <input
                  id="ai-key"
                  ref="keyInput"
                  v-model="form.apiKey"
                  class="input"
                  :type="showKey ? 'text' : 'password'"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="粘贴你在模型平台申请的 API Key"
                  @input="error = ''"
                />
                <button class="ai-key-toggle" type="button" @click="showKey = !showKey">
                  {{ showKey ? '隐藏' : '显示' }}
                </button>
              </div>
            </div>

            <div class="ai-field">
              <label class="ai-label" for="ai-base">接口地址（Base URL）</label>
              <input
                id="ai-base"
                v-model="form.baseUrl"
                class="input"
                type="url"
                autocomplete="off"
                spellcheck="false"
                placeholder="https://api.deepseek.com/v1"
                @input="onManualEdit"
              />
            </div>

            <div class="ai-field">
              <label class="ai-label" for="ai-model">模型名称</label>
              <input
                id="ai-model"
                v-model="form.model"
                class="input"
                type="text"
                autocomplete="off"
                spellcheck="false"
                placeholder="例如 deepseek-chat"
                @input="onManualEdit"
              />
            </div>

            <p v-if="isDefaultPrefilled" class="ai-note">
              已回填演示默认 API（仅管理员账号可用），可直接优化；也可改成你自己的配置后保存。
            </p>
            <p v-else class="ai-note">
              配置仅保存在当前浏览器，优化时随本次请求转发给模型服务，平台不做存储。
            </p>
            <p v-if="error" class="ai-error">{{ error }}</p>

            <footer class="ai-foot">
              <button v-if="hasSaved" class="ai-clear" type="button" @click="handleClear">
                移除已保存配置
              </button>
              <div class="ai-foot-actions">
                <button class="btn btn-ghost" type="button" @click="close">取消</button>
                <button class="btn btn-primary" type="submit">保存并启用</button>
              </div>
            </footer>
          </form>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<style scoped>
.ai-mask {
  position: fixed;
  inset: 0;
  z-index: 1550;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(30, 34, 42, 0.42);
  backdrop-filter: blur(3px);
}

.ai-dialog {
  width: min(560px, 100%);
  max-height: calc(100vh - 40px);
  display: flex;
  flex-direction: column;
  background: var(--c-surface);
  border-radius: 18px;
  box-shadow: var(--shadow-lg);
  overflow: auto;
}

.ai-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  padding: 18px 22px;
  border-bottom: 1px solid var(--c-border);
  background: linear-gradient(180deg, #fafbfc, #ffffff);
}

.ai-title {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  color: var(--c-text);
}

.ai-sub {
  margin: 6px 0 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--c-text-2);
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

.ai-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 18px 22px 20px;
}

.ai-field {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ai-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text);
}

.ai-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.ai-preset {
  padding: 6px 12px;
  font-size: 12.5px;
  color: var(--c-text-2);
  background: var(--c-surface);
  border: 1px solid var(--c-border);
  border-radius: 999px;
  transition: color var(--transition), border-color var(--transition), background var(--transition);
}

.ai-preset:hover {
  color: var(--c-accent);
  border-color: var(--c-accent);
}

.ai-preset.is-active {
  color: var(--c-accent);
  border-color: var(--c-accent);
  background: var(--c-accent-soft);
  font-weight: 600;
}

.ai-key-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.ai-key-wrap .input {
  width: 100%;
  padding-right: 58px;
}

.ai-key-toggle {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  padding: 5px 8px;
  font-size: 12px;
  color: var(--c-text-2);
  background: transparent;
  border: none;
  border-radius: 6px;
  transition: color var(--transition), background var(--transition);
}

.ai-key-toggle:hover {
  color: var(--c-accent);
  background: var(--c-accent-soft);
}

.ai-form .input {
  width: 100%;
}

.ai-note {
  margin: 0;
  font-size: 12px;
  line-height: 1.65;
  color: var(--c-text-3);
}

.ai-error {
  margin: 0;
  padding: 9px 12px;
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--c-danger);
  background: var(--c-danger-soft);
  border-radius: var(--radius-sm);
}

.ai-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 14px;
  border-top: 1px solid var(--c-border);
}

.ai-foot-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-left: auto;
}

.ai-clear {
  padding: 6px 4px;
  font-size: 12.5px;
  color: var(--c-text-3);
  background: transparent;
  border: none;
  transition: color var(--transition);
}

.ai-clear:hover {
  color: var(--c-danger);
}

@media (max-width: 560px) {
  .ai-mask {
    padding: 12px;
  }

  .ai-head,
  .ai-form {
    padding-left: 16px;
    padding-right: 16px;
  }

  .ai-foot {
    flex-wrap: wrap;
  }
}
</style>
