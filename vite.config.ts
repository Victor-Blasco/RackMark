import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    VitePWA({
      registerType: 'prompt',
      manifest: {
        name: 'RackMark', short_name: 'RackMark', lang: 'es',
        description: 'Entrenamientos de fuerza, rutinas y progreso físico',
        theme_color: '#0A0D0E', background_color: '#0A0D0E', display: 'standalone', start_url: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,svg,woff2}'], navigateFallbackDenylist: [/^\/__\//, /^\/privacidad/, /^\/robots\.txt$/, /^\/llms\.txt$/, /^\/\.well-known\//] }
    })
  ],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'firebase-firestore', test: /node_modules[\\/]@?firebase[\\/]firestore/, priority: 30 },
            { name: 'firebase-auth', test: /node_modules[\\/]@?firebase[\\/](auth|app-check|app)/, priority: 20 },
            { name: 'charts', test: /node_modules[\\/](chart\.js|@kurkle)/, priority: 20 },
          ],
        },
      },
    },
  },
  test: { include: ['tests/**/*.test.{ts,tsx}'] }
});
