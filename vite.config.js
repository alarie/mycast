import { execSync } from 'node:child_process';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages serves a project at https://<user>.github.io/<repo>/, so every
// asset URL needs the repo name in front. In Actions the name is taken from the
// repository itself, which means renaming the repo needs no change here.
const repo = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'mycast';
const base = `/${repo}/`;

// The commit, never a timestamp: the site is rebuilt on a schedule for fresh
// articles, and a build that differs each time would trigger an app update.
function version() {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'dev';
  }
}

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(version()) },
  plugins: [
    svelte(),
    VitePWA({
      // 'prompt' lets src/lib/updates.js decide when to reload, so an update
      // never interrupts playback. No prompt is actually shown.
      registerType: 'prompt',
      includeAssets: ['apple-touch-icon.png', 'favicon.svg'],
      manifest: {
        name: 'mycast',
        short_name: 'mycast',
        description: 'Pick news articles and listen to them one after the other.',
        lang: 'en',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f3f5f1',
        theme_color: '#f3f5f1',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // articles.json is deliberately not precached: see runtimeCaching.
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.endsWith('/articles.json'),
            handler: 'NetworkFirst',
            options: { cacheName: 'articles', networkTimeoutSeconds: 5 },
          },
        ],
      },
    }),
  ],
});
