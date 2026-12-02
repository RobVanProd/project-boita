import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { DataTexture, InstancedMesh } from 'three';
import { prepareVergeAsset } from '../src/vegetation/verge-scan';
import { createVegetation } from '../src/vegetation';
import { layout } from '../src/world/layout';

test('licensed verge uses checked source specimens, textures and bounded instanced batches', async () => {
  const root = new URL('../public/assets/vegetation/grass_medium_02/', import.meta.url);
  const manifest = JSON.parse(await readFile(new URL('asset-manifest.json',root),'utf8'));
  for (const file of manifest.files) {
    const bytes = await readFile(new URL(file.path,root));
    assert.equal(bytes.byteLength, file.bytes, file.path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256, file.path);
  }
  const result = await prepareVergeAsset({
    gltf: await readFile(new URL('verge-tufts.gltf',root),'utf8'),
    loadBuffer: async uri => Uint8Array.from(await readFile(new URL(uri,root))).buffer,
    loadTexture: async uri => {
      const image = await loadImage(await readFile(new URL(uri,root))), canvas = createCanvas(image.width,image.height);
      const ctx = canvas.getContext('2d'); ctx.drawImage(image,0,0);
      return new DataTexture(new Uint8Array(ctx.getImageData(0,0,image.width,image.height).data),image.width,image.height);
    },
  });
  assert.equal(result.state,'ready',result.error);
  const vegetation = createVegetation(layout);
  try {
    const scans = vegetation.group.children.filter(m => m.userData.assetId === manifest.id) as InstancedMesh[];
    assert.ok(scans.length >= 8 && scans.length <= 18);
    const clumps = scans.reduce((n,m) => n + m.count,0);
    const triangles = scans.reduce((n,m) => n + m.count * m.geometry.index!.count / 3,0);
    assert.ok(clumps >= 800 && triangles < 1_650_000, 'tufts should fill habitat patches within their authored budget');
    assert.equal(vegetation.assets.find(a => a.id===manifest.id)?.count, clumps * 3);
    assert.ok(scans.every(m => m.frustumCulled && !m.castShadow && m.receiveShadow));
  } finally { vegetation.dispose?.(); }
});
