import { createHash } from 'node:crypto';
import { type BufferGeometry, type Group } from 'three';
import type { WorldLayout } from '../src/core/types';
import { BANK_BED, bedWeight, setBankStolonCover } from '../src/world/bank-bed';
import { bankGround } from '../src/world/bank-ground';

/** Area-average the same supporting triangles and pigment weights used by the street. */
export function makeBankBounce(layout:WorldLayout,tiles:BufferGeometry[],plants:Group) {
  setBankStolonCover(layout,tiles,plants);
  const bounds={left:BANK_BED.west,right:BANK_BED.east,near:BANK_BED.south,far:BANK_BED.north};
  const geometryHash=createHash('sha256'),coverageHash=createHash('sha256');
  const affected=tiles.filter(tile=>{
    const b=tile.boundingBox!;
    return b.max.x>=bounds.left && b.min.x<=bounds.right && b.max.z>=bounds.near && b.min.z<=bounds.far;
  });
  for(const tile of affected){
    const arrays=[tile.getAttribute('position').array,tile.getIndex()!.array,tile.getAttribute('bankStolonCover').array];
    for(const [index,array] of arrays.entries()){
      const bytes=new Uint8Array(array.buffer,array.byteOffset,array.byteLength);
      (index===2?coverageHash:geometryHash).update(bytes);
    }
  }
  const heightAt=bankGround(affected,bounds),coverAt=bankGround(affected,bounds,'bankStolonCover');
  const noChange={turf:0,heightDelta:0};
  const samples=4,voxelSize=1.25;
  const voxelHash=createHash('sha256');
  const summary={alteredVoxels:0,meanTurfWeight:0,maxTurfWeight:0,maximumAbsHeightChangeM:0};
  const provenance={
    scope:BANK_BED,sourcePigment:'grass_004_diff_1k.jpg',turfBlend:.86,samplesPerVoxel:samples*samples,
    geometrySha256:geometryHash.digest('hex'),coverageSha256:coverageHash.digest('hex'),
    integration:'Area-averaged barycentric interpolation of the actual terrain height and planted-stolon material weight at 4 x 4 subcells per 1.25 m voxel. Grass below voxel scale enters through ground reflectance.',
    summary,voxelInputSha256:'',
  };
  function sample(x:number,z:number){
    const half=voxelSize/2;
    if(x+half<=bounds.left||x-half>=bounds.right||z+half<=bounds.near||z-half>=bounds.far)return noChange;
    let turf=0,heightDelta=0;
    for(let j=0;j<samples;j++)for(let i=0;i<samples;i++){
      const xx=x+((i+.5)/samples-.5)*voxelSize,zz=z+((j+.5)/samples-.5)*voxelSize;
      const weight=bedWeight(layout,xx,zz);
      if(weight===0)continue;
      const y=heightAt(xx,zz),c=coverAt(xx,zz);
      if(!Number.isFinite(y+c))throw Error('Baked bank input is missing a rendered terrain face');
      turf+=.86*c;
      // Retain the old analytic grade outside the treatment. Fade its small
      // tessellation difference out at the same protected infrastructure edges.
      heightDelta+=Math.min(1,weight/.05)*(y-layout.heightAt(xx,zz));
    }
    turf/=samples*samples;heightDelta/=samples*samples;
    if(turf>0 || heightDelta!==0){
      const bytes=Buffer.allocUnsafe(32);
      [x,z,turf,heightDelta].forEach((v,i)=>bytes.writeDoubleLE(v,i*8));
      voxelHash.update(bytes);
      summary.alteredVoxels++;summary.meanTurfWeight+=turf;
      summary.maximumAbsHeightChangeM=Math.max(summary.maximumAbsHeightChangeM,Math.abs(heightDelta));
      summary.maxTurfWeight=Math.max(summary.maxTurfWeight,turf);
    }
    return {turf,heightDelta};
  }
  function finish(){
    if(!summary.alteredVoxels || !summary.maxTurfWeight)throw Error('No rooted bank material reached the diffuse bake');
    summary.meanTurfWeight/=summary.alteredVoxels;
    provenance.voxelInputSha256=voxelHash.digest('hex');
    return provenance;
  }
  return {sample,finish};
}
