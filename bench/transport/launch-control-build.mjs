/** Build the matching control for the production launch readiness study. */
import { build } from 'vite';
import { readFile } from 'node:fs/promises';

await build({
  build: { outDir: 'bench/results/launch-readiness/build-control' },
  plugins: [{
    name: 'station-first-draw-control',
    enforce: 'pre',
    async load(id) {
      if (!id.endsWith('/renderer/launch-readiness.ts')) return;
      const source = await readFile(id, 'utf8');
      const change = 'if (part instanceof Mesh && part.frustumCulled) changed.push(part);';
      if (source.split(change).length !== 2) throw Error('Review the launch readiness control against the current source.');
      return source.replace(change, 'void part;');
    },
  }],
});
