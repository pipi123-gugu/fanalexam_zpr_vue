/**
 * Vite 配置
 * ------------------------------------------------------------
 * 关键点：开发环境用代理解决跨域。
 *   前端跑在 1967，后端跑在 1968，浏览器直接请求 1968 属于跨域。
 *   这里把 /api 和 /uploads 代理到后端，前端代码里统一写相对路径即可：
 *     axios baseURL = '/api'        → 实际请求 http://localhost:1968/api/...
 *     <img src="/uploads/x.png">    → 实际请求 http://localhost:1968/uploads/x.png
 *   这样开发和生产（Nginx 反代）用的是同一套相对路径，部署时前端代码不用改。
 */

import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';

/**
 * GitHub Pages SPA 回退插件（仅线上子路径构建时生效）
 * ------------------------------------------------------------
 * GitHub Pages 是纯静态托管，刷新或直接打开深链接（如 /fanalexam_zpr_vue/prompts/12）
 * 服务器找不到对应文件，会返回 404.html。这里在构建时：
 *   1. 在 index.html 头部注入「恢复路径」脚本：从 sessionStorage 取回深链接路径，
 *      用 history.replaceState 还原，Vue Router 初始化时就能匹配到正确页面；
 *   2. 复制一份 index.html 作为 404.html，并注入「转存路径 + 跳回首页」脚本，
 *      由 404.html 把原始路径记进 sessionStorage 后重定向回 base。
 * 本地开发（base 为 '/'）不启用，不影响 vite dev。
 */
function githubPagesSpaFallback() {
  let base = '/';
  let outDir = 'dist';
  let restoreScript = '';
  const keyOf = (b) => `__pw_spa_redirect__:${b}`;

  return {
    name: 'pw-github-pages-spa-fallback',
    apply: 'build',
    configResolved(config) {
      const b = config.base || '/';
      base = b.endsWith('/') ? b : `${b}/`;
      outDir = config.build.outDir;
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        if (base === '/') return html;
        const key = JSON.stringify(keyOf(base));
        const baseStr = JSON.stringify(base);
        const script = `<script id="pw-spa-restore">(function(){try{var k=${key};var p=sessionStorage.getItem(k);if(!p)return;sessionStorage.removeItem(k);if(p.indexOf(${baseStr})===0){p=p.slice(${baseStr}.length);}while(p.charAt(0)==='/'){p=p.slice(1);}history.replaceState(null,'',${baseStr}+p);}catch(e){}})();</script>`;
        restoreScript = script;
        return html.replace('<head>', `<head>\n    ${script}`);
      },
    },
    closeBundle() {
      if (base === '/') return;
      const indexPath = path.resolve(outDir, 'index.html');
      if (!fs.existsSync(indexPath)) return;
      const html = fs.readFileSync(indexPath, 'utf8');
      // 404.html 只保留「存路径 + 跳回 base」脚本，去掉恢复脚本，
      // 避免恢复脚本在同一次加载里把地址又改掉、与重定向抢跑
      const cleanHtml = restoreScript ? html.replace(restoreScript, '') : html;
      const key = JSON.stringify(keyOf(base));
      const baseStr = JSON.stringify(base);
      const redirectScript = `<script>(function(){try{sessionStorage.setItem(${key},location.pathname+location.search+location.hash);}catch(e){}location.replace(${baseStr});})();</script>`;
      const notFound = cleanHtml.replace('<head>', `<head>\n    ${redirectScript}`);
      fs.writeFileSync(path.resolve(outDir, '404.html'), notFound);
    },
  };
}

export default defineConfig({
  plugins: [vue(), githubPagesSpaFallback()],

  // 资源基路径：
  //   本地开发 / Nginx 整机部署 → '/'（默认）
  //   GitHub Pages（https://<账号>.github.io/<仓库名>/）→ 必须带仓库子路径，
  //   否则页面能打开但 JS/CSS 全 404。构建 Pages 版本时用环境变量指定：
  //     PAGES_BASE=/fanalexam_zpr_vue/ npm run build
  base: process.env.PAGES_BASE || '/',

  resolve: {
    alias: {
      // 用 @ 指向 src，避免出现 ../../../ 这种深层相对路径
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  server: {
    port: 1967,
    // 端口被占用时直接报错，而不是悄悄换到下一个端口
    strictPort: true,
    open: false,
    proxy: {
      // 后端接口
      '/api': {
        target: 'http://127.0.0.1:1968',
        changeOrigin: true,
      },
      // 用户上传的截图
      '/uploads': {
        target: 'http://127.0.0.1:1968',
        changeOrigin: true,
      },
    },
  },

  build: {
    outDir: 'dist',
    // 生产构建不生成 sourcemap，减小体积、避免源码泄露
    sourcemap: false,
  },
});
