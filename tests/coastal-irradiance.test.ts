import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {BoxGeometry,Color,Group,Mesh,MeshStandardMaterial,Vector3} from 'three';
import {MeshStandardNodeMaterial} from 'three/webgpu';
import {float,positionLocal} from 'three/tsl';
import StandardNodeLibrary from 'three/src/renderers/webgpu/nodes/StandardNodeLibrary.js';
import {CoastalIrradiance} from '../src/atmosphere/irradiance';
import {packTransfer,PROBE_TEXELS,SKY_SUPPORT_WEIGHT,texelIndex,readProbeTransfer,TRANSFER_BYTES,TRANSFER_HEADER,transferHeader} from '../src/atmosphere/irradiance-format';
import {ThinLeafMaterial} from '../src/vegetation/material';
import {roadX} from '../src/world/layout';

const real=()=>new CoastalIrradiance(gunzipSync(readFileSync('public/assets/lighting/coastal-irradiance.bin.gz')));
const up=new Vector3(0,1,0),down=new Vector3(0,-1,0);
const white=new Color(1,1,1),sky=new Vector3(2,2.1,2.35);

test('constant incident fields interpolate independently of world normal, position, or weather',()=>{
  const bytes=new Uint8Array(TRANSFER_HEADER+PROBE_TEXELS*TRANSFER_BYTES);bytes.set(transferHeader());
  for(let i=TRANSFER_HEADER;i<bytes.length;i+=TRANSFER_BYTES){
    bytes[i]=204;
    bytes[i+1]=packTransfer(.10);bytes[i+2]=packTransfer(.20);bytes[i+3]=packTransfer(.30);
  }
  const field=new CoastalIrradiance(bytes);
  try{
    const normal=new Vector3(.66,-.57,.49).normalize();
    for(const w of ['wet','noon'] as const){
      field.setLighting(w,white,1,new Vector3(1,1,1));
      for(const pos of [new Vector3(-102.4,6.24,-129.3),new Vector3(9.2,17.55,143.61)]){
        for(const n of [normal,up,down]){
          const s=field.sampleAt(pos,n);
          assert.ok(Math.abs(s.visibility-.8)<1e-6);assert.equal(s.sceneryWeight,1);
          assert.ok(s.bounceIrradiance.distanceTo(new Vector3(.1,.2,.3))<.007);
        }
      }
    }
    const noDirection=field.sampleAt(new Vector3(-40,5,-30),new Vector3());
    assert.equal(noDirection.visibility,1);assert.equal(noDirection.sceneryWeight,0);assert.equal(noDirection.bounceIrradiance.length(),0);
    const outside=field.sampleAt(new Vector3(600,0,0),up);
    assert.equal(outside.visibility,1);assert.equal(outside.sceneryWeight,0);assert.equal(outside.bounceIrradiance.length(),0);
  }finally{field.dispose();}
});

test('actual shade and material-colored ground return respond to geometry and incident energy',()=>{
  const field=real();
  try{
    field.setLighting('noon',new Color(0xfff6e7),3.8,sky);
    const openLane=new Vector3(roadX(80),3,80);
    const road=field.sampleAt(openLane,up);
    const underRoadsideOak=field.sampleAt(new Vector3(roadX(8)+2.5,3,8),up);
    const inside=field.sampleAt(new Vector3(-54,4,-31),up);
    const tree=field.sampleAt(new Vector3(-74,4,4),up);
    assert.ok(road.visibility>.8&&inside.visibility<.04&&tree.visibility>.05&&tree.visibility<road.visibility-.35);
    assert.ok(underRoadsideOak.visibility>.1&&underRoadsideOak.visibility<road.visibility-.2);
    const dirt=field.sampleAt(new Vector3(-21,4,-40),down);
    const asphalt=field.sampleAt(new Vector3(-34,3,1),down);
    assert.ok(dirt.visibility<.03);
    assert.ok(dirt.bounceIrradiance.x/dirt.bounceIrradiance.z>asphalt.bounceIrradiance.x/asphalt.bounceIrradiance.z*1.45);
    assert.ok(asphalt.bounceIrradiance.length()<1.5,'Road transport uses the asphalt scan, not the white node-material default');
    field.setLighting('night',white,0,new Vector3());
    assert.equal(field.sampleAt(new Vector3(-21,4,-40),down).bounceIrradiance.length(),0);
    assert.equal(field.sampleAt(openLane,up).visibility,road.visibility);
  }finally{field.dispose();}
});

test('binding keeps animated standard materials and the physical leaf model, wind and map references',()=>{
  const field=real(),root=new Group(),geometry=new BoxGeometry();
  const car=new MeshStandardMaterial({color:0x4d777a}),leaf=new ThinLeafMaterial({},.00032,'fan-palm');
  const sourceHead=leaf.setupLightingModel(),wind=positionLocal.add(float(.01));
  leaf.positionNode=wind;root.add(new Mesh(geometry,car),new Mesh(geometry,leaf));
  try{
    field.bind(root);field.bind(root);
    assert.equal((root.children[0] as Mesh).material,car);assert.equal(leaf.positionNode,wind);
    const decorated=leaf.setupLightingModel();
    assert.equal(Object.getPrototypeOf(decorated),Object.getPrototypeOf(sourceHead));
    assert.equal(decorated.direct,sourceHead.direct);assert.equal(decorated.start,sourceHead.start);
    assert.notEqual(decorated.indirect,sourceHead.indirect);
    const standard=new StandardNodeLibrary().fromMaterial(car) as MeshStandardNodeMaterial;
    assert.equal(standard.color,car.color);assert.equal(Object.hasOwn(standard.setupLightingModel(),'indirect'),true);
    const alternate=new ThinLeafMaterial({},.00032,'grass');
    assert.notEqual(alternate.customProgramCacheKey(),leaf.customProgramCacheKey());alternate.dispose();
    assert.throws(()=>readProbeTransfer(new Uint8Array([1,2,3])),/Invalid coastal/);
  }finally{car.dispose();leaf.dispose();geometry.dispose();field.dispose();}
});

