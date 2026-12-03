import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { layout } from '../src/world/layout';
import { footpathX } from '../src/world/footpath';
import { buildCoastalTerrain, buildTerrainTiles } from '../src/world/terrain-grid';
import scan from '../assets/bank-understorey-height.json';

test('the bank has physical relief and preserves the adjacent pavement, path and strand',()=>{
  const material=new MeshBasicMaterial({side:DoubleSide});
  const control=buildTerrainTiles(layout,520,660,400,400,-8,0);
  const planted=buildCoastalTerrain(layout);
  const surfaces=[control,planted].map(tiles=>tiles.map(tile=>new Mesh(tile,material)));
  const ray=new Raycaster(),down=new Vector3(0,-1,0);
  function difference(x:number,z:number){
    ray.set(new Vector3(x,40,z),down);
    const h=surfaces.map(group=>ray.intersectObjects(group,false)[0]!.point.y);
    return h[1]-h[0];
  }
  try{
    for(const z of [-47,-38,-27,-16,-5,0]){
      for(const x of [layout.roadX(z),layout.roadX(z)+5.8,footpathX(z),layout.shoreX(z)]){
        assert.ok(Math.abs(difference(x,z))<.00005,'protected surface moved at '+x+', '+z);
      }
    }
    const offsets=[];
    for(let j=0;j<5;j++)for(let i=0;i<5;i++)offsets.push(difference(-18+i*.2,-21+j*.2));
    assert.ok(Math.max(...offsets)-Math.min(...offsets)>.03,'the registered bank square has ground relief');
  }finally{
    material.dispose();for(const tile of [...control,...planted])tile.dispose();
  }
});

test('the released field records geometry, grass coverage and source relief used for the bank',()=>{
  const digest=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
  const receipt=JSON.parse(readFileSync('public/assets/lighting/provenance.json','utf8'));
  assert.equal(receipt.sha256,digest(readFileSync('public/assets/lighting/coastal-irradiance.bin.gz')));
  assert.equal(digest(readFileSync(scan.source)),scan.sourceSha256);
  assert.equal(receipt.inputs.fileSha256[scan.source],scan.sourceSha256);
  const bed=receipt.inputs.rootedBank;
  assert.equal(bed.samplesPerVoxel,16);
  for(const hash of [bed.geometrySha256,bed.coverageSha256,bed.voxelInputSha256])assert.match(hash,/^[a-f0-9]{64}$/);
  assert.ok(bed.summary.alteredVoxels>500);
  assert.ok(bed.summary.maximumAbsHeightChangeM>.02 && bed.summary.maximumAbsHeightChangeM<.14);
  assert.ok(bed.summary.meanTurfWeight>0 && bed.summary.maxTurfWeight<=1);
});
