import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, MeshStandardMaterial, BoxGeometry, Texture } from 'three';
import type { GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import { batchVehicleCasters } from '../src/renderer/vehicle-shadows';
import { encodedMapIsOpaque, certifyVehicleMaps } from '../src/renderer/vehicle-map-coverage';

function png(type: number, key = false): ArrayBuffer {
  const bytes = new Uint8Array(45+(key?12:0)), v = new DataView(bytes.buffer);
  bytes.set([137,80,78,71,13,10,26,10]);v.setUint32(8,13);v.setUint32(12,0x49484452);
  bytes[25]=type;
  if(key)v.setUint32(37,0x74524e53);
  v.setUint32(key?49:37,0x49444154);
  return bytes.buffer;
}

test('vehicle shadow certification accepts RGB/grayscale PNG and JPEG with no keyed transparency', () => {
  for(const type of [0,2]) {
    assert.equal(encodedMapIsOpaque(png(type),'image/png'),true);
    assert.equal(encodedMapIsOpaque(png(type,true),'image/png'),false);
  }
  for(const type of [3,4,6]) assert.equal(encodedMapIsOpaque(png(type),'image/png'),false);
  assert.equal(encodedMapIsOpaque(png(2).slice(0,40),'image/png'),false);
  assert.equal(encodedMapIsOpaque(png(2),'image/jpeg'),false);
  assert.equal(encodedMapIsOpaque(new Uint8Array([255,216,255,224]).buffer,'image/jpeg'),true);
});

test('only certified rigid members move to the shared shadow mesh, including cloned texture sources', async () => {
  const group=new Group(), map=new Texture();
  function add(parameters: ConstructorParameters<typeof MeshStandardMaterial>[0]) {
    const mesh=new Mesh(new BoxGeometry(.2,.2,.2),new MeshStandardMaterial(parameters));
    mesh.castShadow=true; group.add(mesh);return mesh;
  }
  const known=add({map}), cloned=add({map:map.clone()});
  const excluded=[add({map,transparent:true,opacity:.6}),add({map,alphaTest:.4}),
    add({map,alphaMap:new Texture()}),add({map,displacementMap:new Texture()}),add({map:new Texture()}),
    add({map,alphaHash:true}),add({map,vertexColors:true}),add({map,opacity:.8})];
  const parser={json:{textures:[{source:0}],images:[{bufferView:0,mimeType:'image/png'}]},
    associations:new Map([[map,{textures:0}]]),getDependency:async()=>png(2)} as unknown as GLTFParser;
  await certifyVehicleMaps(group,parser);
  batchVehicleCasters(group);
  assert.equal(known.castShadow,false);assert.equal(cloned.castShadow,false);
  assert.ok(excluded.every(mesh=>mesh.castShadow));
});
