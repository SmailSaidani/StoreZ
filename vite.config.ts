import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  return {
    base: './',
    define: demo ? { 'import.meta.env.VITE_DEMO': '"1"' } : {},
    build: { outDir: demo ? 'dist-demo' : 'dist', chunkSizeWarningLimit: 1200 },
    plugins: [react(),
      { name: 'demo-db', transformIndexHtml: { order: 'pre', handler: (h: string) => (demo ? h.replace(/<link[^>]+>\n/g, '').replace('<script type="module" src="/src/main.tsx">', '<script type="module" src="/src/demo-main.ts">') : h) } },
      VitePWA({ disable: demo, registerType: 'autoUpdate', includeAssets: ['icon.svg', 'icon-192.png'], workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
        manifest: { name: 'Phone shop manager', short_name: 'Phone shop', description: 'Stock, ventes et réparations, même hors ligne', theme_color: '#00463c', background_color: '#ffffff', display: 'standalone', start_url: './', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] } }),
      ...(demo ? [viteSingleFile()] : [])],
  };
});
