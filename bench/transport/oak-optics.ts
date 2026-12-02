import {stationSprigGuides} from '../../src/vegetation/station-oak-foliage';
import {enableLeafBackside} from './leaf-sky';
import type {CoastalIrradiance} from '../../src/atmosphere/irradiance';
import {BufferAttribute,BufferGeometry,Color,Float32BufferAttribute,InstancedMesh,Matrix4,MeshPhysicalMaterial,Scene,SRGBColorSpace,TextureLoader,Vector3} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {texture,vec4} from 'three/tsl';
import {coverageMap} from '../../src/vegetation/detailed-trees';
import {PlantGeometry} from '../../src/vegetation/geometry';
import {ThinLeafMaterial} from '../../src/vegetation/material';
import {seededRandom} from '../../src/core/random';
import {VERGE_OAK} from '../../src/world/layout';

// Extents and petiole attachment points in the existing 1024² CC0 scan.
// The other four leaves reach the image edge or have an unusually long petiole.
const BLADES = [[167,19,347,401,282],[709,19,837,423,771],[368,31,496,370,422],[528,49,666,371,611]] as const;
const atlasRoot='/assets/vegetation/island_tree_02/textures/island_tree_02_leaves_';
const up=new Vector3(0,1,0);

/** A single high-detail specimen for the isolated lab. Blade lengths are
 * expressed in world metres. Compute in the planted frame then return to the
 * instanced tree's mesh coordinates for the production wind/shadow passes. */
