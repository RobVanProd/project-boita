import { defineConfig } from 'vite';
import { execSync } from 'node:child_process';
let revision = 'uncommitted';
try { revision = execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim(); } catch { /* first checkout */ }
export default defineConfig({
  define: { __BIOTA_COMMIT__: JSON.stringify(revision) },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
