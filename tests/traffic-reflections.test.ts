import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoxGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector2,
} from 'three';
import { MeshStandardNodeMaterial, type WebGPURenderer } from 'three/webgpu';
import type { Atmosphere } from '../src/atmosphere/environment';
import { TrafficReflections } from '../src/atmosphere/traffic-reflections';

test('wet vehicle capture uses the real pavement plane, motion and visibility; stationary and off-road views skip it', () => {
  const scene = new Scene(),
    road = new Group(),
    cars = new Group(),
    body = new Group();
  scene.add(road, cars);
  cars.add(body);
  const asphalt = new MeshStandardMaterial();
  asphalt.name = 'service-yard-aerial-asphalt';
  const pavement = new Mesh(new PlaneGeometry(80, 80), asphalt);
  pavement.rotation.x = -Math.PI / 2;
  pavement.position.y = 2.69;
  road.add(pavement);
  const bodywork = new Mesh(new BoxGeometry(2, 1.5, 4), new MeshStandardNodeMaterial());
  bodywork.name = 'bodywork';
  body.add(bodywork);
  body.position.set(0, 3.4, 0);
  const source = {
    state: { weather: 'noon', wetness: 0, time: 0 },
    sun: new DirectionalLight(),
    hemisphere: new HemisphereLight(),
  };
  const replacementSeen:boolean[]=[];
  const draws: { cameraY: number; visible: boolean; x: number }[] = [];
  const renderer = {
    getDrawingBufferSize: (s: Vector2) => s.set(320, 180),
    getRenderTarget: () => null,
    getMRT: () => null,
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    getClearColor: (dest: unknown) => dest,
    getClearAlpha: () => 0,
    setClearColor() {},
    setRenderTarget() {},
    setMRT() {},
    autoClear: true,
    render(mirror: Scene, eye: PerspectiveCamera) {
      replacementSeen.push(Boolean(mirror.getObjectByName('replacement')));
      const donor = mirror.getObjectByName('bodywork') as Mesh;
      draws.push({ cameraY: eye.position.y, visible: donor.visible, x: donor.matrix.elements[12] });
    },
  } as unknown as WebGPURenderer;
  const effects = new TrafficReflections(renderer, scene, road, cars, source as unknown as Atmosphere);
  const converted = asphalt as MeshStandardMaterial & {
    setupLightingModel?: MeshStandardNodeMaterial['setupLightingModel'];
  };
  assert.equal(typeof converted.setupLightingModel, 'function');
  assert.ok(converted.setupLightingModel!.call(new MeshStandardNodeMaterial()).indirect);
  const camera = new PerspectiveCamera(40, 16 / 9, 0.05, 100);
  camera.position.set(0, 8, 12);
  camera.lookAt(0, 2.69, 0);
  effects.prepare(camera);
  assert.equal(draws.length, 0);
  source.state.weather = 'wet';
  source.state.wetness = 0.85;
  effects.prepare(camera);
  effects.prepare(camera);
  assert.equal(draws.length, 1);
  assert.ok(Math.abs(draws[0].cameraY - (2 * 2.69 - 8)) < 1e-6);
  assert.ok(draws[0].visible);
  body.position.x = 4;
  source.state.time++;
  effects.prepare(camera);
  assert.equal(draws[1].x, 4);
  body.visible = false;
  source.state.time++;
  effects.prepare(camera);
  assert.equal(draws[2].visible, false);
  camera.lookAt(0, 48, 16);
  effects.prepare(camera);
  assert.equal(draws.length, 3);
  const replacement=new Group(),replacementPanel=new Mesh(new BoxGeometry(),new MeshStandardNodeMaterial());
  replacementPanel.name='replacement';replacement.add(replacementPanel);cars.add(replacement);
  const detach=effects.trackVehicle(replacement);
  camera.lookAt(0,2.69,0);
  effects.prepare(camera);
  assert.equal(replacementSeen.at(-1),true);
  detach();
  effects.prepare(camera);
  assert.equal(replacementSeen.at(-1),false);
  effects.dispose();
  assert.equal(converted.setupLightingModel, undefined);
});

test('an alternate scene with no planar receivers preserves its environment', () => {
  const environment = { state: { weather: 'wet', wetness: 1, time: 0 } } as unknown as Atmosphere;
  const effects = new TrafficReflections(
    {} as WebGPURenderer,
    new Scene(),
    new Group(),
    new Group(),
    environment,
  );
  effects.prepare(new PerspectiveCamera());
  effects.dispose();
});
