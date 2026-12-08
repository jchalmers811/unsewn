// @ts-check
import { defineConfig } from 'astro/config';

// Static site. BASE_PATH is set by the GitHub Pages workflow (the preview lives at /<repo>/).
export default defineConfig({
  site: process.env.SITE_URL ?? 'https://example.com',
  base: process.env.BASE_PATH ?? '/',
  output: 'static',
  devToolbar: { enabled: false },
});
