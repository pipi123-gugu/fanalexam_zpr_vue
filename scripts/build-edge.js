/**
 * 打包 Supabase Edge Function（scripts/build-edge.js）
 * ------------------------------------------------------------
 * Supabase CLI 只会上传 Edge Function 静态 import 引用的文件，而本项目的后端是
 * CommonJS（require）结构，直接部署会漏掉 src/routes 等模块 → 运行时崩溃。
 *
 * 所以这里用 esbuild 把「入口 supabase/edge-src/index.ts + 整个 backend/src + 依赖包」
 * 预先打包成一个自包含的单文件，输出到 supabase/functions/api/index.ts，
 * 再执行 `supabase functions deploy api` 上传这一个文件即可。
 *
 * 用法：npm run build:edge && npm run deploy:edge
 */

const path = require('path');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');

// 为什么需要这段 banner：
// 1) backend/src 的代码用 __dirname 拼路径（如 dotenv 读 .env、上传目录），ESM 里没有 __dirname
// 2) 打包后的部分代码仍会动态调用 require('fs') 之类的 Node 内置模块
// 用 createRequire 造出 require 和 __dirname，让原来的 CommonJS 代码原样可跑
const banner = [
  'import { createRequire as __pwCreateRequire } from "node:module";',
  'import { fileURLToPath as __pwFileURLToPath } from "node:url";',
  'import __pwPath from "node:path";',
  'import __pwProcess from "node:process";',
  'import { Buffer as __pwBuffer } from "node:buffer";',
  'const require = __pwCreateRequire(import.meta.url);',
  'const __filename = __pwFileURLToPath(import.meta.url);',
  'const __dirname = __pwPath.dirname(__filename);',
  // Edge Runtime 没有挂全局 Buffer / process / global，而 pg 驱动与后端代码直接使用了它们
  'if (typeof globalThis.Buffer === "undefined") globalThis.Buffer = __pwBuffer;',
  'if (typeof globalThis.process === "undefined") globalThis.process = __pwProcess;',
  'if (typeof globalThis.global === "undefined") globalThis.global = globalThis;',
].join('\n');

esbuild
  .build({
    entryPoints: [path.join(root, 'supabase/edge-src/index.ts')],
    outfile: path.join(root, 'supabase/functions/api/index.ts'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    // 可选原生扩展：不存在也不影响纯 JS 回退实现
    external: ['pg-native', 'pg-cloudflare'],
    banner: { js: banner },
    logLevel: 'info',
  })
  .then(() => {
    console.log('[build:edge] 打包完成 → supabase/functions/api/index.ts');
  })
  .catch((error) => {
    console.error('[build:edge] 打包失败', error);
    process.exit(1);
  });
