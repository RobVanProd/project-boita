import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import materials from '../assets/materials.json';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('every imported material has recorded source, license, correct channel color space and unmodified bytes', async () => {
  const registered = new Set<string>();
  assert.ok(materials.length > 0);
  for (const material of materials) {
    assert.equal(material.license, 'CC0-1.0');
    const host = new URL(material.source).hostname;
    assert.ok(host === 'polyhaven.com' || host === 'ambientcg.com');
    assert.equal(new URL(material.licenseSource).hostname, host);
    assert.ok(material.physicalWidthMetres > 0 && material.resolution >= 1024);
    const expected = ['diff', 'nor_gl', 'rough'];
    if (['brown_mud_leaves_01', 'forest_leaves_02'].includes(material.id)) expected.push('disp');
    assert.deepEqual(material.files.map(file => file.channel).sort(), expected.sort());
    for (const derived of material.derivatives ?? []) {
      assert.ok(material.files.some(source => source.path === derived.sourcePath && source.channel === derived.channel));
      await readFile(path.join(root, derived.generator));
    }
    for (const file of [...material.files, ...material.derivatives ?? []]) {
      assert.ok(file.path.startsWith('public/assets/pbr/'));
      assert.equal(file.colorSpace, file.channel === 'diff' ? 'sRGB' : 'linear');
      assert.match(file.sha256, /^[a-f0-9]{64}$/);
      assert.equal(registered.has(file.path), false, `Duplicate texture: ${file.path}`);
      registered.add(file.path);
      const bytes = await readFile(path.resolve(root, file.path));
      assert.equal(bytes.length, file.bytes, `${file.path} size changed.`);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256, `${file.path} checksum changed.`);
      assert.equal(bytes.readUInt16BE(0), 0xffd8, `${file.path} must be a JPEG, not an error document.`);
    }
  }
  for (const filename of await readdir(path.join(root, 'public/assets/pbr'))) {
    assert.ok(registered.has(`public/assets/pbr/${filename}`), `Unregistered imported texture: ${filename}`);
  }
});
