import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { ImagePipeline } from '../src/renderer/pipeline';
import { TrafficReflections } from '../src/atmosphere/traffic-reflections';

test('tour preparation renders only to the scene MRT and restores the visible pose after an interrupted draw', () => {
  const camera = new PerspectiveCamera();
  camera.position.set(-5, 3, 12); camera.lookAt(3, 2, -4); camera.updateMatrixWorld(true);
  const original = camera.matrixWorld.clone();
  const canvas = {}, target = {}, normalVelocity = {};
  let currentTarget: object = canvas, mrt: object | null = null, reset = false, count = 0;
  const renderer = {
    getRenderTarget: () => currentTarget,
    setRenderTarget: (value: object) => { currentTarget = value; },
    getMRT: () => mrt,
    setMRT: (value: object | null) => { mrt = value; },
    render: () => {
      count++;
      assert.equal(currentTarget, target); assert.equal(mrt, normalVelocity);
      assert.notDeepEqual(camera.matrixWorld.elements, original.elements);
      if (count === 2) throw new Error('test interruption');
    },
  };
  const pipe = Object.assign(Object.create(ImagePipeline.prototype), {
    renderer, camera, scene: {}, scenePass: { renderTarget: target, getMRT: () => normalVelocity },
    resetHistory: () => { reset = true; },
  }) as ImagePipeline;
  const pose = (lens: PerspectiveCamera) => { lens.position.x += 7; lens.lookAt(new Vector3()); };
  assert.throws(() => pipe.prepareCameraViews([pose, pose]), /test interruption/);
  assert.equal(count, 2); assert.equal(currentTarget, canvas); assert.equal(mrt, null);
  assert.equal(reset, true); assert.deepEqual(camera.matrixWorld.elements, original.elements);
});

test('tour cache preparation temporarily includes visible fleet surfaces exactly once',()=>{
  const root=new Group(), imported=new Group(), glass=new Mesh(), hidden=new Mesh(), farShadow=new Mesh(), preUnculled=new Mesh();
  hidden.visible=false; farShadow.layers.set(30); preUnculled.frustumCulled=false;
  imported.userData.cityVehicleId='city-01';
  imported.add(glass,hidden,farShadow,preUnculled);root.add(imported);
  for(const withFailure of [false,true]){
    const camera=new PerspectiveCamera();let calls=0,reflectionCalls=0;
    const pipe=Object.assign(Object.create(ImagePipeline.prototype),{
      renderer:{getRenderTarget:()=>null,setRenderTarget:()=>{},getMRT:()=>null,setMRT:()=>{},render(){
        assert.equal(glass.frustumCulled,calls!==0);
        assert.equal(preUnculled.frustumCulled,false);assert.equal(farShadow.frustumCulled,true);assert.equal(hidden.frustumCulled,true);
        calls++;if(withFailure)throw Error('interrupted');
      }},
      scene:{},camera,scenePass:{renderTarget:{},getMRT:()=>({})},resetHistory:()=>{},
      trafficReflections:{prepareTraffic(_camera:PerspectiveCamera, parts:Set<Mesh>){reflectionCalls++;assert.deepEqual([...parts],[glass,preUnculled]);}},
    }) as ImagePipeline;
    const draw=()=>pipe.prepareCameraViews([()=>{},()=>{}],{root,warmSurfaces:true,warmWetDonors:true});
    if(withFailure)assert.throws(draw,/interrupted/);else draw();
    assert.equal(calls,withFailure?1:2);assert.equal(reflectionCalls,1);
    assert.equal(glass.frustumCulled,true);assert.equal(preUnculled.frustumCulled,false);
  }
});

test('tour wet-donor preparation restores culling and invalidates the auxiliary view on interruption', () => {
  const source = new Mesh(), selected = new Mesh(), untouched = new Mesh();
  let called = false;
  const mirror = Object.assign(Object.create(TrafficReflections.prototype), {
    actual: new Map([[source, {shell:selected}], [new Mesh(), {shell:untouched}]]),
    air: {state:{weather:'wet'}},
    lastTime: 42,
    prepare: () => {
      called = true;
      assert.equal(selected.frustumCulled, false);
      assert.equal(untouched.frustumCulled, true);
      assert.equal(source.frustumCulled, true);
      throw new Error('interrupted donor pass');
    },
  });
  assert.throws(() => mirror.prepareTraffic(new PerspectiveCamera(), new Set([source])), /interrupted donor pass/);
  assert.equal(called, true);
  assert.equal(selected.frustumCulled, true);
  assert.equal(mirror.lastTime, -Infinity);
  mirror.air.state.weather = 'noon';
  called = false;
  mirror.prepareTraffic(new PerspectiveCamera(), new Set([source]));
  assert.equal(called, false);
});
