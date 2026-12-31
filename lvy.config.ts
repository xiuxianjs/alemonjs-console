import { fileURLToPath } from 'node:url';
import { defineConfig } from 'lvyjs';

export default defineConfig({
  alias: {
    entries: [{ find: '@src', replacement: fileURLToPath(new URL('./src', import.meta.url)) }]
  },
  build: { dts: true }
});
