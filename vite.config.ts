import { defineConfig } from 'vite';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
let revision = 'uncommitted';
let sourceDirty:boolean|null = null;
try {
  revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  sourceDirty = Boolean(execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim());
} catch { /* Preserve unknown provenance when Git information is unavailable. */ }
export default defineConfig(({ command }) => ({
  // HMR can change modules after config evaluation; it is not an immutable build.
  define: { __BIOTA_CITY_CLOSE__: existsSync(new URL('./public/assets/vehicles/city-sample/city-04-close.glb',import.meta.url)), __BIOTA_CITY_FLEET__: existsSync(new URL('./public/assets/vehicles/city-sample/manifest.json',import.meta.url)), __BIOTA_COMMIT__: JSON.stringify(revision), __BIOTA_SOURCE_DIRTY__: JSON.stringify(command === 'build' ? sourceDirty : null) },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
}));