export function scanOakSprays(cards:BufferGeometry,instance:Matrix4,height:number) {
  const inv=instance.clone().invert(), rng=seededRandom(801174),scale=new Vector3().setFromMatrixScale(instance);
  const point=(p:Vector3)=>p.clone().applyMatrix4(inv);
  const source=cards.attributes.position,color=cards.attributes.color;
  const nCards=source.count/5, laterals=20, leavesPerLateral=21, count=nCards*laterals*leavesPerLateral;
  if(!Number.isInteger(nCards))throw Error('Scan study expects attached five-vertex oak sprigs');
  const geom=new BufferGeometry(), p=new Float32Array(count*12), normal=new Float32Array(count*12);
  const uv=new Float32Array(count*8), tint=new Float32Array(count*12), bend=new Float32Array(count*4);
  const ix=new Uint32Array(count*6);
  const shoots=new PlantGeometry(height,.97,true),brown=new Color('#79745e');
  const lengths:number[]=[], widths:number[]=[];
  const shades=['#485c35','#536b3c','#5d7340','#637747'].map(v=>new Color(v).g);
  let blade=0;
  for(let i=0;i<nCards;i++){
    const card=(v:number)=>new Vector3().fromBufferAttribute(source,4*i+v).applyMatrix4(instance);
    const root=new Vector3().fromBufferAttribute(source,4*nCards+i).applyMatrix4(instance);
    const horiz=card(1).sub(card(0)),vert=card(3).sub(card(0));
    const face=new Vector3().crossVectors(horiz,vert).normalize();
    const mid=root.clone().addScaledVector(vert,.39).addScaledVector(horiz,-.035);
    const top=root.clone().addScaledVector(vert,.84).addScaledVector(face,(rng()-.5)*.12);
    shoots.tube([point(root),point(mid),point(top)],[.0045,.0035,.0016],brown,4);
    const shade=color.getY(4*i)/shades[i%4];
    for(let j=0;j<laterals;j++){
      const f=(j+.4)/laterals, sign=j%2===0?-1:1;
      const start=f<.5?root.clone().lerp(mid,f*2):mid.clone().lerp(top,(f-.5)*2);
      const reach=(.20+.21*Math.sin((.12+.84*f)*Math.PI))*(.71+.52*rng());
      const tip=start.clone().addScaledVector(horiz,sign*reach).addScaledVector(vert,.09+.1*rng())
        .addScaledVector(face,(rng()-.5)*.54);
      const elbow=start.clone().lerp(tip,.52).addScaledVector(up,-.016-rng()*.025);
      shoots.tube([point(start),point(elbow),point(tip)],[.0035,.0029,.0012],brown,3);
      const stem=tip.clone().sub(start).normalize();
      let side=new Vector3().crossVectors(up,stem);
      if(side.lengthSq()<1e-4)side=new Vector3().crossVectors(face,stem);
      side.normalize().applyAxisAngle(stem,(rng()-.5)*.7);
      for(let k=0;k<leavesPerLateral;k++,blade++){
        const t=(k+.7)/(leavesPerLateral+.3),sideSign=k%2===0?-1:1;
        const at=t<.52?start.clone().lerp(elbow,t/.52):elbow.clone().lerp(tip,(t-.52)/.48);
        const direction=stem.clone().multiplyScalar(.28+.37*rng()).addScaledVector(side,sideSign*(.58+.36*rng()))
          .addScaledVector(up,(rng()-.45)*.55).normalize();
        const right=new Vector3().crossVectors(up,direction).normalize().applyAxisAngle(direction,(rng()-.5)*2.22);
        const front=new Vector3().crossVectors(direction,right).normalize();
        const sample=BLADES[Math.floor(rng()*BLADES.length)], [x0,y0,x1,y1,stemX]=sample;
        const length=.061+.06*rng(), width=length*((x1-x0)/(y1-y0));
        const roll=(rng()-.5)*.58, arch=(.023+.030*rng())*length, first=blade*4;
        lengths.push(length);widths.push(width);
        for(let ring=0;ring<2;ring++){
          const v=ring, across=right.clone().applyAxisAngle(direction,roll*(v-.5));
          const midrib=at.clone().addScaledVector(direction,length*v).addScaledVector(front,4*arch*v*(1-v));
          for(let b=0;b<2;b++){
            const u=b,offset=(u-(stemX-x0)/(x1-x0))*width;
            const vertex=point(midrib.clone().addScaledVector(across,offset));
            const worldNormal=new Vector3().crossVectors(direction,across).normalize()
              .addScaledVector(across,(u-.5)*.30).addScaledVector(direction,(v-.5)*arch*8/length).normalize();
            // Reverse the instanced normal transform (rotation followed by inverse scale).
            const localNormal=worldNormal.transformDirection(inv).multiply(scale).multiply(scale).normalize();
            const n=first+ring*2+b;
            vertex.toArray(p,n*3); localNormal.toArray(normal,n*3);
            tint.set([shade,shade,shade],n*3);bend[n]=Math.max(0,Math.min(1,vertex.y/height));
            uv.set([(x0+u*(x1-x0))/1024,1-(y1-v*(y1-y0))/1024],n*2);
          }
        }
        ix.set([first,first+2,first+1,first+1,first+2,first+3],blade*6);
      }
    }
  }
  geom.setAttribute('position',new Float32BufferAttribute(p,3));geom.setAttribute('normal',new Float32BufferAttribute(normal,3));
  geom.setAttribute('uv',new Float32BufferAttribute(uv,2));geom.setAttribute('bend',new Float32BufferAttribute(bend,1));
  geom.setAttribute('color',new Float32BufferAttribute(tint,3));geom.setIndex(new BufferAttribute(ix,1));geom.computeBoundingBox();geom.computeBoundingSphere();
  const range=(a:number[])=>{a.sort((x,y)=>x-y);return [a[0],a[Math.floor(a.length/2)],a[a.length-1]];};
  return {geometry:geom,wood:shoots.build(),stats:{blades:blade,originalSprigs:nCards,lengthMetres:range(lengths),widthMetres:range(widths)}};
}

function copyLeaf(source:ThinLeafMaterial){
  const material=new ThinLeafMaterial({},source.leafThicknessMetres,source.leafKind);
  material.copy(source);
  Reflect.apply(MeshPhysicalMaterial.prototype.copy,material,[source]);
  material.positionNode=source.positionNode;
  material.name=source.name;
  return material;
}

