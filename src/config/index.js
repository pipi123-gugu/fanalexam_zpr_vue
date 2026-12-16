/**
 * ============================================================
 *  全局配置中心（src/config/index.js）
 * ------------------------------------------------------------
 *  设计要点：
 *  1. 所有可变配置只从环境变量读取，代码里不出现任何密钥硬编码；
 *  2. 读取时集中做类型转换与合法性校验，配置错了在【启动阶段】就直接报错，
 *     而不是等到用户请求进来才崩（快速失败原则，方便排错）；
 *  3. 其它模块统一 require('./config') 使用，避免到处散落 process.env。
 * ============================================================
 */

const path = require('path');
const dotenv = require('dotenv');

// 显式指定 .env 路径（backend/.env），这样无论用 pm2 从哪个目录启动都能读到
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/**
 * 读取必填环境变量，缺失时抛出清晰的中文错误
 * @param {string} name 变量名
 * @param {string} [hint] 补充提示
 */
function required(name, hint = '') {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`缺少必需的环境变量 ${name}。${hint}`);
  }
  return value;
}

/**
 * 读取带默认值的环境变量
 */
function optional(name, fallback) {
  const value = process.env[name];
  return value === undefined || value === '' ? fallback : value;
}

/**
 * 读取整数型环境变量，非法值直接报错，避免 NaN 传到数据库配置里
 */
function optionalInt(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) {
    throw new Error(`环境变量 ${name} 必须是整数，当前值：${raw}`);
  }
  return parsed;
}

// ---------------- 运行环境 ----------------
const NODE_ENV = optional('NODE_ENV', 'development');
const isProduction = NODE_ENV === 'production';

// ---------------- 数据库配置（Supabase Postgres） ----------------
// 数据库已从本机 MySQL 迁移到 Supabase 托管的 PostgreSQL：
//   连接串直接放环境变量 DATABASE_URL（形如 postgresql://postgres.xxx:密码@xxx.pooler.supabase.com:5432/postgres）
// 真正的连接池在 ./db.js 里创建；配置错 → 看这个文件，连不上 → 看 db.js 的连接日志。
const db = {
  url: optional('DATABASE_URL', ''),
  connectionLimit: optionalInt('DB_CONNECTION_LIMIT', 10),
};

// 连接串不允许为空，否则启动时直接明确报错，避免跑到第一个请求才 500
if (!db.url) {
  throw new Error(
    '缺少必需的环境变量 DATABASE_URL：Supabase → Connect → Connection string（URI）复制到 backend/.env'
  );
}

// ---------------- JWT 配置 ----------------
const jwtSecret = optional('JWT_SECRET', 'please-change-this-secret-in-production');

// 生产环境禁止使用示例密钥，避免上线后被伪造 token
if (isProduction && jwtSecret === 'please-change-this-secret-in-production') {
  throw new Error(
    '生产环境必须设置独立的 JWT_SECRET（建议 openssl rand -hex 32 生成），不能沿用示例值'
  );
}

const jwt = {
  secret: jwtSecret,
  expiresIn: optional('JWT_EXPIRES_IN', '2h'),
};

// ---------------- 跨域来源 ----------------
// 显式白名单，绝不使用 *；支持逗号分隔多个来源
const corsOrigins = optional('CORS_ORIGIN', 'http://localhost:1967')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);

// ---------------- 文件上传 ----------------
const upload = {
  // 上传目录：默认 backend/uploads，自动转成绝对路径
  dir: path.resolve(__dirname, '../../', optional('UPLOAD_DIR', 'uploads')),
  // 单张图片大小上限（字节）
  maxSizeBytes: optionalInt('MAX_UPLOAD_SIZE_MB', 5) * 1024 * 1024,
  // 图片 URL 前缀：联调时留空，前端通过 Vite 代理 /uploads 访问
  publicBaseUrl: optional('PUBLIC_BASE_URL', '').replace(/\/$/, ''),
};

// ---------------- 对象存储（Supabase Storage） ----------------
// 本地开发走磁盘（backend/uploads）；部署到 Supabase Edge Functions 时，
// 运行时没有可写磁盘，上传图片改存 Supabase Storage 公共桶，数据库里存公网 https 地址。
// 三个条件都具备才启用对象存储：桶名 + Supabase URL + service role key
const storage = (() => {
  const bucket = optional('STORAGE_BUCKET', '');
  // Supabase CLI 不允许在 Secrets 里设置 SUPABASE_ 开头的变量名（保留给平台自动注入），
  // 所以优先读自定义的 STORAGE_SUPABASE_URL / STORAGE_SERVICE_KEY，同时兼容自动注入的写法
  const supabaseUrl = optional('STORAGE_SUPABASE_URL', optional('SUPABASE_URL', '')).replace(/\/$/, '');
  let serviceKey = optional('STORAGE_SERVICE_KEY', '') || optional('SUPABASE_SERVICE_ROLE_KEY', '');
  if (!serviceKey) {
    try {
      const secretKeys = JSON.parse(optional('SUPABASE_SECRET_KEYS', '{}'));
      serviceKey = secretKeys.default || '';
    } catch (error) {
      serviceKey = '';
    }
  }
  return {
    bucket,
    supabaseUrl,
    serviceKey,
    enabled: Boolean(bucket && supabaseUrl && serviceKey),
  };
})();

// ---------------- 大模型 API（AI 优化提示词） ----------------
// 兼容 OpenAI Chat Completions 协议的服务均可（DeepSeek / 通义千问 / 智谱 / OpenAI 等）
// API_KEY 留空时服务仍可正常启动，只是 /api/ai/optimize 会返回"尚未配置"提示
const ai = {
  apiKey: optional('AI_API_KEY', ''),
  baseUrl: optional('AI_BASE_URL', 'https://api.deepseek.com/v1'),
  model: optional('AI_MODEL', 'deepseek-chat'),
  timeoutMs: optionalInt('AI_TIMEOUT_MS', 45000),
};

module.exports = {
  env: NODE_ENV,
  isProduction,
  port: optionalInt('PORT', 3000),
  db,
  jwt,
  corsOrigins,
  upload,
  storage,
  ai,
};
