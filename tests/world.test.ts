import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import { Box3, DoubleSide, Mesh, Raycaster, Texture, TextureLoader, Vector3 } from 'three';
import { layout } from '../src/world/layout';
import { createTrafficRoute } from '../src/world/traffic-route';
import { createVehicles } from '../src/world/vehicles';
import { createSettlement } from '../src/world/settlement';
import { validateAssets, validateObjectTree } from '../src/tools/validation';

const angleDifference = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a-b), Math.cos(a-b)));

test('traffic crosses its circuit boundary without a position, heading or wheel-distance jump', () => {
  const route = createTrafficRoute(layout), speed = 7.3, duration = route.circuitTravel / speed;
  for (const phase of [0, route.phaseAt(91, -1), route.phaseAt(-67, 1)]) {
    const a = route.sample(0, speed, phase), b = route.sample(duration, speed, phase);
    assert.ok(a.position.distanceTo(b.position) < 1e-8, 'A complete circuit must return to the same location.');
    assert.ok(angleDifference(a.heading, b.heading) < 1e-8, 'A complete circuit must preserve heading.');
    assert.ok(Math.abs((b.distance-a.distance)-route.length) < 1e-5, 'Wheel distance must advance a full circuit, not reset.');
  }
  let previous = route.sample(-1/60, speed);
  for (let t=0; t<duration+1; t+=1/60) {
    const current = route.sample(t, speed);
    assert.ok(current.position.distanceTo(previous.position) < .125, `Unphysical 60Hz translation at ${t}s.`);
    assert.ok(current.distance > previous.distance, 'Accumulated wheel distance must stay monotone.');
    assert.ok(angleDifference(current.heading, previous.heading) < .03, `Abrupt heading change at ${t}s.`);
    assert.ok(Number.isFinite(current.curvature));
    assert.ok(Math.abs(current.position.z) <= 164, 'Traffic must remain in the authored road extent.');
    previous = current;
  }
});

test('turning vehicles stay within the paved bulbs and slow to a credible lateral acceleration', () => {
  const route = createTrafficRoute(layout), speed=7.3, duration=route.circuitTravel/speed;
  let turnSamples=0;
  for(let t=0;t<duration;t+=.1){
    const p=route.sample(t,speed);
    if(Math.abs(p.position.z)>155){
      turnSamples++;
      const center=new Vector3(layout.roadX(Math.sign(p.position.z)*155),p.position.y,Math.sign(p.position.z)*155);
      assert.ok(p.position.distanceTo(center)<7.08,'Vehicle centre must follow the seven-metre bend.');
      // 8.85m pavement minus 1.185m half-width including mirrors leaves positive clearance.
      assert.ok(p.position.distanceTo(center)+1.185<8.85,'Vehicle width must fit on the actual paved bulb.');
      assert.ok(p.speed<=2.8,'Traffic must reduce speed before the tight turn.');
      assert.ok(p.speed*p.speed*Math.abs(p.curvature)<1.3,'Turn lateral acceleration must stay below 1.3m/s².');
    }
    assert.ok(layout.isReserved(p.position.x,p.position.z),'Traffic centre must remain excluded from plant placement.');
  }
  assert.ok(turnSamples>30,'The test must exercise both turnarounds.');
});

