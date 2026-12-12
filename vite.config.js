import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['garden-icon.svg'],
      manifest: {
        name: 'Stillspace Zen Garden',
        short_name: 'Stillspace',
        description: 'A quiet, interactive 3D Zen garden.',
        start_url: '/',
        display: 'standalone',
        background_color: '#f5f2e9',
        theme_color: '#f5f2e9',
        icons: [
          {
            src: '/garden-icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,webmanifest}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/@react-three/rapier/') || id.includes('/node_modules/@dimforge/rapier3d-compat/')) return 'physics';
          if (id.includes('/node_modules/three/')) return 'three';
          if (id.includes('/node_modules/react')) return 'react';
        },
      },
    },
  },
});
