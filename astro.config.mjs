import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://jlb-robotics.me',
  // "file" writes videos.html instead of videos/index.html, so /videos and /extra keep working as before
  build: { format: 'file' },
});
