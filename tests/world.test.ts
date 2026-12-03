import test from 'node:test';
import type { Intersection } from 'three';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Box3, DataTexture, DoubleSide, Mesh, MeshStandardMaterial, NoColorSpace, Raycaster, SRGBColorSpace, Texture, TextureLoader, Vector3 } from 'three';
import { layout } from '../src/world/layout';
import { createTrafficRoute } from '../src/world/traffic-route';
import { createVehicles } from '../src/world/vehicles';
import { prepareVehicleAsset, vehicleAssetStatus } from '../src/world/vehicle-asset';
import { createSettlement } from '../src/world/settlement';
import { forecourtFilletEdge } from '../src/world/pavement';
import { prepareTreeAsset, instantiateTreeAsset, treeAssetRecord, TREE_LEAF_ALPHA_CUTOFF } from '../src/vegetation/licensed-tree';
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
      // Include the licensed coupe's mirrors and the longer front overhang around the curved pavement.
      assert.ok(Math.hypot(p.position.distanceTo(center)+1.288,2.569)<8.85,'The complete coupe footprint must fit on the actual paved bulb.');
      assert.ok(p.speed<=2.8,'Traffic must reduce speed before the tight turn.');
      assert.ok(p.speed*p.speed*Math.abs(p.curvature)<1.3,'Turn lateral acceleration must stay below 1.3m/s².');
    }
    assert.ok(layout.isReserved(p.position.x,p.position.z),'Traffic centre must remain excluded from plant placement.');
  }
  assert.ok(turnSamples>30,'The test must exercise both turnarounds.');
});

