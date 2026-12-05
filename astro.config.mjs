import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';

export default defineConfig({
  site: 'https://shubhamtatvamasi.com',
  base: '/hushbound',
  output: 'static',
  trailingSlash: 'always',
  integrations: [svelte()],
  vite: {
    build: {
      target: 'es2022',
    },
  },
});