test('sunlit first-hit return follows the cloud sheet at each probe across signed normal banks',()=>{
  const bytes=new Uint8Array(TRANSFER_HEADER+PROBE_TEXELS*TRANSFER_BYTES);
  bytes.set(transferHeader());
  const noonOffset=4+3*3;
  for(let offset=TRANSFER_HEADER;offset<bytes.length;offset+=TRANSFER_BYTES){
    bytes.fill(packTransfer(.4),offset+noonOffset,offset+noonOffset+3);
  }
  const field=new CoastalIrradiance(bytes);
  try{
    field.setLighting('noon',white,1,new Vector3(),x=>x<0?.5:1);
    for(const n of [up,down,new Vector3(-1,0,0),new Vector3(0,0,1)]){
      const shade=field.sampleAt(new Vector3(-32,7,14),n);
      const sun=field.sampleAt(new Vector3(20,7,14),n);
      assert.ok(Math.abs(shade.bounceIrradiance.x-.2)<.006);
      assert.ok(Math.abs(sun.bounceIrradiance.x-.4)<.006);
    }
  }finally{field.dispose();}
});


test('BIR2 conditions the three signed lobes before fading, preserving the BIR1 geometry visibility and bounce',()=>{
  const end=TRANSFER_HEADER+PROBE_TEXELS*TRANSFER_BYTES;
  const v1=new Uint8Array(end);v1.set(transferHeader(1));
  for(let t=0;t<PROBE_TEXELS;t++){
    v1[TRANSFER_HEADER+t*TRANSFER_BYTES]=128;
    v1[TRANSFER_HEADER+t*TRANSFER_BYTES+1]=packTransfer(.16);
  }
  const v2=new Uint8Array(end+PROBE_TEXELS);v2.set(v1);v2.set(transferHeader(2));
  // Use asymmetric facet values to distinguish a weighted ratio of sums from
  // an angular average of six pre-divided percentages.
  const ratios=[51,77,204,4,229,153];
  for(let z=0;z<87;z++)for(let face=0;face<6;face++){
    const start=end+texelIndex(0,0,z,face);
    v2.fill(ratios[face],start,start+47*13);
  }
  const current=new CoastalIrradiance(v2),oldAsset=new CoastalIrradiance(v1),legacy=new CoastalIrradiance(v2,false);
  try{
    for(const f of [current,oldAsset,legacy])f.setLighting('overcast',white,1,sky);
    for(const n of [new Vector3(1,1,0),new Vector3(1,-1,0),new Vector3(-1,0,1),down]){
      n.normalize();const vec=n.toArray(),faces=vec.map((v,i)=>2*i+(v<0?1:0));
      const weights=vec.map((v,i)=>v*v*SKY_SUPPORT_WEIGHT[faces[i]]);
      const conditional=weights.reduce((sum,w,i)=>sum+w*ratios[faces[i]]/255,0)/weights.reduce((a,b)=>a+b,0);
      for(const [x,fade]of [[-136.1,0],[-134,.5],[-60,1]]){
        const point=new Vector3(x,5,-50),sample=current.sampleAt(point,n);
        assert.ok(Math.abs(sample.skyVisibility-(1+(conditional-1)*fade))<1e-6);
        for(const control of [oldAsset,legacy]){
          const original=control.sampleAt(point,n);
          assert.equal(original.skyVisibility,original.visibility);
          assert.equal(sample.visibility,original.visibility);
          assert.ok(sample.bounceIrradiance.distanceTo(original.bounceIrradiance)<1e-10);
        }
      }
    }
    assert.throws(()=>new CoastalIrradiance(v2.subarray(0,end)),/Invalid coastal/);
  }finally{for(const f of [current,oldAsset,legacy])f.dispose();}
});

test('a fully unobscured BIR2 sky is unity in every lobe, including the feathered downward hemisphere',()=>{
  const end=TRANSFER_HEADER+PROBE_TEXELS*TRANSFER_BYTES;
  const bytes=new Uint8Array(end+PROBE_TEXELS);bytes.set(transferHeader(2));bytes.fill(255,end);
  const field=new CoastalIrradiance(bytes);
  try{
    field.setLighting('noon',white,1,sky);
    for(const n of [up,down,new Vector3(-.5,-.79,.32)]){
      const sample=field.sampleAt(new Vector3(-55,6,-47),n);
      assert.ok(Math.abs(sample.skyVisibility-1)<1e-8);
      assert.equal(sample.visibility,0);
    }
  }finally{field.dispose();}
});