test('licensed hero has credible physical dimensions, rotating wheels, and a cabin camera that clears its real geometry', async () => {
  const previousDocument = globalThis.document;
  // Read the checked-in model, geometry buffer and decoded source texture pixels. No geometry or image is mocked.
  Object.defineProperty(globalThis,'document',{value:{createElement:(name:string)=>{assert.equal(name,'canvas');return createCanvas(512,512);}},configurable:true,writable:true});
  const assetRoot=new URL('../public/assets/vehicles/carconcept/',import.meta.url);
  const manifest=JSON.parse(await readFile(new URL('asset-manifest.json',assetRoot),'utf8'));
  for(const entry of manifest.files){
    const bytes=await readFile(new URL(entry.path,assetRoot));
    assert.equal(bytes.byteLength,entry.bytes,entry.path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256,entry.path);
  }
  const json=await readFile(new URL('CarConcept.gltf',assetRoot),'utf8');
  const parsed=JSON.parse(json);
  assert.ok(parsed.images.every((image:{uri:string})=>!manifest.excludedTrademarkFiles.includes(image.uri)));
  assert.ok(!parsed.extensionsUsed.includes('KHR_materials_variants'),'Only the chosen material set should ship.');
  const prepared=await prepareVehicleAsset({
    gltf:json,
    loadBuffer:async uri=>{const bytes=await readFile(new URL(uri,assetRoot));return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;},
    loadTexture:async uri=>{
      const image=await loadImage(await readFile(new URL(uri,assetRoot))),canvas=createCanvas(image.width,image.height),context=canvas.getContext('2d');
      context.drawImage(image,0,0);const pixels=context.getImageData(0,0,image.width,image.height).data;
      return new DataTexture(new Uint8Array(pixels),image.width,image.height);
    },
  });
  assert.equal(prepared.state,'ready',prepared.error);
  assert.equal(prepared.triangles,213347);
  const vehicles=createVehicles(layout);
  try{
    vehicles.update({time:42,delta:0,weather:'noon',wind:1,wetness:0,sunDirection:new Vector3(1,1,1)});
    vehicles.group.updateMatrixWorld(true);
    const cameraPose=vehicles.getCabinPose(42),hero=vehicles.hero;
    assert.ok(hero.name.includes('licensed-hero'),'Asset preparation must result in the imported hero, not a silent fallback.');
    assert.equal(vehicleAssetStatus().state,'ready');
    const chase=vehicles.getChasePose(42),heroPose=vehicles.getHeroPose(42);
    assert.ok(Math.abs(heroPose.position.z)<10,'The comparison chase view must be on the main road.');
    assert.ok(Math.cos(heroPose.heading)<-.99,'The hero must face down the road in the driving comparison.');
    const forward=new Vector3(Math.sin(heroPose.heading),0,Math.cos(heroPose.heading));
    assert.ok(chase.position.clone().sub(heroPose.position).dot(forward)<-6,'Chase camera must remain behind the actual moving hero.');
    assert.ok(chase.position.y-heroPose.position.y>1.8&&chase.position.y-heroPose.position.y<3,'Chase eye height must be physically plausible.');
    assert.ok(chase.target.clone().sub(heroPose.position).dot(forward)>2,'Chase target must look ahead along actual travel.');
    assert.ok(chase.fov>=45&&chase.fov<=65,'Chase lens must avoid exaggerated wide-angle perspective.');
    const camera=hero.worldToLocal(cameraPose.position.clone()),target=hero.worldToLocal(cameraPose.target.clone());
    hero.position.set(0,0,0);hero.rotation.set(0,0,0);hero.updateMatrixWorld(true);
    const bounds=new Box3().setFromObject(hero,true),size=bounds.getSize(new Vector3());
    assert.ok(size.z>=4.5&&size.z<=5.0,`Sedan length ${size.z}m is out of specification.`);
    assert.ok(size.x>=2.4&&size.x<=2.65,`Concept coupe width including mirrors ${size.x}m changed.`);
    assert.ok(size.y>=1.2&&size.y<=1.35,`Low coupe height ${size.y}m changed.`);
    assert.ok(bounds.min.y>=-.001&&bounds.min.y<.002,'Tire geometry must contact the vehicle floor plane.');
    const wheels=hero.children.filter(o=>o.name.startsWith('wheel-steer-'));
    assert.equal(wheels.length,4);
    for(const wheel of wheels){
      const box=new Box3().setFromObject(wheel,true);
      assert.ok(box.min.y>=-.002&&box.min.y<.003,'Each actual tire must meet the contact plane.');
      assert.ok(wheel.children.some(child=>child.name.startsWith('wheel-roll-')));
    }
    const roll=hero.getObjectByName('wheel-roll-WheelFrontL')!,before=roll.rotation.x;
    vehicles.update({time:42.1,delta:.1,weather:'noon',wind:1,wetness:0,sunDirection:new Vector3(1,1,1)});
    assert.ok(roll.rotation.x-before>1.6&&roll.rotation.x-before<1.9,'Imported rolling pivot must advance by distance/tire radius.');
    // Restore the actual comparison geometry for the following local camera intersections.
    vehicles.update({time:42,delta:0,weather:'noon',wind:1,wetness:0,sunDirection:new Vector3(1,1,1)});
    hero.position.set(0,0,0);hero.rotation.set(0,0,0);hero.updateMatrixWorld(true);
    assert.deepEqual(validateObjectTree(vehicles.group),[]);
    assert.deepEqual(validateAssets(vehicles.assets),[]);
    assert.ok(vehicles.assets.some(a=>a.id==='carconcept-ccby40'&&a.license==='CC-BY-4.0'));
    const sourceMaterials=new Map<string,MeshStandardMaterial>();
    hero.traverse(o=>{if(o instanceof Mesh){for(const m of(Array.isArray(o.material)?o.material:[o.material]))if(m instanceof MeshStandardMaterial)sourceMaterials.set(m.name,m);}});
    const aoMaterials=[...sourceMaterials.values()].filter(material=>material.aoMap?.name==='Occlusion.jpg');
    const sourceAO=parsed.materials.filter((m:{occlusionTexture?:unknown})=>m.occlusionTexture);
    assert.deepEqual(aoMaterials.map(m=>m.aoMapIntensity).sort(),sourceAO.map((m:{occlusionTexture:{strength:number}})=>m.occlusionTexture.strength).sort());
    assert.equal(new Set(aoMaterials.map(m=>m.aoMap)).size,1,'The nineteen UV1 assignments must share one immutable AO texture.');
    assert.equal(aoMaterials[0].aoMap!.channel,1);
    assert.equal(aoMaterials[0].aoMap!.colorSpace,NoColorSpace);
    const aoImage=aoMaterials[0].aoMap!.image as {width:number;height:number};
    assert.deepEqual([aoImage.width,aoImage.height],[2048,2048]);
    const dashboard=sourceMaterials.get('carconcept-Dashboard')!.emissiveMap!;
    assert.equal(dashboard.colorSpace,SRGBColorSpace);
    assert.equal(dashboard.name,'BIOTA coupe dashboard emissive');
    const dashPixels=(dashboard.image as HTMLCanvasElement).getContext('2d')!;
    const highwayDisplay=dashPixels.getImageData(420,38,356,158).data;
    const originalImage=await loadImage(await readFile(new URL('Dash_E.jpg',assetRoot)));
    const originalCanvas=createCanvas(1024,256),originalPixels=originalCanvas.getContext('2d');
    originalPixels.drawImage(originalImage,0,0);
    for(const [left,top,width,height] of [[0,0,420,256],[776,0,248,256],[420,0,356,38],[420,196,356,60]]){
      assert.deepEqual(dashPixels.getImageData(left,top,width,height).data,
        originalPixels.getImageData(left,top,width,height).data,'Other instruments retain original texels.');
    }
    assert.notDeepEqual(highwayDisplay,originalPixels.getImageData(420,38,356,158).data);
    const unchangedVersion=dashboard.version;
    vehicles.update({time:42,delta:0,weather:'noon',wind:1,wetness:0,sunDirection:new Vector3(1,1,1)});
    assert.equal(dashboard.version,unchangedVersion,'An unchanged reading must not upload its texture.');
    const bendTime=Array.from({length:121},(_,time)=>time).find(time=>vehicles.getHeroPose(time).speed<3)!;
    assert.ok(Number.isFinite(bendTime));
    vehicles.update({time:bendTime,delta:0,weather:'noon',wind:1,wetness:0,sunDirection:new Vector3(1,1,1)});
    assert.equal(dashboard.version,unchangedVersion+1);
    assert.notDeepEqual(dashPixels.getImageData(420,38,356,158).data,highwayDisplay);
    vehicles.update({time:42,delta:0,weather:'noon',wind:1,wetness:0,sunDirection:new Vector3(1,1,1)});
    assert.deepEqual(dashPixels.getImageData(420,38,356,158).data,highwayDisplay,'A replay seek must restore the display.');
    hero.position.set(0,0,0);hero.rotation.set(0,0,0);hero.updateMatrixWorld(true);
    assert.equal(sourceMaterials.get('carconcept-Paint 1 Carmine')!.normalMap!.colorSpace,NoColorSpace);
    for(const name of['carconcept-Hardware','carconcept-Mirror','carconcept-Brake','carconcept-Rim1','carconcept-Rim2']){
      const material=sourceMaterials.get(name)!;
      assert.equal(material.emissiveMap,null,'Removing the logo atlas must not leave its emission attached.');
      assert.equal(material.emissive.getHex(),0,'Former logo surfaces must not glow as blank rectangles.');
    }
    // Two-sided ray tests see nearby surfaces from either side, catching a lens placed inside a headrest.
    hero.traverse(o=>{if(o instanceof Mesh){if(Array.isArray(o.material))o.material.forEach(m=>{m.side=DoubleSide;});else o.material.side=DoubleSide;}});
    const firstHit=(direction:Vector3)=>new Raycaster(camera,direction.normalize(),0,5).intersectObject(hero,true)[0];
    const up=firstHit(new Vector3(0,1,0)),rear=firstHit(new Vector3(0,0,-1)),front=firstHit(target.clone().sub(camera));
    assert.ok(up&&up.distance>.12,'Imported cabin lens must clear the headliner by at least twelve centimetres.');
    assert.ok(rear&&rear.distance>.25,'Imported cabin lens must be forward of the rear-seat headrest.');
    assert.ok(front&&front.distance>1.4,'Forward sight must not start inside the mannequin, upholstery or dashboard.');
    assert.equal((front.object as Mesh).material instanceof Array,false);
    assert.equal(((front.object as Mesh).material as {name:string}).name,'carconcept-Glass','The forward sight should first leave the cabin through its windshield.');
    assert.equal(((front.object as Mesh).material as {userData:Record<string,unknown>}).userData.laminatedWindshield,true);
    assert.equal(front.object.name,'BodyWindshield');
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
    // From behind the marina each window looks into the building through a cut in both the wall and its lap siding.
    for(const z of [49.37,55.37,61.37]){
      const hits:Intersection[]=new Raycaster(new Vector3(-10,4.64,z),new Vector3(1,0,0),0,2.2).intersectObject(settlement.group);
      assert.deepEqual(hits.map(hit=>hit.object.name),['marina-window-glass']);
    }
    const adjacentWall=new Raycaster(new Vector3(-10,4.64,51.0),new Vector3(1,0,0),0,2.2).intersectObject(settlement.group);
    assert.ok(adjacentWall.some(hit=>hit.object.name==='tidehouse-exposed-clapboard'));
    const transition=settlement.group.getObjectByName('graded-gravel-pavement-transition') as Mesh;
    assert.ok(transition,'The paved edge needs its graded transition.');
    const colors=transition.geometry.getAttribute('color');
    assert.equal(colors.itemSize,4,'Static batching must preserve the edge opacity channel.');
    assert.ok(Array.from({length:colors.count},(_,i)=>colors.getW(i)).some(alpha=>alpha===0),'The gravel must fade into the terrain instead of forming a flat slab.');
    const corners=settlement.group.getObjectByName('forecourt-corner-asphalt') as Mesh;
    assert.ok(corners,'Both forecourt ends need a real curved junction.');
    for(const z of[-57.8,-56,-54.2,10.2,12,13.8]){
      const edge=forecourtFilletEdge(layout,z)!;
      const x=(edge.outerX+edge.innerX)/2;
      const hit=new Raycaster(new Vector3(x,8,z),new Vector3(0,-1,0),0,10).intersectObject(corners)[0];
      assert.ok(hit,`The actual fillet mesh must cover its shared footprint at z=${z}.`);
      assert.ok(Math.abs(hit.point.y-(2.69-.014*edge.u))<1e-5,'The corner must grade continuously into the road.');
      const thickness=hit.point.y-layout.heightAt(x,z);
      assert.ok(thickness>.025&&thickness<.041,'The paved corner must remain grounded with credible asphalt thickness.');
      assert.ok(hit.face!.normal.y>.99,'The top of the paved junction must face upward.');
    }
  }finally{
    settlement?.dispose?.();TextureLoader.prototype.load=previousLoad;
    Object.defineProperty(globalThis,'document',{value:previousDocument,configurable:true,writable:true});
  }
});

