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

import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [vue()],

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
