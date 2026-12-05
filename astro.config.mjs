import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = '/hushbound';

async function filesIn(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(entries.map(async (entry) => {
    const location = path.join(directory, entry.name);
    return entry.isDirectory() ? filesIn(location) : [location];
  }));
  return files.flat();
}

/** Emits a self-contained, versioned offline bundle after every production build. */
function offlinePack() {
  return {
    name: 'hushbound-offline-pack',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const outputDirectory = fileURLToPath(dir);
        const files = (await filesIn(outputDirectory)).filter((file) => path.basename(file) !== 'sw.js');
        const hash = createHash('sha256');
        const assets = [];

        for (const file of files.sort()) {
          const relative = path.relative(outputDirectory, file).split(path.sep).join('/');
          const contents = await readFile(file);
          hash.update(relative).update(contents);
          assets.push(`${BASE}/${relative}`);
        }

        const root = `${BASE}/`;
        const index = `${BASE}/index.html`;
        const cacheName = `hushbound-${hash.digest('hex').slice(0, 16)}`;
        const worker = `
const CACHE_NAME = ${JSON.stringify(cacheName)};
const CACHE_PREFIX = 'hushbound-';
const ROOT = ${JSON.stringify(root)};
const INDEX = ${JSON.stringify(index)};
const ASSETS = ${JSON.stringify([root, ...assets])};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(ROOT)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(INDEX, copy)));
          }
          return response;
        })
        .catch(async () => (await caches.match(INDEX)) || (await caches.match(ROOT)) || Response.error())
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)));
      }
      return response;
    }))
  );
});
`;
        await writeFile(path.join(outputDirectory, 'sw.js'), worker.trim());
      },
    },
  };
}

export default defineConfig({
  site: 'https://shubhamtatvamasi.com',
  base: BASE,
  output: 'static',
  trailingSlash: 'always',
  integrations: [svelte(), offlinePack()],
  vite: {
    build: {
      target: 'es2022',
    },
  },
});
