import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.5.0'),
    __BUILD__: JSON.stringify(process.env.GITHUB_RUN_NUMBER ?? 'local'),
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 4000 },
  plugins: [VitePWA({
    registerType: 'autoUpdate',
    injectRegister: 'auto',
    includeAssets: ['icon-180.png'],
    workbox: {
      globPatterns: ['**/*.{js,css,html,png,svg,wasm}'],
      maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
      navigateFallback: 'index.html',
    },
    manifest: {
      name: 'Offline Tube',
      short_name: 'OfflineTube',
      description: 'Bibliotecă personală audio/video offline',
      start_url: './',
      scope: './',
      display: 'standalone',
      background_color: '#121216',
      theme_color: '#121216',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
      ],
    },
  }), cloudflare()],
});
