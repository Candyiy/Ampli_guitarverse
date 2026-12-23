import node from '@astrojs/node';
// @ts-check
import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  adapter: node({ mode: 'standalone' }),
  integrations: [react()],
  vite: {
    plugins: [tailwindcss()],
  },
  site: 'https://github.com/Candyiy/Ampli_guitarverse/',
  base: '/Ampli_guitarverse/',
});
