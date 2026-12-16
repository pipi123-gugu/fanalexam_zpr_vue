/**
 * Express 应用装配（src/app.js）
 * ------------------------------------------------------------
 * 只负责「把中间件按正确顺序串起来」，不写任何业务逻辑。
 * 中间件顺序（很重要，答辩常问）：
 *   请求ID → 安全头 → CORS → 请求体解析 → 静态资源 → 业务路由 → 404 → 错误处理
 *
 * 为什么不在这里 listen？
 *   便于测试时直接 require(app) 用 supertest 跑接口，不用真的占端口。
 *   真正的启动逻辑放在 server.js。
 */

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');

const config = require('./config');
const logger = require('./utils/logger');
const routes = require('./routes');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');

const app = express();

// 部署在 Nginx 后面时，让 req.ip 拿到真实客户端 IP 而不是 127.0.0.1
app.set('trust proxy', 1);
// 关掉 X-Powered-By，减少暴露技术栈
app.disable('x-powered-by');

/**
 * 1) 请求 ID：每个请求生成唯一标识并回写响应头。
 *    前端报错时把这个 id 截图给后端，就能在日志里精确定位这一次请求。
 */
app.use((req, res, next) => {
  req.requestId = req.headers['x-request-id'] || crypto.randomUUID();
  res.setHeader('X-Request-Id', req.requestId);
  next();
});

/**
 * 2) 基础安全头（课程作业不引 helmet，手写几个关键项即可）
 */
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff'); // 禁止浏览器猜测 MIME
  res.setHeader('X-Frame-Options', 'SAMEORIGIN'); // 防点击劫持
  res.setHeader('Referrer-Policy', 'no-referrer'); // 不外泄来源页
  next();
});

/**
 * 3) CORS：只允许白名单来源，生产环境绝不用 *
 *    开发时前端跑在 5173，后端 3000，属于跨域，必须显式放行。
 */
app.use(
  cors({
    origin(origin, callback) {
      // 没有 origin 的情况：curl、Postman、同源请求、服务端渲染，直接放行
      if (!origin) return callback(null, true);
      if (config.corsOrigins.includes(origin)) return callback(null, true);
      // 不在白名单：不放行 CORS 头（浏览器会自动拦截），并记录日志便于排查
      // 这里不 callback(new Error()) —— 那会让每个跨域错误都变成 500，干扰排错
      logger.warn('CORS 拒绝了未授权来源', { origin });
      return callback(null, false);
    },
    credentials: false, // 用 Bearer 令牌，不依赖 Cookie，无需带凭证
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    maxAge: 86400,
  })
);

/**
 * 4) 请求体解析：限制 1MB，防止超大 JSON 打满内存
 */
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

/**
 * 5) 静态资源：把 uploads 目录映射到 /uploads
 *    例如文件 1699999999-ab12cd.png → 访问 http://localhost:3000/uploads/1699999999-ab12cd.png
 */
app.use(
  '/uploads',
  express.static(config.upload.dir, {
    maxAge: '7d', // 图片内容不变，允许浏览器缓存 7 天
    fallthrough: true,
  })
);

/**
 * 6) 健康检查：给 Nginx / pm2 / 云监控探活用
 *    /health 只证明进程活着；/ready 额外确认数据库可查（返回 503 表示还没准备好）
 */
app.get('/health', (req, res) => {
  res.json({ success: true, data: { status: 'ok', uptime: process.uptime() } });
});

app.get('/ready', async (req, res) => {
  try {
    const db = require('./config/db');
    await db.query('SELECT 1');
    res.json({ success: true, data: { status: 'ready' } });
  } catch (error) {
    res.status(503).json({ success: false, code: 50300, message: '数据库未就绪' });
  }
});

/**
 * 7) 业务路由：全部以 /api 为前缀
 */
app.use('/api', routes);

/**
 * 8) 404 兜底 + 9) 全局错误处理（必须最后注册）
 */
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
