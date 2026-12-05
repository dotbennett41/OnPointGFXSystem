import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

// The built site: a landing page, the control page and the output page, with relative paths so it
// works at the root of the bridge and under a Pages sub-path alike. Run through scripts/build-site.ts,
// which also adds the themes, config, data and the service worker.
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: here('./apps'),
  base: './',
  publicDir: false,
  // Preact, not React, for JSX.
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: {
    outDir: here('./dist/site'),
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: {
        index: here('./apps/index.html'),
        control: here('./apps/control/index.html'),
        output: here('./apps/output/index.html'),
      },
    },
  },
  server: { host: '127.0.0.1', fs: { strict: false } },
  logLevel: 'warn',
});
