import { build } from 'vite';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {treeCellWidth} from './tree-partition.mjs';

const width = Number(process.argv[2]);
const outDir = process.argv[3];
if (![128, 256].includes(width) || !outDir) throw Error('Usage: node bench/transport/build-reflection-cells.mjs 128|256 OUTPUT');
const changeCells = {
  name: 'station-tree-cell-width',
  enforce: 'pre',
  async load(id) {
    if (!id.endsWith('/vegetation/index.ts')) return;
    const source = await readFile(id, 'utf8');
    return treeCellWidth(source,width);
  },
};
await build({ plugins: [changeCells], build: { outDir: path.resolve(outDir) } });
