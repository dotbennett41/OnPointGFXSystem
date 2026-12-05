import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Serves the repository root, so the preview page can reach themes/ and fixtures/.
export default defineConfig({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  server: { host: '127.0.0.1', fs: { strict: false } },
  logLevel: 'warn',
});
