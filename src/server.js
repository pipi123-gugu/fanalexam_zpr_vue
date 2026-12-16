/**
 * 服务启动入口（src/server.js）
 * ------------------------------------------------------------
 * 启动顺序（缺一不可）：
 *   1. 读取配置（config/index.js 已完成必填项校验，配置错会在这里直接抛错）
 *   2. 自检数据库连接 —— 连不上就退出，不做“假启动”
 *   3. 监听端口
 *   4. 注册优雅停机 —— pm2 reload / Ctrl+C 时先停止接收新请求、关闭连接池再退出
 *
 * 这样部署到服务器后，`pm2 status` 显示 online 就说明服务是真能用的，
 * 而不是“进程在跑但数据库连不上，所有接口 500”。
 */

const app = require('./app');
const config = require('./config');
const db = require('./config/db');
const logger = require('./utils/logger');

let server = null;

async function bootstrap() {
  try {
    logger.info('正在启动 Prompt工坊后端服务', {
      env: config.env,
      port: config.port,
      node: process.version,
    });

    // ---- 1. 数据库自检 ----
    try {
      await db.testConnection();
    } catch (error) {
      logger.error('数据库连接失败，服务启动中止', {
        message: error.message,
        code: error.code,
        hint: '请检查：1) 本机网络能否访问 Supabase 2) .env 中 DATABASE_URL 是否为完整连接串（含密码） 3) Supabase 项目是否被暂停 4) 是否已执行 npm run init-db 建表',
      });
      process.exit(1);
    }

    // ---- 2. 监听端口 ----
    server = app.listen(config.port, () => {
      logger.info('服务已启动', {
        api: `http://localhost:${config.port}/api`,
        health: `http://localhost:${config.port}/health`,
        uploads: `http://localhost:${config.port}/uploads`,
        cors: config.corsOrigins,
      });
    });

    // 端口被占用时给出明确提示，而不是抛一堆堆栈
    server.on('error', (error) => {
      if (error.code === 'EADDRINUSE') {
        logger.error(`端口 ${config.port} 已被占用，请修改 .env 中的 PORT 或关闭占用进程`);
        process.exit(1);
      }
      logger.error('HTTP 服务异常', { message: error.message });
      process.exit(1);
    });
  } catch (error) {
    logger.error('启动流程异常', { message: error.message, stack: error.stack });
    process.exit(1);
  }
}

/**
 * 优雅停机：
 *   停止接收新连接 → 等待进行中的请求结束 → 关闭数据库连接池 → 退出
 * 直接 process.exit() 可能让正在写库的请求写一半，造成脏数据。
 */
async function shutdown(signal) {
  logger.info(`收到 ${signal} 信号，开始优雅停机`);
  if (!server) {
    process.exit(0);
    return;
  }

  server.close(async () => {
    try {
      await db.closePool();
    } catch (error) {
      logger.error('关闭连接池失败', { message: error.message });
    }
    logger.info('服务已安全退出');
    process.exit(0);
  });

  // 兜底：10 秒内没关完就强制退出，避免 pm2 一直等待
  setTimeout(() => {
    logger.warn('优雅停机超时，强制退出');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// 兜底捕获，避免未处理的异常让进程静默退出且没有日志
process.on('unhandledRejection', (reason) => {
  logger.error('未处理的 Promise 拒绝', { reason: String(reason) });
});
process.on('uncaughtException', (error) => {
  logger.error('未捕获异常', { message: error.message, stack: error.stack });
  // 出现未捕获异常说明进程状态不可信，交给 pm2 重启
  process.exit(1);
});

bootstrap();
