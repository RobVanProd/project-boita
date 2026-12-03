import path from 'node:path';
import {defineConfig, loadConfigFromFile, mergeConfig} from 'vite';
import {stationGeometryPlugin} from './station-geometry-pilot.mjs';

// Invoke with the intended clean runtime checkout as the working directory.
export default defineConfig(async env => {
  const base = await loadConfigFromFile(env, path.resolve('vite.config.ts'));
  if (!base) throw Error('Missing BIOTA production configuration');
  return mergeConfig(base.config, {
    plugins: [stationGeometryPlugin()],
    build: {outDir: 'bench/results/station-geometry-pilot/site'},
  });
});
