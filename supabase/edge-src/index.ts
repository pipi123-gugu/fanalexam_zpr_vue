/**
 * Supabase Edge Function：api
 * ------------------------------------------------------------
 * 作用：把现有的 Express 后端（backend/src）整体挂到一个 Supabase Edge Function 上，
 *       前端请求 https://<项目ref>.supabase.co/functions/v1/api/... 即可访问全部接口。
 *
 * 关键点：
 *   1) Supabase Secrets 存在 Deno.env，这里先同步到 process.env，
 *      再动态加载后端（config/index.js 在加载时就会校验 DATABASE_URL、JWT_SECRET）。
 *   2) Edge Runtime 下函数看到的路径可能是 /functions/v1/api/xxx、/api/xxx 或 /xxx，
 *      统一归一化成 Express 路由要求的 /api/xxx。
 *   3) 用 node:http 起服务（与官方文档里 Express 的 app.listen 等价，Edge Runtime 会接管端口）。
 *
 * 注意：本文件是「源码」，不是直接部署的文件。
 * 部署前用 esbuild 把整个 backend/src 打包成单文件输出到 supabase/functions/api/index.ts：
 *   npm run build:edge && npm run deploy:edge
 *   4) 需要以 verify_jwt = false 部署（网关不校验令牌，登录态由后端自己的 JWT 中间件负责）。
 */

import process from "node:process";
import http from "node:http";

// ---- 1. 环境变量同步 ----
// Supabase 在运行时把 Secrets 放在 Deno.env，这里逐个搬到 process.env，
// 让后续按 Node 习惯写的后端代码（process.env.XXX）直接可用。
try {
  const denoEnv: any = (globalThis as any).Deno?.env;
  if (denoEnv) {
    // a) 优先整表复制（部分运行环境不允许 toObject 时走 b）
    try {
      const all = denoEnv.toObject?.() ?? {};
      for (const key of Object.keys(all)) {
        if (process.env[key] === undefined) process.env[key] = all[key];
      }
    } catch (_e) {
      // ignore
    }
    // b) 逐项兜底读取（项目用到的变量名）
    const KNOWN_KEYS = [
      "DATABASE_URL",
      "DB_CONNECTION_LIMIT",
      "NODE_ENV",
      "JWT_SECRET",
      "JWT_EXPIRES_IN",
      "CORS_ORIGIN",
      "AI_API_KEY",
      "AI_BASE_URL",
      "AI_MODEL",
      "AI_TIMEOUT_MS",
      "STORAGE_BUCKET",
      "STORAGE_SUPABASE_URL",
      "STORAGE_SERVICE_KEY",
      "SUPABASE_URL",
      "SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY",
      "SUPABASE_SECRET_KEYS",
    ];
    for (const key of KNOWN_KEYS) {
      if (process.env[key] === undefined) {
        try {
          const value = denoEnv.get?.(key);
          if (value !== undefined) process.env[key] = value;
        } catch (_e) {
          // ignore
        }
      }
    }
  }
} catch (_error) {
  // 没有 Deno.env 时忽略（比如本地其它运行时）
}

// ---- 2. 加载 Express 应用 ----
// 用动态 import 保证上面的环境变量同步先执行完；
// 捕获加载异常并保留，便于把真实错误信息返回给调用方排查（生产也可做健康诊断）
let bootError: any = null;
let app: any = null;
try {
  const appModule: any = await import("../../src/app.js");
  app = appModule.default ?? appModule;
} catch (error) {
  bootError = error;
}

function errorPayload(error: any): string {
  if (!error) return "unknown error";
  const stack = error.stack || String(error);
  return JSON.stringify({ bootError: String(error.message || error), stack: stack.slice(0, 1800) });
}

// ---- 3. 路径归一化 ----
const FUNCTION_PREFIX = "/functions/v1/api";

function normalizeUrl(req: any): void {
  const raw: string = req.url || "/";
  const queryIndex = raw.indexOf("?");
  let pathname = queryIndex === -1 ? raw : raw.slice(0, queryIndex);
  const search = queryIndex === -1 ? "" : raw.slice(queryIndex);

  // a) 去掉网关前缀 /functions/v1/api
  if (pathname === FUNCTION_PREFIX) {
    pathname = "/";
  } else if (pathname.startsWith(`${FUNCTION_PREFIX}/`)) {
    pathname = pathname.slice(FUNCTION_PREFIX.length);
  }

  // b) 函数名可能被拼在路径前：/api/xxx 或 /api/api/xxx
  if (pathname === "/api" || pathname.startsWith("/api/")) {
    if (pathname.startsWith("/api/api")) {
      pathname = pathname.slice(4);
    }
  } else {
    pathname = `/api${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
  }

  req.url = `${pathname}${search}`;
}

// ---- 4. 启动 HTTP 服务 ----
const server = http.createServer((req: any, res: any) => {
  if (bootError) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(errorPayload(bootError));
    return;
  }
  try {
    normalizeUrl(req);
    app(req, res);
  } catch (error) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(errorPayload(error));
  }
});

// Edge Runtime 会接管监听端口（与官方 Express 路由示例一致使用 3000）
const port = Number(process.env.PORT) || 3000;
server.listen(port, () => {
  console.log(`[edge] prompt-workshop api listening on ${port}`);
});
