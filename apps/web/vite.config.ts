import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  resolve: {
    alias: {
      '@acadhub/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url))
    }
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'illustrations/*.jpg'],
      manifest: {
        name: 'acadhub: Study Platform for University Students',
        short_name: 'acadhub',
        description: 'Organised past papers, syllabus quizzes, five-person Course Pods, and Flip study timers built for university students.',
        theme_color: '#8E2D3E',
        background_color: '#FCF9EF',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,jpg,png,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//]
      }
    })
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router'],
          'data-vendor': ['@supabase/supabase-js', '@tanstack/react-query', 'dexie', 'zod'],
          'icons-vendor': ['lucide-react']
        }
      }
    }
  },
  server: {
    port: 5173
  }
});
