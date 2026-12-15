import { defineConfig } from 'astro/config';

// LAB_BASE is set by scripts/verify.mjs. Two scenarios:
//   '/'     -> baseline
//   '/blog/' -> subpath deploy, which exposes the public-asset path trap
export default defineConfig({
  site: 'https://example.com',
  base: process.env.LAB_BASE || '/',
});
