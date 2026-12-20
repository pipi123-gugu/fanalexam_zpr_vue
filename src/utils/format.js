/**
 * 展示格式化工具（src/utils/format.js）
 * ------------------------------------------------------------
 * 后端返回的时间已经是 "2026-12-14 20:00:00" 字符串（dateStrings: true），
 * 这里只做「截断到分钟」与「相对时间」两种展示，避免页面里到处写 slice。
 */

/**
 * 2026-12-14 20:00:00 → 2026-12-14 20:00
 */
export function formatDateTime(value) {
  if (!value) return '';
  return String(value).slice(0, 16);
}

/**
 * 2026-12-14 20:00:00 → 3 分钟前 / 2 小时前 / 12-14
 * 列表卡片用相对时间更符合浏览习惯
 */
export function formatFromNow(value) {
  if (!value) return '';
  // Safari 不支持 "2026-12-14 20:00:00"，替换成 ISO 风格再解析
  const date = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return formatDateTime(value);

  const diff = Date.now() - date.getTime();
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (diff < minute) return '刚刚';
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`;
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`;
  if (diff < 7 * day) return `${Math.floor(diff / day)} 天前`;

  const month = String(date.getMonth() + 1).padStart(2, '0');
  const dayOfMonth = String(date.getDate()).padStart(2, '0');
  const year = date.getFullYear();
  // 跨年才显示年份，否则 "12-14" 更紧凑
  return year === new Date().getFullYear() ? `${month}-${dayOfMonth}` : `${year}-${month}-${dayOfMonth}`;
}

/**
 * 正文摘要：去掉多余空白，截断到指定长度
 */
export function summarize(text, length = 120) {
  if (!text) return '';
  const flat = String(text).replace(/\s+/g, ' ').trim();
  return flat.length > length ? `${flat.slice(0, length)}…` : flat;
}
