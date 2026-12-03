import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import scans from '../assets/tidal-stones.json';
import sources from '../assets/tidal-stone-sources.json';
import field from '../public/assets/lighting/provenance.json';

test('all three reduced shoreline scans keep their registered maps and participate in the released field', () => {
  const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
  const actualField = readFileSync('public/assets/lighting/coastal-irradiance.bin.gz');
  assert.equal(digest(actualField), field.sha256);
  assert.equal(scans.length, 3);
  for (const scan of scans) {
    const source = sources.find(item => item.id === scan.id);
    const baked = field.inputs.tidalStones.find(item => item.material === 'intertidal-' + scan.id);
    assert.ok(source && baked);
    assert.equal(source.license, 'CC0-1.0');
    assert.equal(baked.triangles, scan.triangles);
    assert.ok(baked.instances > 0 && baked.diffuse === 1 && baked.mean.alpha === 1);
    assert.ok(scan.triangles < scan.sourceTriangles && scan.relativeError < 0.015);
    const indices = Buffer.from(scan.index, 'base64');
    assert.equal(indices.length, 6 * scan.triangles);
    for (let offset = 0; offset < indices.length; offset += 2) {
      assert.ok(indices.readUInt16LE(offset) < scan.vertices);
    }
    assert.equal(Buffer.from(scan.position, 'base64').length, 6 * scan.vertices);
    assert.equal(Buffer.from(scan.normal, 'base64').length, 6 * scan.vertices);
    assert.equal(Buffer.from(scan.uv, 'base64').length, 4 * scan.vertices);
    const files: Record<string, { bytes: number; sha256: string } | undefined> = source.files;
    const fieldFiles: Record<string, string> = field.inputs.fileSha256;
    for (const [original, channel] of [['diff', 'diff'], ['nor_gl', 'nor_gl'], ['arm', 'rough']]) {
      const name = scan.id + '_' + original + '_1k.jpg';
      const input = files['textures/' + name];
      assert.ok(input);
      const path = 'public/assets/pbr/' + scan.id + '_' + channel + '_1k.jpg';
      const data = readFileSync(path);
      assert.equal(data.length, input.bytes);
      assert.equal(digest(data), input.sha256);
      assert.equal(fieldFiles[path], input.sha256);
    }
  }
});
