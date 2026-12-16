/**
 * pm2 进程配置（backend/ecosystem.config.js）
 * ------------------------------------------------------------
 * 用法（在 backend 目录下）：
 *   pm2 start ecosystem.config.js      启动
 *   pm2 reload prompt-workshop-api     平滑重载（改完代码后用）
 *   pm2 logs prompt-workshop-api       查看日志
 *   pm2 save && pm2 startup            设置开机自启
 *
 * 说明：
 *   - exec_mode 用 fork 单实例，课程作业量级足够；
 *     若要多实例，文件上传需要挂共享存储，本项目不涉及。
 *   - 环境变量统一写在 .env 里，这里只声明 NODE_ENV；
 *     .env 的 JWT_SECRET 与 DB_PASSWORD 不要写进本文件。
 */

module.exports = {
  apps: [
    {
      name: 'prompt-workshop-api',
      script: 'src/server.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '300M',
      env: {
        NODE_ENV: 'production',
      },
      // 进程异常退出时，pm2 会自动重启；这里限制重启频率，避免死循环刷日志
      min_uptime: '10s',
      max_restarts: 10,
      time: true,
    },
  ],
};
