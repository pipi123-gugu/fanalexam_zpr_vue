/**
 * 结构化日志（src/utils/logger.js）
 * ------------------------------------------------------------
 * 为什么不用 console.log？
 *   pm2 收集日志后需要能按级别、按 requestId 过滤，纯文本很难检索。
 *   这里统一输出一行 JSON，字段固定：time / level / message / 其它上下文，
 *   用 `pm2 logs` 或 `grep '"level":"error"'` 就能快速定位。
 *
 * 安全约定：禁止把密码、完整 token、用户隐私写进日志。
 */

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const currentLevel = LEVELS[process.env.LOG_LEVEL] || LEVELS.info;

function write(level, message, context) {
  if (LEVELS[level] < currentLevel) return;

  const record = {
    time: new Date().toISOString(),
    level,
    message,
    ...(context && typeof context === 'object' ? context : {}),
  };

  const line = JSON.stringify(record);
  // error / warn 走 stderr，方便 pm2 分开收集；没有 stdout/stderr 的运行时（如边缘函数）退回 console
  const isErr = level === 'error' || level === 'warn';
  const stream = isErr ? process.stderr : process.stdout;
  if (stream && typeof stream.write === 'function') {
    stream.write(`${line}\n`);
  } else if (isErr) {
    console.error(line);
  } else {
    console.log(line);
  }
}

module.exports = {
  debug: (message, context) => write('debug', message, context),
  info: (message, context) => write('info', message, context),
  warn: (message, context) => write('warn', message, context),
  error: (message, context) => write('error', message, context),
};
