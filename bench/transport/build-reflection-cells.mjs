import { build } from 'vite';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const width = Number(process.argv[2]);
const outDir = process.argv[3];
if (![128, 256].includes(width) || !outDir) throw Error('Usage: node bench/transport/build-reflection-cells.mjs 128|256 OUTPUT');
const changeCells = {
  name: 'station-tree-cell-width',
  enforce: 'pre',
  async load(id) {
    if (!id.endsWith('/vegetation/index.ts')) return;
    const source = await readFile(id, 'utf8');
    const anchor = 'const key = Math.floor((p.z + 64) / 128);';
    if (!source.includes(anchor)) throw Error('Tree partition control has changed');
    return source.replace(anchor, 'const key = Math.floor((p.z + ' + width / 2 + ') / ' + width + ');');
  },
};
await build({ plugins: [changeCells], build: { outDir: path.resolve(outDir) } });
