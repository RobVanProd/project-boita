/** Pack the station spray's fitted cutout mipmaps below level zero into one PNG. */
import { readFile, writeFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { buildLeafMipChain } from '../src/vegetation/alpha-mips';
import { LEAF_ALPHA_THRESHOLD } from '../src/vegetation/textures';

const dir = process.argv[2] ?? 'public/assets/vegetation/station-oak';
const source = PNG.sync.read(await readFile(dir + '/sprigs.png'));
const chain = buildLeafMipChain({data: source.data, width: source.width, height: source.height}, LEAF_ALPHA_THRESHOLD);
// At very coarse resolutions an RGBA8 threshold can represent only a few coverage values.
// Keep the last representable level as the terminal sample.
const firstMiss = chain.reports.findIndex(level => Math.abs(level.correctedCoverage - chain.referenceCoverage) > .02);
const lower = chain.mipmaps.slice(1,firstMiss === -1 ? chain.mipmaps.length : firstMiss);
const packed = new PNG({width: lower[0].width, height: lower.reduce((h, level) => h + level.height, 0)});
let y = 0;
for (const level of lower) {
  for (let row = 0; row < level.height; row++) {
    const offset = row * level.width * 4;
    packed.data.set(level.data.subarray(offset, offset + level.width * 4), (row + y) * packed.width * 4);
  }
  y += level.height;
}
await writeFile(dir + '/sprig-mips.png', PNG.sync.write(packed));
console.log(JSON.stringify(chain.reports));
