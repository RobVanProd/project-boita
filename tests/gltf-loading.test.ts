import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadImage } from '@napi-rs/canvas';
import { LoadingManager, Mesh, Texture, TextureLoader } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assertRequiredGLTFTextures } from '../src/world/gltf-validation';

for (const asset of [
  { directory: 'vehicles/carconcept', model: 'CarConcept.gltf', missing: 'Mechanical_N.jpg', triangles: 213347 },
  { directory: 'vegetation/island_tree_02', model: 'island_tree_02_lod2.gltf', missing: 'textures/island_tree_02_leaves_rgba_1k.png', triangles: 95000 },
]) test(`${asset.model} rejects the browser loader's null result for a missing mapped texture`, async () => {
  const root = new URL(`../public/assets/${asset.directory}/`, import.meta.url);
  const source = await readFile(new URL(asset.model, root), 'utf8');
  const previousSelf = Object.getOwnPropertyDescriptor(globalThis, 'self'), previousError = console.error;
  const textureErrors: unknown[][] = [];
  Object.defineProperty(globalThis, 'self', { value: globalThis, configurable: true, writable: true });
  console.error = (...args: unknown[]) => {
    if (String(args[0]).includes('GLTFLoader')) textureErrors.push(args);
    else previousError(...args);
  };
  try {
    const manager = new LoadingManager(), imageLoader = new TextureLoader(manager);
    // Only image byte IO is substituted. A genuine ENOENT goes through Three's normal
    // loadImageSource -> loadTextureImage failure path; all model geometry is the actual asset.
    imageLoader.load = (url, onLoad, _onProgress, onError) => {
      const texture = new Texture<HTMLImageElement>();
      const path = url.endsWith(asset.missing) ? `${url}.intentional-missing-fixture` : url;
      void readFile(path).then(bytes => loadImage(bytes)).then(image => {
        texture.image = image as unknown as HTMLImageElement; texture.needsUpdate = true; onLoad?.(texture);
      }).catch(error => onError?.(error));
      return texture;
    };
    manager.addHandler(/.*/, imageLoader);
    const loader = new GLTFLoader(manager);
    loader.register(parser => {
      const buffers = new Map<number, Promise<ArrayBuffer>>();
      return { name: 'BIOTA_actual_fixture_geometry', loadBufferView(index: number) {
        const view = parser.json.bufferViews[index];
        let buffer = buffers.get(view.buffer);
        if (!buffer) {
          buffer = readFile(new URL(parser.json.buffers[view.buffer].uri, root)).then(bytes => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
          buffers.set(view.buffer, buffer);
        }
        return buffer.then(bytes => bytes.slice(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
      } };
    });
    const gltf = await loader.parseAsync(source, fileURLToPath(root));
    let triangles = 0; gltf.scene.traverse(object => { if (object instanceof Mesh) triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3; });
    assert.equal(triangles, asset.triangles, 'The failure test must parse the real model, not mock geometry outputs.');
    assert.ok(textureErrors.length > 0, 'The real GLTFLoader image failure path must run.');
    await assert.rejects(assertRequiredGLTFTextures(gltf, asset.model), error => error instanceof Error && error.message.includes(asset.missing));
  } finally {
    console.error = previousError;
    if (previousSelf) Object.defineProperty(globalThis, 'self', previousSelf);
    else Reflect.deleteProperty(globalThis, 'self');
  }
});
