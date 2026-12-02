import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, PerspectiveCamera } from 'three';
import { velocity } from 'three/tsl';
import { ImagePipeline } from '../src/renderer/pipeline';

test('lazy production and raw tour draws compile velocity with the same unjittered projection', () => {
  const camera = new PerspectiveCamera(48, 16/9, .1, 3000);
  const lens = new Matrix4(), other = new Matrix4();
  const pipeline = Object.create(ImagePipeline.prototype) as ImagePipeline;
  const previous = velocity.projectionMatrix;
  let draws = 0, abort = false;
  const observe = () => {
    assert.equal(velocity.projectionMatrix, lens);
    assert.ok(lens.equals(camera.projectionMatrix));
    draws++;
    if (abort) throw Error('failed draw');
  };
  Object.assign(pipeline, {
    camera, scene: {}, post: {render: observe}, temporal: {_originalProjectionMatrix: lens},
    scenePass: {renderTarget: {}, getMRT: () => null},
    renderer: {getRenderTarget: () => null, getMRT: () => null,
      setRenderTarget() {}, setMRT() {}, render: observe},
  });
  try {
    velocity.setProjectionMatrix(other);
    pipeline.render();
    assert.equal(velocity.projectionMatrix, other);
    pipeline.prepareCameraViews([() => {}, () => {}]);
    assert.equal(velocity.projectionMatrix, other);
    abort = true;
    assert.throws(() => pipeline.render(), /failed draw/);
    assert.equal(velocity.projectionMatrix, other);
    assert.throws(() => pipeline.prepareCameraViews([() => {}]), /failed draw/);
    assert.equal(velocity.projectionMatrix, other);
    assert.equal(draws, 5);
  } finally {
    velocity.setProjectionMatrix(previous);
  }
});

test('render profiles without temporal sampling preserve the active velocity lens', () => {
  const other = new Matrix4();
  const previous = velocity.projectionMatrix;
  const pipeline = Object.create(ImagePipeline.prototype) as ImagePipeline;
  let rendered = false;
  Object.assign(pipeline, { camera: new PerspectiveCamera(), temporal: null,
    post: {render() {
      assert.equal(velocity.projectionMatrix, other);
      rendered = true;
    }} });
  try {
    velocity.setProjectionMatrix(other);
    pipeline.render();
    assert.ok(rendered);
  } finally {
    velocity.setProjectionMatrix(previous);
  }
});
