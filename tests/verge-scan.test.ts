import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { WebGPURenderer } from 'three/webgpu';
import { shareGroundDraws } from '../src/renderer/shared-ground-draws';
import { Box3, Matrix4, DataTexture, Group, InstancedMesh, Mesh, Raycaster, Vector3 } from 'three';
import { prepareVergeAsset } from '../src/vegetation/verge-scan';
import { createVegetation } from '../src/vegetation';
import { layout } from '../src/world/layout';
import { buildTerrainTiles } from '../src/world/terrain-grid';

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
  const terrain = new Group();
  const tiles = buildTerrainTiles(layout,520,660,400,400,-8,0);
  for (const [i, geometry] of tiles.entries()) {
    const tile = new Mesh(geometry);
    tile.name = 'graded-terrain-and-seabed-tile-' + i;
    terrain.add(tile);
  }
  const vegetation = createVegetation(layout, terrain);
  try {
    const scans = vegetation.group.children.filter(m => m.userData.assetId === manifest.id && m.name.startsWith('Photographic verge ')) as InstancedMesh[];
    assert.ok(scans.length >= 8 && scans.length <= 18);
    const clumps = scans.reduce((n,m) => n + m.count,0);
    const triangles = scans.reduce((n,m) => n + m.count * m.geometry.index!.count / 3,0);
    assert.ok(clumps >= 800 && triangles < 1_650_000, 'tufts should fill habitat patches within their authored budget');
    assert.equal(vegetation.assets.find(a => a.id===manifest.id)?.count, clumps * 3);
    assert.ok(scans.every(m => m.frustumCulled && !m.castShadow && m.receiveShadow));
    // The analytic grade misses the triangulated surface on parts of the
    // shoulder. Check a real placement from each affected population.
    const down=new Vector3(0,-1,0), ray=new Raycaster();
    for(const prefix of ['Meadow grass','Dune grass','Photographic verge','Coastal rosettes','Pennywort']){
      let verified=false;
      for(const m of vegetation.group.children){
        if(!(m instanceof InstancedMesh) || !m.name.startsWith(prefix))continue;
        for(let i=0;i<m.count;i+=7) {
          const [x,y,z]=m.instanceMatrix.array.slice(16*i+12,16*i+15);
          ray.set(new Vector3(x,40,z),down);
          const hit=ray.intersectObjects(terrain.children,false)[0];
          assert.ok(hit,prefix);
          if(Math.abs(hit.point.y-layout.heightAt(x,z))<.012)continue;
          assert.ok(Math.abs(y-hit.point.y)<.0001,prefix+' roots meet the drawn triangles');
          verified=true;break;
        }
        if(verified)break;
      }
      assert.ok(verified,prefix+' includes a root on a sloped triangle');
    }
    const rooted = vegetation.group.getObjectByName('Rooted roadside turf');
    assert.ok(rooted instanceof InstancedMesh && rooted.count === 1 && rooted.instanceMatrix.count === 1);
    assert.equal(rooted.material, scans[0].material, 'the instanced wind, leaf transmission and registered scan maps are shared');
    assert.ok(rooted.castShadow && rooted.receiveShadow);
    assert.equal(vegetation.assets.find(a => a.id === 'biota-rooted-verge')?.count, rooted.geometry.userData.runners);
    const originals = new Map(vegetation.groundCells.map(cell => [cell.name, cell]));
    const release = shareGroundDraws({backend: {draw() {}}} as unknown as WebGPURenderer,
      vegetation.group, vegetation.groundCells);
    try {
      const recorded = new Set<string>();
      for (const mesh of vegetation.group.children) {
        if (!(mesh instanceof InstancedMesh)) continue;
        const cells: {name: string; start: number; count: number}[] = mesh.userData.groundSourceCells ??
          (originals.has(mesh.name) ? [{name: mesh.name, start: 0, count: mesh.count}] : []);
        for (const {name, start, count} of cells) {
          const source = originals.get(name)!;
          assert.ok(source && !recorded.has(name));
          recorded.add(name);
          assert.equal(mesh.geometry, source.geometry);
          assert.equal(mesh.material, source.material);
          assert.equal(count, source.count);
          const matrices = (mesh.instanceMatrix.array as Float32Array).subarray(start * 16, (start + count) * 16);
          assert.deepEqual(matrices, source.instanceMatrix.array.subarray(0, count * 16));
          // Compare the aggregate donor bounds and resolved world positions at origin,
          // middle and end of the material's actual position buffer. This also checks
          // the first-instance offset used when exporting a cell from a shared mesh.
          const originalBounds = new Box3(), packedBounds = new Box3(), scratch = new Box3();
          const sourceMatrix = new Matrix4(), packedMatrix = new Matrix4();
          mesh.geometry.computeBoundingBox();
          const geometryBounds = mesh.geometry.boundingBox!;
          const vertices = mesh.geometry.getAttribute('position');
          for (let i = 0; i < count; i++) {
            source.getMatrixAt(i, sourceMatrix);
            mesh.getMatrixAt(start + i, packedMatrix);
            originalBounds.union(scratch.copy(geometryBounds).applyMatrix4(sourceMatrix));
            packedBounds.union(scratch.copy(geometryBounds).applyMatrix4(packedMatrix));
            if (i === 0 || i === Math.floor(count / 2) || i === count - 1) {
              for (const j of [0, Math.floor(vertices.count / 2), vertices.count - 1]) {
                const local = new Vector3().fromBufferAttribute(vertices, j);
                assert.deepEqual(local.clone().applyMatrix4(sourceMatrix), local.applyMatrix4(packedMatrix));
              }
            }
          }
          assert.ok(packedBounds.equals(originalBounds), name);
        }
      }
      assert.deepEqual(recorded, new Set(originals.keys()));
    } finally { release(); }

  } finally { vegetation.dispose?.(); tiles.forEach(tile => tile.dispose()); }
});
