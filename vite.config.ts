import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

const rootDir = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

function rewriteAppCleanUrl(url: string | undefined): string | undefined {
  if (!url) return url;
  const qIndex = url.indexOf('?');
  const pathname = qIndex === -1 ? url : url.slice(0, qIndex);
  if (pathname === '/app' || pathname === '/app/') {
    const query = qIndex === -1 ? '' : url.slice(qIndex);
    return `/app.html${query}`;
  }
  return url;
}

function appCleanUrlPlugin(): Plugin {
  const attachMiddleware = (middlewares: { use: (fn: (req: { url?: string }, _res: unknown, next: () => void) => void) => void }) => {
    middlewares.use((req, _res, next) => {
      req.url = rewriteAppCleanUrl(req.url);
      next();
    });
  };
  return {
    name: 'rackmark-app-clean-url',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    appCleanUrlPlugin(),
    ...(process.env.VITEST
      ? []
      : [
          VitePWA({
            registerType: 'prompt',
            manifest: {
              name: 'RackMark', short_name: 'RackMark', lang: 'es',
              description: 'Entrenamientos de fuerza, rutinas y progreso físico',
              theme_color: '#0A0D0E', background_color: '#0A0D0E', display: 'standalone',
              start_url: '/app', scope: '/',
              icons: [
                { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
                { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
              ]
            },
            workbox: {
              globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
              globIgnores: ['screenshots/**'],
              navigateFallback: '/app.html',
              navigateFallbackDenylist: [/^\/(?:\?.*)?$/, /^\/index\.html(?:\?.*)?$/, /^\/__\//, /^\/privacidad/, /^\/robots\.txt$/, /^\/llms\.txt$/, /^\/\.well-known\//]
            }
          }),
        ]),
  ],
  build: {
    rolldownOptions: {
      input: {
        main: resolve(rootDir, 'index.html'),
        app: resolve(rootDir, 'app.html'),
      },
      output: {
        codeSplitting: {
          groups: [
            { name: 'firebase-core', test: /node_modules[\\/]@firebase[\\/](app|util|component|logger)/, priority: 40 },
            { name: 'firebase-firestore', test: /node_modules[\\/]@?firebase[\\/]firestore/, priority: 30 },
            { name: 'firebase-auth', test: /node_modules[\\/]@?firebase[\\/](auth|app-check|app)/, priority: 20 },
            { name: 'charts', test: /node_modules[\\/](chart\.js|@kurkle)/, priority: 20 },
          ],
        },
      },
    },
  },
  test: { include: ['tests/**/*.test.{ts,tsx}'], exclude: ['tests/rules/**'] }
});
