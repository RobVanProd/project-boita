import { build, preview } from 'vite';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

const variant = process.argv[2];
if (!['baseline', 'batched'].includes(variant)) throw Error('Choose baseline or batched.');
if (!existsSync('public/assets/vehicles/city-sample/manifest.json')) {
  throw Error('This trial measures the separately installed City Sample fleet.');
}

const outDir = path.resolve('bench/results/parked-wheels', variant);
const parked = 'const parked=fleet?car.group:batchStatic(car.group);';
const plugin = {
  name: 'parked-wheel-study',
  enforce: 'pre',
  async load(id) {
    if (!id.endsWith('/world/vehicles.ts')) return;
    const source = await readFile(id, 'utf8');
    if (!source.includes(parked)) throw Error('Parked vehicle construction has changed.');
    return "import { batchParkedWheels } from '/bench/transport/parked-wheel-study';\n"
      + source.replace(parked, 'if (fleet) batchParkedWheels(car.group);\n    ' + parked);
  },
};

await build({plugins: variant === 'batched' ? [plugin] : [], build: {outDir, sourcemap: 'hidden'}});
const port = variant === 'batched' ? 5388 : 5387;
const server = await preview({build: {outDir}, preview: {host:'127.0.0.1', port, strictPort:true}});
server.printUrls();
