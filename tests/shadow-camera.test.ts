import test from 'node:test';
import assert from 'node:assert/strict';
import { DirectionalLight, Group, Mesh, MeshStandardMaterial, OrthographicCamera, PerspectiveCamera, Scene, WebGLCoordinateSystem, WebGPUCoordinateSystem, type CoordinateSystem } from 'three';
import { NodeFrame, type NodeBuilder } from 'three/webgpu';
import { CameraBoundCSMShadowNode } from '../src/renderer/shadow-camera';
import { CabinSunVisibility } from '../src/renderer/cabin-sun';
import { RIGID_SHADOW_LAYER } from '../src/renderer/vehicle-shadows';

function fixture(rendererCoordinates: CoordinateSystem = WebGPUCoordinateSystem, cameraCoordinates: CoordinateSystem = rendererCoordinates) {
  const camera = new PerspectiveCamera(49, 16 / 9, 0.1, 3000);
  camera.coordinateSystem = cameraCoordinates;
  camera.position.set(8, 3, 24); camera.lookAt(0, 1, 0); camera.updateProjectionMatrix();
  const scene = new Scene(), light = new DirectionalLight();
  light.position.set(-80, 50, -90); light.target.position.set(-25, 0, 0);
  scene.add(light, light.target);
  const csm = new CameraBoundCSMShadowNode(light, camera, { cascades: 3, maxFar: 360, lightMargin: 100 });
  csm.fade = true;
  // Exercise the actual upstream lazy setup with the wrong kind of builder
  // camera. The full-screen camera must never become the cascade camera.
  const builder = { camera: new OrthographicCamera(), renderer: { coordinateSystem: rendererCoordinates } } as unknown as NodeBuilder & { camera: OrthographicCamera };
  csm.setup(builder);
  return { csm, camera, builder };
}

function shadowBounds(csm: CameraBoundCSMShadowNode) {
  return csm.lights.map(light => light.shadow!.camera.projectionMatrix.toArray());
}

test('CSM binds to the scene lens even when a fullscreen pass initializes it', () => {
  const { csm, camera, builder } = fixture();
  assert.equal(csm.sceneCamera, camera);
  assert.notEqual(csm.camera, camera);
  assert.notEqual(csm.camera, builder.camera);
  assert.ok(csm.camera instanceof PerspectiveCamera);
  assert.equal(csm.camera.fov, camera.fov);
  assert.equal(csm.camera.near, camera.near);
  assert.equal(csm.camera.far, camera.far);
  assert.deepEqual(csm.camera.projectionMatrix.toArray(), camera.projectionMatrix.toArray());
  assert.equal(csm.frustums.length, 3);
  assert.ok(shadowBounds(csm).flat().every(Number.isFinite));
});

test('CSM uses renderer depth conventions before the scene camera receives its first render', () => {
  for (const [rendererCoordinates, sourceCoordinates] of [
    [WebGPUCoordinateSystem, WebGLCoordinateSystem],
    [WebGLCoordinateSystem, WebGPUCoordinateSystem],
  ] as const) {
    const { csm, camera } = fixture(rendererCoordinates, sourceCoordinates);
    const originalProjection = camera.projectionMatrix.toArray();
    const originalInverse = camera.projectionMatrixInverse.toArray();
    for (let frame = 0; frame < 3; frame++) {
      csm.updateBefore(new NodeFrame());
      assert.equal(csm.camera!.coordinateSystem, rendererCoordinates);
      for (const vertex of csm.mainFrustum!.vertices.near) {
        assert.ok(Math.abs(vertex.z + camera.near) < 1e-10, `Incorrect CSM near plane: ${vertex.z}`);
      }
      assert.equal(camera.coordinateSystem, sourceCoordinates);
      assert.deepEqual(camera.projectionMatrix.toArray(), originalProjection);
      assert.deepEqual(camera.projectionMatrixInverse.toArray(), originalInverse);
    }
  }
});

test('CSM follows orientation changes without resizing a fixed lens frustum', () => {
  const { csm, camera } = fixture();
  const frame = new NodeFrame();
  csm.updateBefore(frame);
  const bounds = shadowBounds(csm);
  const positions = csm.lights.map(light => light.position.toArray());
  camera.rotation.y += Math.PI / 3;
  csm.updateBefore(frame);
  assert.deepEqual(shadowBounds(csm), bounds);
  assert.notDeepEqual(csm.lights.map(light => light.position.toArray()), positions);
});

