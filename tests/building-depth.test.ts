import assert from 'node:assert/strict';
import test from 'node:test';
import { createCanvas } from '@napi-rs/canvas';
import { Group, Mesh, Raycaster, Vector3 } from 'three';
import { createCoastalHinterland } from '../src/world/backcountry';
import { createHarbor } from '../src/world/harbor';
import { layout } from '../src/world/layout';
import { createOuterWaterfront } from '../src/world/outer-waterfront';

const up=new Vector3(0,1,0);
function inwardRay(group:Group,base:Vector3,yaw:number,local:Vector3,maxDistance:number){
  group.updateMatrixWorld(true);
  const origin=local.clone().applyAxisAngle(up,yaw).add(base);
  const direction=new Vector3(0,0,-1).applyAxisAngle(up,yaw);
  return new Raycaster(origin,direction,0,maxDistance).intersectObject(group)
    .map(hit=>({name:(hit.object as Mesh).name,distance:hit.distance}));
}

test('channel-facing harbor windows replace masonry and projecting floor plates occupy their own courses',()=>{
  const harbor=createHarbor(layout),base=new Vector3(147,Math.max(0,layout.heightAt(147,-254)),-254);
  for(const [y,material] of [[2.54,'harbor-window-bands'],[3.26,'harbor-painted-masonry'],[1.81,'bridge-concrete']] as const){
    const hits=inwardRay(harbor,base,0,new Vector3(.37,y,4.5),1.5);
    assert.deepEqual(hits.map(hit=>hit.name),[material]);
  }
});

test('town houses have single glazing surfaces and the outer apartments retain three-dimensional balconies',()=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>createCanvas(512,512)}});
  try{
    const town=createCoastalHinterland(layout).group;
    const house=new Vector3(-280,layout.heightAt(-280,-104)-.18,-104);
    assert.deepEqual(inwardRay(town,house,-.3,new Vector3(.21,2.24,6.5),1.6).map(hit=>hit.name),['outlying-shaded-openings']);
    assert.deepEqual(inwardRay(town,house,-.3,new Vector3(1.24,2.24,6.5),1.6).map(hit=>hit.name),['coastal-stucco-3']);

    const coast=createOuterWaterfront(layout).group;
    const b=new Vector3(89,layout.heightAt(89,-761)-.25,-761),yaw=-.14;
    const [rail,door,...others]=inwardRay(coast,b,yaw,new Vector3(4.3,4.08,8.8),5);
    assert.equal(rail.name,'outer-key-glazed-railings');assert.equal(door.name,'outer-key-apartment-facade-0');
    assert.ok(door.distance-rail.distance>2.50,'An actual recessed wall leaves a deep balcony behind its guard.');
    assert.deepEqual(others,[]);
    const pier=inwardRay(coast,b,yaw,new Vector3(.32,4.08,8.8),5);
    assert.deepEqual(pier.map(hit=>hit.name),['outer-key-apartment-facade-0']);
    assert.ok(Math.abs(pier[0].distance-2.3)<.001,'Masonry beside the recess remains flush with the street elevation.');
    const cornice=inwardRay(coast,b,yaw,new Vector3(.32,.54+7*3.08-.065,8.8),4);
    assert.deepEqual(cornice.map(hit=>hit.name),['outer-key-limestone']);
    // Look upward at the lower surfaces from either side of the wall line.
    // Under the cantilevers lies real stone; inside the building the geometry
    // must terminate at the wall, even when a quantized far-depth bin spans it.
    function soffitAt(x:number,y:number,z:number) {
      const origin=new Vector3(x,y,z).applyAxisAngle(up,yaw).add(b);
      return new Raycaster(origin,up,0,.20).intersectObject(coast).map(hit=>hit.object.name);
    }
    const roofUnderside=.54+7*3.08-.12, balconyUnderside=.54+3.08-.085;
    assert.deepEqual(soffitAt(.32,roofUnderside-.1,6.35),[]);
    assert.deepEqual(soffitAt(.32,roofUnderside-.1,6.65),['outer-key-limestone']);
    assert.deepEqual(soffitAt(4.3,balconyUnderside-.1,6.35),[]);
    assert.deepEqual(soffitAt(4.3,balconyUnderside-.1,6.80),['outer-key-limestone']);
  }finally{
    if(previous)Object.defineProperty(globalThis,'document',previous);else Reflect.deleteProperty(globalThis,'document');
  }
});
