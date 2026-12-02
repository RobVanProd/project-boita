import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { Group, MeshStandardMaterial } from 'three';
import response from '../assets/surface-response.json';
import yard from '../assets/service-yard.json';
import binder from '../assets/service-yard-binder.json';
import paint from '../assets/service-yard-paint.json';
import { PNG } from 'pngjs';
import { loadYardBounce } from '../scripts/yard-bounce';
import { mapTimberMembers } from '../src/world/timber-material';
import { box } from '../src/world/geometry';

const root=new URL('../',import.meta.url);
async function pixels(file:string) {
  const im=await loadImage(await readFile(new URL(file,root)));
  const ctx=createCanvas(im.width,im.height).getContext('2d');
  ctx.drawImage(im,0,0);
  return {data:ctx.getImageData(0,0,im.width,im.height).data,width:im.width};
}

test('packed surface response retains registered normal XY and measured roughness, including the coarse 30 m footprint',async()=>{
  for(const record of response){
    const bytes=await readFile(new URL(record.path,root));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),record.sha256);
    const size=record.sourceWidth===2048?'2k':'1k';
    const [packed,normal,rough]=await Promise.all([pixels(record.path),
      pixels('public/assets/pbr/'+record.asset+'_nor_gl_'+size+'.jpg'),
      pixels('public/assets/pbr/'+record.asset+'_rough_'+size+'.jpg')]);
    assert.equal(packed.width,record.width);assert.equal(normal.width,record.sourceWidth);
    const hasHeight = ['brown_mud_leaves_01','forest_leaves_02'].includes(record.asset);
    const height = hasHeight ? await pixels('public/assets/pbr/'+record.asset+'_disp_'+size+'.jpg') : null;
    const block=record.sourceWidth/record.width;
    const errors:number[]=[],roughness:number[]=[];
    for(let y=9;y<packed.width;y+=29)for(let x=13;x<packed.width;x+=31){
      const offsets=[0,0,0],t=(y*packed.width+x)*4;
      for(let j=0;j<block;j++)for(let i=0;i<block;i++){
        const s=((y*block+j)*normal.width+x*block+i)*4;
        offsets[0]+=normal.data[s];offsets[1]+=normal.data[s+1];offsets[2]+=rough.data[s];
      }
      // Independent JPEG decoders and canvas' alpha rounding may differ by a byte.
      if(height){
        const encoded=128+Math.floor(height.data[t]/2);
        assert.ok(Math.abs(packed.data[t+3]-encoded)<=1,record.asset+' relief channel is unregistered');
      }
      if(record.asset==='grass_004'){
        assert.ok(Math.abs(packed.data[t+3]-normal.data[(y*normal.width+x)*4+2])<=1,'Turf variance requires the original, unnormalized normal Z.');
      }
      for(let c=0;c<3;c++)errors.push(Math.abs(packed.data[t+c]-offsets[c]/(block*block)));
      roughness.push(packed.data[t+2]);
    }
    errors.sort((a,b)=>a-b);roughness.sort((a,b)=>a-b);
    assert.ok(errors[Math.floor(errors.length*.99)]<3,`${record.asset}: source channel mismatch`);
    assert.ok(roughness.at(-1)!-roughness[0]>1,`${record.asset}: uniform roughness`);
  }
});

test('timber grain runs along the local member at true scan scale after a world rotation',()=>{
  const root=new Group(),wood=new MeshStandardMaterial(),treated=new MeshStandardMaterial();
  const timber=box(root,[.19,.07,3.75],[21,1,30],wood,.012);timber.rotation.y=.74;
  mapTimberMembers(root,wood,treated,812);
  const attr=timber.geometry.attributes,pos=attr.position;
  const top=Array.from({length:pos.count},(_,i)=>i).filter(i=>attr.normal.getY(i)>.999);
  const near=top.reduce((i,j)=>pos.getZ(i)<pos.getZ(j)?i:j),far=top.reduce((i,j)=>pos.getZ(i)>pos.getZ(j)?i:j);
  assert.ok(Math.abs((attr.uv.getY(far)-attr.uv.getY(near))*1.5-(pos.getZ(far)-pos.getZ(near)))<1e-5);
  const us=top.map(i=>attr.uv.getX(i));
  assert.equal(Math.floor(Math.min(...us)*5),Math.floor(Math.max(...us)*5),'A physical board should sample one scanned plank.');
  assert.ok(attr.color.count===pos.count);
});

