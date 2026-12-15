/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'theme-init.js'],
      manifest: {
        name: 'Walletwise',
        short_name: 'Walletwise',
        description: 'Your salary deserves a strategy.',
        theme_color: '#5e1f50',
        background_color: '#faf3ef',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Financial data is never cached by the service worker: API calls always go to the network.
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        // Long-lived vendor chunks cache well across releases.
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          // Recharts and the state libraries it brings along load only with the first chart.
          if (/recharts|d3-|victory-vendor|redux|reselect|immer|es-toolkit|decimal\.js-light|eventemitter3/.test(id)) return 'vendor-charts';
          // Phone-number rules are only needed on the profile forms.
          if (/libphonenumber-js/.test(id)) return 'vendor-phone';
          if (/radix-ui|@radix-ui|@floating-ui/.test(id)) return 'vendor-ui';
          if (/react-hook-form|@hookform|zod/.test(id)) return 'vendor-forms';
          if (/@tanstack|react-router|react-dom|scheduler|\/react\//.test(id)) return 'vendor-react';
          return 'vendor';
        },
      },
    },
  },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: process.env.VITE_API_PROXY ?? 'http://localhost:4000', changeOrigin: false, rewrite: (p) => p.replace(/^\/api/, '') },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
