import { BufferAttribute, BufferGeometry, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { Fn, positionLocal, positionPrevious } from 'three/tsl';
import scans from '../../assets/tidal-stones.json';
import { materialTexture } from '../materials/textures';
import { staticInstancePreviousPosition } from '../renderer/instance-motion';
import { seededRandom } from '../core/random';
import type { WorldLayout } from '../core/types';

function bytes(value:string) {
  return Uint8Array.from(atob(value),c=>c.charCodeAt(0)).buffer;
}

/** Source normals account for the change of basis into the established shoreline footprints. */
function scannedStone(scan:typeof scans[number]) {
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new BufferAttribute(Float32Array.from(new Int16Array(bytes(scan.position)),v=>v/32767),3));
  geometry.setAttribute('normal',new BufferAttribute(Float32Array.from(new Int16Array(bytes(scan.normal)),v=>v/32767),3));
  geometry.setAttribute('uv',new BufferAttribute(new Uint16Array(bytes(scan.uv)),2,true));
  if(scan.color)geometry.setAttribute('color',new BufferAttribute(Float32Array.from(new Uint8Array(bytes(scan.color)),v=>v/255),3));
  geometry.setIndex(new BufferAttribute(new Uint16Array(bytes(scan.index)),1));
  geometry.computeBoundingSphere();
  return geometry;
}

export function createTidalStones(layout:WorldLayout) {
  const group=new Group(),rng=seededRandom(layout.seed+43);
  group.name='tidal-stones';
  const placements=scans.map(()=>[] as Matrix4[]);
  const scale=new Vector3(),orientation=new Quaternion(),centre=new Vector3(),up=new Vector3(0,1,0);
  for(let i=0;i<210;i++){
    const z=-290+rng()*580,x=layout.shoreX(z)-1-rng()*8;
    if(z>32&&z<87)continue;
    const size=.13+rng()**3*1.1;
    centre.set(x,layout.heightAt(x,z)+size*.16,z);
    scale.set(size*(1.3+rng()),size*(.4+rng()*.5),size);
    orientation.setFromAxisAngle(up,rng()*2*Math.PI);
    // Use the previous pair of pigment draws to choose the scan. This retains
    // the existing centres, rotations and clear harbor entrance.
    const pebble=rng()+rng()<1?0:1;
    const variant=size>.60?2:pebble;
    if(variant===2){
      // The low shelf surrounding the scanned coastal outcrop is already marine
      // sediment. Seat its outer rim beneath the sand and retain the relief in metres.
      const survey=scans[2],factor=scale.x/1.245;
      scale.fromArray(survey.sourceRadii).multiplyScalar(factor);
      centre.y=layout.heightAt(x,z)+(survey.sourceCentre[1]-.39)*factor;
    }
    placements[variant].push(new Matrix4().compose(centre,orientation,scale));
  }
  const assets=scans.map((scan,index)=>{
    const geometry=scannedStone(scan);
    const map=materialTexture(scan.id,'diff'),normalMap=materialTexture(scan.id,'nor_gl');
    const roughnessMap=materialTexture(scan.id,'rough');
    // These UVs have the original glTF orientation and no explicit tangents.
    map.flipY=normalMap.flipY=roughnessMap.flipY=false;
    const material=new MeshStandardNodeMaterial({map,normalMap,roughnessMap,roughness:1,metalness:0,vertexColors:!!scan.color});
    material.normalScale.y=-1;
    material.name='intertidal-'+scan.id;
    material.positionNode=Fn(()=>{
      const base=positionLocal.toVar();
      positionPrevious.assign(staticInstancePreviousPosition(base));
      return base;
    })();
    const transforms=placements[index],stones=new InstancedMesh(geometry,material,transforms.length);
    stones.name='Tidal stone '+scan.id;
    transforms.forEach((m,i)=>stones.setMatrixAt(i,m));
    stones.castShadow=stones.receiveShadow=true;stones.computeBoundingSphere();group.add(stones);
    return {id:scan.id,kind:'props',source:scan.source,license:scan.license,version:'Photogrammetry, registered PBR, 1k',seed:layout.seed+43,count:transforms.length};
  });
  return {group,assets};
}