test('CSM preserves temporal jitter and keeps static shadow bounds and positions stable', () => {
  const { csm, camera } = fixture();
  const frame = new NodeFrame();
  csm.updateBefore(frame);
  const bounds = shadowBounds(csm);
  const positions = csm.lights.map(light => light.position.toArray());
  const projection = csm.camera!.projectionMatrix.toArray();
  for (const [x, y] of [[-0.25, -0.4375], [0.4375, 0.3125], [0.0625, -0.375]]) {
    camera.setViewOffset(1920, 1080, x, y, 1920, 1080);
    const jittered = camera.projectionMatrix.toArray();
    const jitteredInverse = camera.projectionMatrixInverse.toArray();
    const view = { ...camera.view };
    csm.updateBefore(frame);
    assert.deepEqual(camera.projectionMatrix.toArray(), jittered);
    assert.deepEqual(camera.projectionMatrixInverse.toArray(), jitteredInverse);
    assert.deepEqual(camera.view, view);
    assert.deepEqual(csm.camera!.projectionMatrix.toArray(), projection);
    assert.deepEqual(shadowBounds(csm), bounds);
    assert.deepEqual(csm.lights.map(light => light.position.toArray()), positions);
  }
  // Guard the original failure class even if a later temporal pass writes its
  // jitter directly into projectionMatrix instead of using setViewOffset().
  camera.projectionMatrix.elements[8] += 0.00017;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  const jittered = camera.projectionMatrix.toArray();
  const inverse = camera.projectionMatrixInverse.toArray();
  csm.updateFrustums();
  assert.deepEqual(camera.projectionMatrix.toArray(), jittered);
  assert.deepEqual(camera.projectionMatrixInverse.toArray(), inverse);
  assert.deepEqual(shadowBounds(csm), bounds);
});

test('CSM refreshes real lens changes and follows current world pose without recapturing ownership', () => {
  const { csm, camera, builder } = fixture();
  const frame = new NodeFrame();
  csm.updateBefore(frame);
  const before = shadowBounds(csm);
  const breaks = [...csm.breaks];
  camera.fov = 71; camera.aspect = 4 / 3; camera.near = 0.3; camera.far = 280;
  camera.zoom = 1.2; camera.filmOffset = 1.1; camera.updateProjectionMatrix();
  const expected = camera.clone(); expected.view = null; expected.updateProjectionMatrix();
  // Jitter applied after the lens edit must survive the same cascade update.
  camera.setViewOffset(1440, 1080, 0.25, -0.375, 1440, 1080);
  const jittered = camera.projectionMatrix.toArray();
  const parent = new Group(); parent.position.set(90, 5, -42); parent.rotation.y = 0.6; parent.add(camera);
  camera.position.set(-2, 4, 9); camera.rotation.y += 0.2;
  csm.updateBefore(frame);
  assert.notDeepEqual(shadowBounds(csm), before);
  assert.notDeepEqual(csm.breaks, breaks);
  assert.deepEqual(csm.camera!.projectionMatrix.toArray(), expected.projectionMatrix.toArray());
  assert.deepEqual(csm.camera!.matrixWorld.toArray(), camera.matrixWorld.toArray());
  assert.deepEqual(camera.projectionMatrix.toArray(), jittered);
  csm.setup(builder);
  assert.equal(csm.sceneCamera, camera);
  assert.equal(csm.lights.length, 3, 'Repeated material setup must not allocate more cascades');
  assert.ok(csm.lights.every(light => light.position.toArray().every(Number.isFinite)));
});


test('the close cabin projection leaves the street cascades intact and stops updating at distance', () => {
  const { csm, camera, builder } = fixture();
  const vehicle = new Group(), skin = new Mesh(undefined, new MeshStandardMaterial()), outside = new Mesh();
  skin.material.name = 'driver-anatomical-skin';
  const seat = new Mesh(), face = new Mesh(), gaze = new Group();
  seat.name = 'InteriorSeatsColor1';
  gaze.userData.assetId = 'lee-perry-smith-head';
  gaze.add(face);
  vehicle.add(skin, outside, seat, gaze);
  const streetSplits = [...csm.breaks], streetBounds = shadowBounds(csm);
  const sun = csm.light as DirectionalLight;
  sun.shadow.bias = -0.00012;
  sun.shadow.normalBias = 0.065;
  const cabin = new CabinSunVisibility(vehicle, sun, camera);
  csm.cabinSun = cabin;
  assert.equal(cabin.includes(skin), true);
  assert.equal(cabin.includes(outside), false);
  assert.equal(cabin.includes(seat), true);
  assert.equal(cabin.includes(face), true);
  cabin.node.setup(builder);
  assert.equal(cabin.light.shadow!.normalBias, 0.065 * 0.1);
  assert.equal(cabin.light.shadow!.bias, -0.00012 * 0.1);
  assert.equal(sun.shadow.normalBias, 0.065);
  assert.equal(sun.shadow.bias, -0.00012);
  assert.equal(cabin.node.lights.length, 1);
  assert.ok(cabin.light.shadow!.camera.layers.isEnabled(RIGID_SHADOW_LAYER));
  for (const [distance, weight] of [[2, 1], [6, 0.5], [12, 0], [3, 1]]) {
    camera.position.set(0, 1.2, distance);
    csm.updateBefore(new NodeFrame());
    assert.equal(cabin.weight.value, weight);
    assert.equal(cabin.light.shadow!.autoUpdate, weight > 0);
    assert.deepEqual(csm.breaks, streetSplits);
    assert.deepEqual(shadowBounds(csm), streetBounds);
  }
});
