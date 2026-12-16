/**
 * 大模型优化提示词服务（src/services/aiService.js）
 * ------------------------------------------------------------
 * 调用兼容 OpenAI Chat Completions 协议的大模型接口，
 * 对用户编辑中的提示词正文做润色与结构化改写。
 *
 * 设计要点：
 *   1. 密钥/地址/模型全部来自环境变量（config.ai），代码里不写死任何密钥；
 *   2. 未配置 API_KEY 时返回明确的 503 业务错误，不影响其它功能；
 *   3. 系统提示词要求保留 {{变量}} 占位符、只输出优化后的正文，
 *      并兜底剥离模型偶尔带上的 Markdown 代码块包裹。
 */

const config = require('../config');
const logger = require('../utils/logger');
const { AppError, ValidationError } = require('../utils/errors');

const OPTIMIZE_SYSTEM_PROMPT = [
  '你是一名资深的提示词工程专家。',
  '用户会给你一段待优化的提示词，请在不改变原始意图和语言的前提下优化它：',
  '1. 明确角色、任务目标、输入信息、约束条件和输出格式；',
  '2. 让表述更清晰、结构化、可执行，去掉冗余和含糊的措辞；',
  '3. 必须原样保留正文中的所有 {{变量}} 占位符（包括变量名和双大括号），不要删除、改写或新增占位符；',
  '4. 直接输出优化后的提示词正文，不要输出解释、前言、标题或 Markdown 代码块标记。',
].join('\n');

function buildUserMessage({ title, category, platform, content }) {
  const lines = [];
  if (title && title.trim()) lines.push(`标题：${title.trim()}`);
  if (category && category.trim()) lines.push(`分类：${category.trim()}`);
  if (platform && platform.trim()) lines.push(`适配平台：${platform.trim()}`);
  lines.push('待优化的提示词正文：');
  lines.push(content.trim());
  return lines.join('\n');
}

/** 模型偶尔会把结果包在 ``` 代码块里，这里统一剥掉外层围栏 */
function stripCodeFence(text) {
  const trimmed = text.trim();
  const match = trimmed.match(/^```[a-zA-Z0-9_-]*\s*\n([\s\S]*?)\n?```$/);
  return match ? match[1].trim() : trimmed;
}

/** 提取正文中所有 {{变量}} 的变量名（去重、去首尾空白） */
function extractVariables(text) {
  const names = new Set();
  const regex = /\{\{\s*([^{}]+?)\s*\}\}/g;
  let match;
  while ((match = regex.exec(text)) !== null) {
    names.add(match[1].trim());
  }
  return [...names];
}

/** 结果里是否仍包含某个占位符（允许大括号内侧有空白） */
function hasVariable(text, name) {
  return new RegExp(`\\{\\{\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\}\\}`).test(text);
}

/** 发起一次 Chat Completions 调用，返回 { content, model } */
async function requestCompletion(messages) {
  const { apiKey, baseUrl, model, timeoutMs } = config.ai;
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model, temperature: 0.4, messages }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new AppError('大模型响应超时，请稍后重试', 504, 50401);
    }
    logger.error('调用大模型接口失败', { message: error.message });
    throw new AppError(`无法连接大模型服务：${error.message}`, 502, 50201);
  }

  let raw;
  try {
    raw = await response.text();
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      throw new AppError('大模型响应超时，请稍后重试', 504, 50401);
    }
    logger.error('读取大模型响应失败', { message: error.message });
    throw new AppError(`读取大模型响应失败：${error.message}`, 502, 50201);
  }
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    data = null;
  }

  if (!response.ok) {
    const upstreamMessage =
      (data && data.error && (data.error.message || data.error.code)) ||
      (data && data.message) ||
      `HTTP ${response.status}`;
    logger.error('大模型接口返回错误', {
      status: response.status,
      message: String(upstreamMessage).slice(0, 300),
    });
    throw new AppError(
      `大模型服务返回错误（${response.status}）：${String(upstreamMessage).slice(0, 200)}`,
      502,
      50202
    );
  }

  const result =
    data &&
    data.choices &&
    data.choices[0] &&
    data.choices[0].message &&
    typeof data.choices[0].message.content === 'string'
      ? stripCodeFence(data.choices[0].message.content)
      : '';

  if (!result) {
    throw new AppError('大模型没有返回优化结果，请稍后重试', 502, 50203);
  }

  return { content: result, model: data.model || model };
}

/**
 * 优化提示词正文
 * 若模型改动了 {{变量}} 占位符，会追加一次纠正请求重试；
 * 仍不一致时照常返回结果，并带上 warning 供前端提示用户检查。
 * @param {{title?:string, category?:string, platform?:string, content:string}} payload
 * @returns {Promise<{content:string, model:string, warning?:string}>}
 */
async function optimizePrompt(payload) {
  const { title = '', category = '', platform = '', content = '' } = payload || {};
  const text = typeof content === 'string' ? content.trim() : '';

  if (!text) {
    throw new ValidationError('请先填写提示词正文，再使用 AI 优化');
  }
  if (text.length > 10000) {
    throw new ValidationError('提示词正文过长，请精简后再优化（最多 10000 字符）');
  }

  if (!config.ai.apiKey) {
    throw new AppError(
      '尚未配置大模型 API，请在 backend/.env 填写 AI_API_KEY（以及 AI_BASE_URL、AI_MODEL）后重启后端',
      503,
      50301
    );
  }

  const baseMessages = [
    { role: 'system', content: OPTIMIZE_SYSTEM_PROMPT },
    { role: 'user', content: buildUserMessage({ title, category, platform, content: text }) },
  ];

  const originalVars = extractVariables(text);
  let output = await requestCompletion(baseMessages);

  if (originalVars.length > 0) {
    const missing = originalVars.filter((name) => !hasVariable(output.content, name));
    if (missing.length > 0) {
      logger.warn('AI 优化改动了变量占位符，发起一次纠正重试', { missing });
      const fixHint = [
        '你上一次的输出改动了原始提示词中的变量占位符。',
        `必须原样保留以下占位符（一个字符都不能改）：${missing.map((n) => `{{${n}}}`).join('、')}`,
        '请重新输出完整的优化后提示词正文，不要解释。',
      ].join('\n');
      try {
        output = await requestCompletion([
          ...baseMessages,
          { role: 'assistant', content: output.content },
          { role: 'user', content: fixHint },
        ]);
      } catch (error) {
        logger.error('纠正重试失败，保留首次优化结果', { message: error.message });
      }
    }

    const stillMissing = originalVars.filter((name) => !hasVariable(output.content, name));
    if (stillMissing.length > 0) {
      output = {
        ...output,
        warning: `AI 优化改动了变量占位符：${stillMissing.map((n) => `{{${n}}}`).join('、')}，应用前请手工核对变量名`,
      };
    }
  }

  return output;
}

module.exports = { optimizePrompt };
