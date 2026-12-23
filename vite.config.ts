import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        id: '/',
        name: '派對遊戲',
        short_name: '派對遊戲',
        description: '手機上玩的派對遊戲合集，可離線使用',
        lang: 'zh-TW',
        start_url: '/',
        scope: '/',
        display: 'fullscreen',
        theme_color: '#f3ead8',
        background_color: '#f3ead8',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
    mode === 'https' && basicSsl(),
  ],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  // Spike only: the dev client reloads the page when its WebSocket drops, which a phone does on every lock.
  // Without the WebSocket the T0 page sees what the phone really does after unlocking.
  server: { ws: mode === 'https' ? false : undefined },
}))
