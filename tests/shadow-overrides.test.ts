import assert from 'node:assert/strict';
import test from 'node:test';
import { MeshBasicMaterial, Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { separateCutoutShadows } from '../src/renderer/shadow-overrides';

test('cutout casters share a stable override per cascade and restore it after a failing draw', () => {
  const scene = new Scene();
  const solid = new MeshBasicMaterial(), foliage = new MeshBasicMaterial({ alphaTest: .45 });
  const cascade = Object.assign(new MeshBasicMaterial(), { isShadowPassMaterial: true });
  const seen = new Set();
  let fail = false;
  const renderer = { renderObject: () => {
    seen.add(scene.overrideMaterial);
    if (fail) throw new Error('simulated failed draw');
  }} as unknown as WebGPURenderer;
  const release = separateCutoutShadows(renderer);
  const draw = (mat: MeshBasicMaterial) => {
    const args = [null, scene, null, null, mat] as unknown as Parameters<WebGPURenderer['renderObject']>;
    renderer.renderObject(...args);
  };
  scene.overrideMaterial = cascade;
  draw(solid);
  draw(foliage);
  draw(foliage);
  assert.equal(seen.has(cascade), true);
  assert.equal(seen.size, 2);
  fail = true;
  assert.throws(() => draw(foliage), /failed draw/);
  assert.equal(scene.overrideMaterial, cascade);
  fail = false;
  release();
  seen.clear();
  draw(foliage);
  assert.deepEqual(seen, new Set([cascade]));
  [solid, foliage, cascade].forEach(material => material.dispose());
});

test('opaque cutouts use binary shadow alpha while transmissive and custom shadows retain their source response', () => {
  const scene = new Scene();
  const cascade = Object.assign(new MeshBasicMaterial(), { isShadowPassMaterial: true });
  scene.overrideMaterial = cascade;
  const seen = new Map<MeshBasicMaterial, MeshBasicMaterial>();
  const renderer = { renderObject: (...args: unknown[]) => {
    const caster = args[4] as MeshBasicMaterial;
    const override = scene.overrideMaterial as MeshBasicMaterial;
    seen.set(caster, override);
    // r181's OR-chain returns the nullable backdrop expression on opaque node
    // materials. Its own NodeBuilder uses strict false for the opaque output.
    Reflect.set(override, 'transparent', null);
  } } as unknown as WebGPURenderer;
  const release = separateCutoutShadows(renderer);
  const leaf = new MeshBasicMaterial({ alphaTest: .28 });
  const transparent = new MeshBasicMaterial({ alphaTest: .1, transparent: true });
  const transmission = Object.assign(leaf.clone(), { transmission: .4 });
  const custom = Object.assign(leaf.clone(), { castShadowNode: {} });
  for (const material of [leaf, transparent, transmission, custom]) {
    renderer.renderObject(...[null, scene, null, null, material] as unknown as Parameters<WebGPURenderer['renderObject']>);
  }
  assert.equal(seen.get(leaf)?.transparent, false);
  for (const material of [transparent, transmission, custom]) {
    assert.notEqual(seen.get(material), seen.get(leaf));
    assert.equal(seen.get(material)?.transparent, null);
  }
  assert.equal(scene.overrideMaterial, cascade);
  release();
  [leaf, transparent, transmission, custom, cascade].forEach(material => material.dispose());
});
