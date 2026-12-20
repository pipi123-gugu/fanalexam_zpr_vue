/**
 * 用户自备大模型配置（src/utils/aiConfig.js）
 * ------------------------------------------------------------
 * 配置只保存在当前浏览器的 localStorage，服务端不保存。
 * 每次点击「AI 优化」时，配置随该次请求传给后端转发，费用由用户自己的模型账号承担。
 */

const STORAGE_KEY = 'pw_ai_config_v1';

/** 常见兼容 OpenAI Chat Completions 协议的服务预设 */
export const AI_PRESETS = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  {
    id: 'qwen',
    name: '通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
  },
  {
    id: 'zhipu',
    name: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-flash',
  },
  {
    id: 'siliconflow',
    name: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-7B-Instruct',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
];

/** 读取已保存的配置；不存在或损坏时返回 null */
export function loadAiConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    const apiKey = typeof data.apiKey === 'string' ? data.apiKey.trim() : '';
    const baseUrl = typeof data.baseUrl === 'string' ? data.baseUrl.trim() : '';
    const model = typeof data.model === 'string' ? data.model.trim() : '';
    if (!apiKey && !baseUrl && !model) return null;
    return { apiKey, baseUrl, model };
  } catch (error) {
    return null;
  }
}

/** 保存配置到当前浏览器 */
export function saveAiConfig(config) {
  const data = {
    apiKey: String(config?.apiKey || '').trim(),
    baseUrl: String(config?.baseUrl || '').trim(),
    model: String(config?.model || '').trim(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch (error) {
    return false;
  }
}

/** 移除已保存的配置 */
export function clearAiConfig() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (error) {
    /* 本地存储不可用时无需处理 */
  }
}

/** 配置是否完整（字段齐全且接口地址为 https） */
export function isAiConfigComplete(config) {
  if (!config) return false;
  const { apiKey, baseUrl, model } = config;
  if (!apiKey || !baseUrl || !model) return false;
  try {
    const url = new URL(baseUrl);
    return url.protocol === 'https:';
  } catch (error) {
    return false;
  }
}

/**
 * 校验表单配置，返回错误文案；通过时返回空字符串
 * @param {{provider?:string, apiKey:string, baseUrl:string, model:string}} form
 */
export function validateAiConfig(form) {
  const apiKey = String(form?.apiKey || '').trim();
  const baseUrl = String(form?.baseUrl || '').trim();
  const model = String(form?.model || '').trim();

  if (!apiKey) return '请填写你的 API Key';
  if (apiKey.length < 8 || apiKey.length > 300 || /\s/.test(apiKey)) {
    return 'API Key 格式不正确，请检查是否复制完整';
  }
  if (!baseUrl) return '请填写接口地址（Base URL）';

  let url;
  try {
    url = new URL(baseUrl);
  } catch (error) {
    return '接口地址格式不正确，应类似 https://api.deepseek.com/v1';
  }
  if (url.protocol !== 'https:') return '接口地址必须以 https:// 开头';
  if (url.username || url.password) return '接口地址不能包含账号或密码';

  if (!model) return '请填写模型名称';
  if (model.length > 100 || /\s/.test(model)) return '模型名称格式不正确';

  return '';
}
