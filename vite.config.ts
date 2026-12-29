import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';
import { copyFileSync } from 'node:fs';

// 站点挂在自定义域名根路径（public/CNAME = yfchq.leleleling.site），GitHub Pages 不支持 SPA 深链重写：
// 1) base 用绝对根路径 '/'，这样 404.html 在任意深链（如 /people/xxx、/points）下都能正确加载 /assets/*；
//    （若用相对路径 './'，深链会被当成目录，资源请求变成 /people/assets/* 而 404 白屏）
// 2) 构建后把 index.html 复制成 404.html，让未知路由也回退到 SPA，由 React Router 按原路径渲染。
const copyIndexTo404 = {
  name: 'copy-index-to-404',
  apply: 'build' as const,
  closeBundle() {
    const dir = fileURLToPath(new URL('.', import.meta.url));
    const dist = dir + 'dist/';
    try {
      copyFileSync(dist + 'index.html', dist + '404.html');
      console.log('[vite] copied index.html -> 404.html (SPA fallback for GitHub Pages)');
    } catch (e) {
      console.warn('[vite] could not copy 404.html:', e);
    }
  },
};

export default defineConfig({
  base: '/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'YFC 任务台',
        short_name: 'YFC',
        description: 'YFC 团队内部协作与任务系统',
        theme_color: '#E5484D',
        background_color: '#F9FAFB',
        display: 'standalone',
        icons: [
          {
            src: 'favicon.svg',
            sizes: '192x192 512x512',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
    }),
    copyIndexTo404,
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
});