const scannedTree=new WeakMap<Scene,{leaves:BufferGeometry;wood:BufferGeometry;material:ThinLeafMaterial}>();
const originalTree=new WeakMap<Scene,{leaves:BufferGeometry;wood:BufferGeometry;material:ThinLeafMaterial}>();
export async function prepareOakOptics(scene:Scene,mode:string){
  if(!['control','scans','scan-mask','geometric-normals','no-specular','no-transmission','mask','absent'].includes(mode))throw Error('Unknown oak optics treatment');
  const find=(part:string)=>{
    const candidates:InstancedMesh[]=[];
    scene.traverse(object=>{
      if(!(object instanceof InstancedMesh)||object.name!=='Coastal live oak: '+part||object.count!==1)return;
      const matrix=new Matrix4();object.getMatrixAt(0,matrix);
      if(Math.abs(matrix.elements[14]-VERGE_OAK.z)<.001)candidates.push(object);
    });
    if(candidates.length!==1)throw Error('Select exactly one roadside '+part);
    return candidates[0];
  };
  const leaves=find('leaves'),bark=find('wood');
  if(!originalTree.has(scene))originalTree.set(scene,{leaves:leaves.geometry,wood:bark.geometry,material:leaves.material as ThinLeafMaterial});
  const original=originalTree.get(scene)!;
  leaves.visible=true;leaves.geometry=original.leaves;bark.geometry=original.wood;leaves.material=original.material;
  const source=original.material;
  if(mode==='control')return leaves;
  if(mode==='scans'){
    const existing=scannedTree.get(scene);
    if(existing){leaves.geometry=existing.leaves;bark.geometry=existing.wood;leaves.material=existing.material;return leaves;}
  }
  const material=copyLeaf(source);
  if(mode==='absent'){leaves.visible=false;return;}
  if(mode==='mask'){
    material.vertexColors=false;
    material.colorNode=vec4(1,0,1,texture(source.map!).a);
    leaves.material=material;return leaves;
  }
  if(mode==='geometric-normals'){
    leaves.geometry=leaves.geometry.clone();leaves.geometry.computeVertexNormals();return leaves;
  }
  if(mode==='no-specular'){material.specularIntensity=0;material.ior=1;}
  if(mode==='no-transmission')material.leafThicknessMetres=10;
  if(mode==='scans'||mode==='scan-mask'){
    const existing=scannedTree.get(scene);
    if(existing){
      leaves.geometry=existing.leaves;bark.geometry=existing.wood;
      if(mode==='scans'){leaves.material=existing.material;return leaves;}
      material.map=existing.material.map;material.vertexColors=false;
      material.colorNode=vec4(1,0,1,texture(material.map!).a);
      leaves.material=material;return leaves;
    }
    const transform=new Matrix4();leaves.getMatrixAt(0,transform);
    // The mesh packs a normalized rest-height bend, including at the stem vertex.
    const guides=stationSprigGuides(leaves.geometry);
    const y=guides.attributes.position, b=guides.attributes.bend;
    let sample=0;while(b.getX(sample)<=0||b.getX(sample)>=1)sample++;
    const height=y.getY(sample)/b.getX(sample);
    const spray=scanOakSprays(guides,transform,height);
    const merged=mergeGeometries([bark.geometry,spray.wood]);
    if(!merged)throw Error('Could not combine registered oak shoots');
    leaves.geometry=spray.geometry;bark.geometry=merged;
    for(const m of [leaves,bark]){m.computeBoundingBox();m.computeBoundingSphere();}
    const loader=new TextureLoader();
    const [rgb,arm,norm]=await Promise.all(['rgba_1k.png','arm_1k.jpg','nor_gl_1k.jpg'].map(s=>loader.loadAsync(atlasRoot+s)));
    rgb.colorSpace=SRGBColorSpace;
    material.map=coverageMap(rgb,source.alphaTest);material.roughnessMap=arm;material.normalMap=norm;
    material.roughness=1;material.color.setRGB(1,1,1);
    scannedTree.set(scene,{leaves:leaves.geometry,wood:bark.geometry,material});
    if(mode==='scan-mask')return prepareOakOptics(scene,mode);
    Object.assign(window,{__OAK_STUDY__:spray.stats});
  }
  leaves.material=material;return leaves;
}

const backlitScans=new WeakMap<ThinLeafMaterial,ThinLeafMaterial>();

/** Only the selected street oak receives this private shader variant. */
export async function prepareLitScan(scene:Scene,field:CoastalIrradiance){
  const tree=await prepareOakOptics(scene,'scans');
  if(!tree||!(tree.material instanceof ThinLeafMaterial))throw Error('The photographed oak must be installed first');
  const source=tree.material;
  const material=backlitScans.get(source)??copyLeaf(source);
  tree.material=material;
  field.bind(tree);
  enableLeafBackside(scene,material,field);
  backlitScans.set(source,material);
  return tree;
}