test('authored sedan has credible physical dimensions and the cabin camera clears real geometry', () => {
  const previousDocument = globalThis.document;
  // Native Canvas supplies real pixels for the original dashboard/plate textures. No model geometry is mocked.
  Object.defineProperty(globalThis,'document',{value:{createElement:(name:string)=>{assert.equal(name,'canvas');return createCanvas(512,512);}},configurable:true,writable:true});
  const vehicles=createVehicles(layout);
  try{
    vehicles.group.updateMatrixWorld(true);
    const cameraPose=vehicles.getCabinPose(0),hero=vehicles.hero;
    const chase=vehicles.getChasePose(0),heroPose=vehicles.getHeroPose(0);
    const forward=new Vector3(Math.sin(heroPose.heading),0,Math.cos(heroPose.heading));
    assert.ok(chase.position.clone().sub(heroPose.position).dot(forward)<-7,'Chase camera must remain behind the actual moving hero.');
    assert.ok(chase.position.y-heroPose.position.y>1.8&&chase.position.y-heroPose.position.y<3,'Chase eye height must be physically plausible.');
    assert.ok(chase.target.clone().sub(heroPose.position).dot(forward)>2,'Chase target must look ahead along actual travel.');
    assert.ok(chase.fov>=45&&chase.fov<=65,'Chase lens must avoid exaggerated wide-angle perspective.');
    const camera=hero.worldToLocal(cameraPose.position.clone()),target=hero.worldToLocal(cameraPose.target.clone());
    hero.position.set(0,0,0);hero.rotation.set(0,0,0);hero.updateMatrixWorld(true);
    const bounds=new Box3().setFromObject(hero,true),size=bounds.getSize(new Vector3());
    assert.ok(size.z>=4.5&&size.z<=5.0,`Sedan length ${size.z}m is out of specification.`);
    assert.ok(size.x>=1.8&&size.x<=2.5,`Width including mirrors ${size.x}m is implausible.`);
    assert.ok(size.y>=1.35&&size.y<=1.65,`Height ${size.y}m is implausible.`);
    assert.ok(bounds.min.y>=-.001&&bounds.min.y<.002,'Tire geometry must contact the vehicle floor plane.');
    assert.equal(hero.children.filter(o=>o.name==='wheel').length,4);
    assert.deepEqual(validateObjectTree(vehicles.group),[]);
    assert.deepEqual(validateAssets(vehicles.assets),[]);
    // Two-sided ray tests see nearby surfaces from either side, catching a lens placed inside a headrest.
    hero.traverse(o=>{if(o instanceof Mesh){if(Array.isArray(o.material))o.material.forEach(m=>{m.side=DoubleSide;});else o.material.side=DoubleSide;}});
    const firstHit=(direction:Vector3)=>new Raycaster(camera,direction.normalize(),0,5).intersectObject(hero,true)[0];
    const up=firstHit(new Vector3(0,1,0)),rear=firstHit(new Vector3(0,0,-1)),front=firstHit(target.clone().sub(camera));
    assert.ok(up&&up.distance>.04,'Cabin lens must clear the headliner by at least four centimetres.');
    assert.ok(rear&&rear.distance>.10,'Cabin lens must be forward of the passenger headrest.');
    assert.ok(front&&front.distance>.7,'Forward sight must not start inside upholstery or dashboard.');
    assert.equal((front.object as Mesh).material instanceof Array,false);
    assert.equal(((front.object as Mesh).material as {name:string}).name,'car-glass','The forward sight should first leave the cabin through its windshield.');
  }finally{
    vehicles.dispose?.();
    Object.defineProperty(globalThis,'document',{value:previousDocument,configurable:true,writable:true});
  }
});

test('the full authored settlement has finite geometry and complete provenance records', () => {
  const previousDocument=globalThis.document,previousLoad=TextureLoader.prototype.load;
  Object.defineProperty(globalThis,'document',{value:{createElement:(name:string)=>{assert.equal(name,'canvas');return createCanvas(512,512);}},configurable:true,writable:true});
  // Texture byte IO is excluded from this geometry test; the asset pipeline tests and render captures cover it.
  // The actual settlement construction, transforms, vertex data and original Canvas maps run unchanged.
  TextureLoader.prototype.load=function(_url,onLoad){const texture=new Texture<HTMLImageElement>();queueMicrotask(()=>onLoad?.(texture));return texture;};
  let settlement:ReturnType<typeof createSettlement>|null=null;
  try{
    settlement=createSettlement(layout);
    assert.deepEqual(validateObjectTree(settlement.group),[]);
    assert.deepEqual(validateAssets(settlement.assets),[]);
    let meshes=0;settlement.group.traverse(o=>{if(o instanceof Mesh)meshes++;});
    assert.ok(meshes>10&&meshes<100,'Static material batching must keep the authored settlement bounded.');
    assert.ok(settlement.assets.some(a=>a.id==='polyhaven-asphalt-02'&&a.license==='CC0-1.0'));
  }finally{
    settlement?.dispose?.();TextureLoader.prototype.load=previousLoad;
    Object.defineProperty(globalThis,'document',{value:previousDocument,configurable:true,writable:true});
  }
});