test('workshop floor materials register swept vehicle approaches and gravel behind wheel stops in metres',async()=>{
  const [albedoBytes,responseBytes]=await Promise.all([yard.albedo,yard.response].map(async record=>{
    const bytes=await readFile(new URL(record.path,root));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),record.sha256);
    return bytes;
  }));
  const packed=PNG.sync.read(responseBytes),albedo=await loadImage(albedoBytes);
  const [x0,z0,x1,z1]=yard.boundsXZ,scale=yard.pixelsPerMetre;
  assert.deepEqual([packed.width,packed.height],[(x1-x0)*scale,(z1-z0)*scale]);
  assert.deepEqual([albedo.width,albedo.height],[packed.width,packed.height]);
  function mean(x:number,z:number,channel:number) {
    const cx=Math.floor((x-x0)*scale),cy=Math.floor((z1-z)*scale);
    let sum=0;
    for(let y=cy-6;y<cy+6;y++)for(let i=cx-6;i<cx+6;i++)sum+=packed.data[4*(y*packed.width+i)+channel];
    return sum/(144*255);
  }
  for(const [x,z] of [[-61,-34],[-46,-26.5],[-46,-31.6],[-50,-46]]){
    assert.ok(mean(x,z,3)*2-1<.12,'An active aisle or service door has been filled with loose gravel');
  }
  for(const [x,z] of [[-67.9,-34],[-69,-51]]){
    assert.ok(mean(x,z,3)*2-1>.60,'The protected border or wheel stop has lost its mineral surface');
  }
  const mixed=mean(-68.7,7,3)*2-1;
  assert.ok(mixed>.25 && mixed<.75,'The ravelled northern edge retains both binder and deposited aggregate');
  // Individual segments of the west margin expose the old pavement. The same
  // strip must also contain detached stone; an uninterrupted border fails.
  const west=Array.from({length:61},(_,i)=>mean(-69,-52+i,3)*2-1);
  assert.ok(west.filter(value=>value<.15).length>=8 && west.filter(value=>value>.42).length>=8);
  for(const entry of Object.values(yard.edge)){
    const bytes=await readFile(new URL(entry.path,root)),image=await loadImage(bytes);
    assert.deepEqual([image.width,image.height],[512,512]);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);
  }
  assert.ok(mean(-61,-34,2)-mean(-62,-34,2)>.02,'Repeated tire contact should polish the binder');
});

test('the probe baker samples distinct measured pavement and gravel pigment under the same workshop light',async()=>{
  const yardAt=await loadYardBounce();
  const bay=yardAt(-46,-26.5),gravel=yardAt(-68.7,7);
  const shell=yardAt(-67.5,-47.63);
  assert.ok(gravel[0]>bay[0]*1.5 && gravel[0]-gravel[2]<.09,'The exposed driveway aggregate has the measured low chroma');
  assert.ok(shell[0]-shell[2]>gravel[0]-gravel[2]+.06,'The protected wheel stop retains a warmer shell pocket');
  assert.deepEqual(yardAt(-45.99,-26.45),bay,'The sample footprint is one square metre');
});

test('all 18 parking dividers follow the ground and integrate the same worn pigment for bounce',async()=>{
  const bytes=await readFile(new URL('public/assets/site-surfaces/service-yard-paint.png',root));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),paint.maskSha256);
  const im=PNG.sync.read(bytes),[x0,z0,x1,z1]=paint.boundsXZ;
  assert.deepEqual([im.width,im.height],paint.dimensions);
  const dx=(x1-x0)/im.width,dz=(z1-z0)/im.height;
  const sums=new Array<number>(paint.centersZ.length).fill(0);
  for(let y=0;y<im.height;y++){
    const z=z1-(y+.5)*dz;
    const i=paint.centersZ.findIndex(c=>Math.abs(c-z)<.07);
    for(let x=0;x<im.width;x++){
      const v=im.data[(y*im.width+x)*4]/255;
      if(!v)continue;
      assert.ok(i>=0,'Pigment escaped a registered dividing line');
      const cx=x0+(x+.5)*dx;
      assert.ok(cx>=-67.39 && cx<=-62.13,'Pigment escaped a bay end');
      sums[i]+=v*dx*dz;
    }
  }
  assert.equal(sums.length,18);
  for(const area of sums)assert.ok(area>.15 && area<.445);
  const total=sums.reduce((a,b)=>a+b,0);
  const bake=Object.values(paint.areaPerSquareMetre).reduce((a,b)=>a+b,0);
  assert.ok(Math.abs(total-bake)<.00002);
});


test('the fine binder restores measured aggregate contrast and unit mean energy',async()=>{
  const atlas=response.find(r=>r.asset==='asphalt_02')!;
  const bytes=await readFile(new URL(atlas.path,root));
  const {data}=PNG.sync.read(bytes);
  let sum=0,sumSq=0;
  for(let i=3;i<data.length;i+=4){
    const reflectance=(data[i]-binder.alphaZero)*binder.linearGain/binder.alphaSteps;
    sum+=reflectance;sumSq+=reflectance*reflectance;
  }
  const n=data.length/4,mean=sum/n,rms=Math.sqrt(sumSq/n-mean*mean);
  assert.ok(Math.abs(mean-1)<.00001);
  assert.ok(Math.abs(rms-binder.sourceRmsGrain)<.001);
  assert.equal(createHash('sha256').update(await readFile(new URL(binder.source,root))).digest('hex'),binder.sourceSha256);
});