test('licensed coastal tree stays within its triangle budget and preserves physical scale and leaf alpha', async () => {
  const root=new URL('../public/assets/vegetation/island_tree_02/',import.meta.url);
  const manifest=JSON.parse(await readFile(new URL('asset-manifest.json',root),'utf8'));
  for(const entry of manifest.files){
    const bytes=await readFile(new URL(entry.path,root));
    assert.equal(bytes.byteLength,entry.bytes,entry.path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256,entry.path);
  }
  const prepared=await prepareTreeAsset({
    gltf:await readFile(new URL('island_tree_02_lod2.gltf',root),'utf8'),
    loadBuffer:async uri=>{const bytes=await readFile(new URL(uri,root));return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;},
    loadTexture:async uri=>{
      const image=await loadImage(await readFile(new URL(uri,root))),canvas=createCanvas(image.width,image.height),context=canvas.getContext('2d');
      context.drawImage(image,0,0);return new DataTexture(new Uint8Array(context.getImageData(0,0,image.width,image.height).data),image.width,image.height);
    },
  });
  assert.equal(prepared.state,'ready',prepared.error);assert.equal(prepared.triangles,95000);
  const group=instantiateTreeAsset()!;
  assert.equal(group.children.length,3);assert.deepEqual(validateObjectTree(group),[]);
  assert.deepEqual(validateAssets([treeAssetRecord(1)]),[]);
  group.updateMatrixWorld(true);const bounds=new Box3().setFromObject(group,true),size=bounds.getSize(new Vector3());
  assert.ok(Math.abs(bounds.min.y)<1e-6,'The tree must root on Y=0.');
  assert.ok(size.x>4&&size.x<4.2&&size.y>3.3&&size.y<3.5&&size.z>4&&size.z<4.2,'Use isolated metre bounds, not catalog dimensions containing both source LODs.');
  const leaf=group.getObjectByName('licensed-tree-leaves') as Mesh,material=leaf.material as MeshStandardMaterial;
  assert.equal(material.alphaTest,TREE_LEAF_ALPHA_CUTOFF);assert.equal(material.transparent,false);assert.equal(material.depthWrite,true);
  assert.equal(material.map!.colorSpace,SRGBColorSpace);assert.equal(material.normalMap!.colorSpace,NoColorSpace);
  const pixels=(material.map!.image as {data:Uint8Array}).data;
  let covered=0,empty=0,partial=0;
  for(let i=3;i<pixels.length;i+=4){if(pixels[i]===0)empty++;else if(pixels[i]===255)covered++;else partial++;}
  assert.ok(covered>1000&&empty>1000&&partial>100,'The packed leaf map must retain opaque, empty and edge-coverage pixels.');
  const branch=group.getObjectByName('licensed-tree-branches') as Mesh,branchMaterial=branch.material as MeshStandardMaterial;
  assert.equal(branchMaterial.map!.repeat.x,15);assert.ok(Math.abs(branchMaterial.map!.repeat.y-3.4)<1e-5,'Authored branch UV texture scale must survive import.');
});
