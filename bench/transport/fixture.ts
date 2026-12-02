import { Box3, BufferGeometry, Color, Float32BufferAttribute, Group, InstancedMesh, Matrix3, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PerspectiveCamera, Scene, Vector3, type Material, type Object3D } from 'three';
import type { Weather } from '../../src/core/types';
import { WEATHER } from '../../src/atmosphere/environment';

export const FIXTURE_CAMERA={eye:[-28.2,5.2,-21.4],target:[-47,3.35,-30.3],verticalFov:44,width:320,height:180} as const;
export const FIXTURE_WEATHERS=['noon','sunset','overcast','wet'] as const;
export const FIXTURE_BOUNDS=new Box3(new Vector3(-65,1,-40),new Vector3(-25,20,-20));
type WorldMaterial=Material & {positionNode?:unknown; colorNode?:unknown; vertexColors?:boolean; defines?:Record<string,unknown>;isMeshBasicMaterial?:boolean;isMeshPhysicalNodeMaterial?:boolean;isMeshStandardNodeMaterial?:boolean;leafThicknessMetres?:number;leafKind?:string};
type Vertex={position:Vector3;normal:Vector3;uv:number[];color:number[];bend:number;tangent:number[]};
function interpolate(a:Vertex,b:Vertex,t:number):Vertex {
  const mix=(x:number[],y:number[])=>x.map((v,i)=>v+(y[i]-v)*t);
  return {position:a.position.clone().lerp(b.position,t),normal:a.normal.clone().lerp(b.normal,t).normalize(),uv:mix(a.uv,b.uv),color:mix(a.color,b.color),bend:a.bend+(b.bend-a.bend)*t,tangent:mix(a.tangent,b.tangent)};
}
function clip(vertices:Vertex[],axis:'x'|'y'|'z',limit:number,sign:number){
  if(!vertices.length)return vertices;
  const result:Vertex[]=[];
  let a=vertices[vertices.length-1],da=(a.position[axis]-limit)*sign;
  for(const b of vertices){const db=(b.position[axis]-limit)*sign;
    if((da<0)!==(db<0))result.push(interpolate(a,b,da/(da-db)));
    if(db>=0)result.push(b); a=b;da=db;
  }
  return result;
}
function deform(p:Vector3,bend:number,wind:number,grass:boolean){
  const along=-.92*p.x+.38*p.z,across=.38*p.x+.92*p.z,t=42;
  const gust=.36*Math.sin(along*.16-t*.91)+.22*Math.sin(along*.053+across*.073-t*.36)+.48;
  const flutter=Math.sin(along*1.35+p.y*.7-t*3.4);
  const d=(gust*bend*bend*(grass?.085:.245)+flutter*bend*(grass?.009:.026))*wind;
  p.x-=.92*d;p.z+=.38*d;
}
function freezeMaterial(source:WorldMaterial,instanceTint:boolean):WorldMaterial {
  const copy=source.clone() as WorldMaterial;
  // r181 node-material copy handles shader nodes, while the corresponding
  // physical material handles the standard BRDF inputs, maps and map scales.
  // In particular the alpha test depends on the ordinary base-color texture.
  const physical=source.isMeshPhysicalNodeMaterial?MeshPhysicalMaterial:source.isMeshStandardNodeMaterial?MeshStandardMaterial:null;
  if(physical){
    Reflect.apply(physical.prototype.copy,copy,[source]);
    if(source.defines)copy.defines={...source.defines};
  }
  copy.positionNode=null;
  if(source.leafThicknessMetres!==undefined)copy.leafThicknessMetres=source.leafThicknessMetres;
  if(source.leafKind)copy.leafKind=source.leafKind;
  if(instanceTint)copy.vertexColors=true;
  return copy;
}
export function buildTransportFixture(scene:Scene,camera:PerspectiveCamera,weather:Weather='noon',options:{authoredTangents?:boolean;bounds?:Box3;wholeTrees?:readonly string[];vehicleMeshes?:ReadonlySet<Object3D>}={}){
  const region=options.bounds??FIXTURE_BOUNDS;
  const group=new Group();group.name='Transport fixture 20 metres';
  const sourceRoots=scene.children.filter(o=>o instanceof Group);
  const audit={bounds:[region.min.toArray(),region.max.toArray()],weather,time:42,authoredTangents:options.authoredTangents===true,selected:[] as {name:string;material:string;triangles:number;leaf:boolean}[],excluded:[] as string[]};
  const omissions=new Set<string>();
  scene.updateMatrixWorld(true);
  const temp=new Matrix4(),instance=new Color(),bounds=new Box3(),frozenPlain=new Map<Material,Material>(),frozenTinted=new Map<Material,Material>();
  for(const root of sourceRoots){
    if(root.name!=='coastal-terrain'&&root.name!=='Coastal vegetation'&&!/built environment|traffic and parked vehicles/i.test(root.name)){omissions.add(root.name+' (outside the static street, vehicles and planting fixture)');continue;}
    root.traverseVisible(object=>{
      if(!(object instanceof Mesh))return;
      if(options.vehicleMeshes && /traffic and parked vehicles/i.test(root.name) && !options.vehicleMeshes.has(object))return;
      if(root.name==='coastal-terrain'&&!object.name.startsWith('graded-terrain-and-seabed-tile-')&&object.name!=='deposited-leaf-litter-turf')return;
      if(/shadow.caster|shadow.proxy|contact.occlusion|underbody.contact/i.test(object.name))return;
      const geo=object.geometry,attributes=geo.attributes,p=attributes.position,n=attributes.normal;
      if(!p||!n)return;
      const materials=Array.isArray(object.material)?object.material:[object.material];
      if(!geo.boundingBox)geo.computeBoundingBox();
      const isInstance=object instanceof InstancedMesh,count=isInstance?object.count:1;
      for(let b=0;b<count;b++){
        const transform=object.matrixWorld.clone();
        if(isInstance){object.getMatrixAt(b,temp);transform.multiply(temp);}
        if(!bounds.copy(geo.boundingBox!).applyMatrix4(transform).expandByScalar(.40).intersectsBox(region))continue;
        // Retain the whole crown when its trunk belongs to a bounded planting study.
        const tree = options.wholeTrees && /^(.+): (?:wood|leaves)$/.exec(object.name);
        const wholeTree = !!tree && options.wholeTrees!.includes(tree[1]);
        if (tree) {
          const rootPosition = new Vector3().setFromMatrixPosition(transform);
          if (!wholeTree || !region.containsPoint(rootPosition)) continue;
        }
        const normalMatrix=new Matrix3().getNormalMatrix(transform);
        const instColor=isInstance&&object.instanceColor?(object.getColorAt(b,instance),instance):null;
        const bend=attributes.bend,wind=WEATHER[weather].wind,grass=/grass cell|Photographic verge|Rooted roadside turf|Coastal rosettes|Pennywort/i.test(object.name);
        const cache=new Map<number,Vertex>();
        const vertex=(i:number)=>{
          const cached=cache.get(i);if(cached)return cached;
          const position=new Vector3().fromBufferAttribute(p,i).applyMatrix4(transform);
          if(bend&&root.name==='Coastal vegetation')deform(position,bend.getX(i),wind,grass);
          const c=attributes.color,uv=attributes.uv,tangent=options.authoredTangents&&attributes.tangent;
          const direction=tangent?new Vector3().fromBufferAttribute(tangent,i).transformDirection(transform):new Vector3();
          const v={position,normal:new Vector3().fromBufferAttribute(n,i).applyNormalMatrix(normalMatrix),
            uv:uv?[uv.getX(i),uv.getY(i)]:[0,0],bend:bend?.getX(i)??0,tangent:tangent?[direction.x,direction.y,direction.z,tangent.getW(i)]:[],color:[(c?c.getX(i):1)*(instColor?.r??1),(c?c.getY(i):1)*(instColor?.g??1),(c?c.getZ(i):1)*(instColor?.b??1),c?.itemSize===4?c.getW(i):1]};
          cache.set(i,v);return v;
        };
        const groups=Array.isArray(object.material)?geo.groups:[{start:0,count:geo.index?.count??p.count,materialIndex:0}];
        for(const subset of groups){
          const source=materials[subset.materialIndex??0] as WorldMaterial;
          if(!source||!source.visible||source.isMeshBasicMaterial){omissions.add((source?.name||object.name)+' (unlit decal or shadow proxy)');continue;}

          let material:Material=source;
          if(source.positionNode||instColor){
            const cache=instColor?frozenTinted:frozenPlain;
            if(!cache.has(source))cache.set(source,freezeMaterial(source,Boolean(instColor)));
            material=cache.get(source)!;
          }
          const pos:number[]=[],norm:number[]=[],uv:number[]=[],col:number[]=[],bends:number[]=[],tangents:number[]=[];
          const put=(v:Vertex)=>{pos.push(v.position.x,v.position.y,v.position.z);norm.push(v.normal.x,v.normal.y,v.normal.z);uv.push(...v.uv);col.push(...v.color);bends.push(v.bend);tangents.push(...v.tangent);};
          const end=Math.min(subset.start+subset.count,geo.index?.count??p.count);
          for(let offset=subset.start;offset<end;offset+=3){
            let poly=[0,1,2].map(k=>vertex(geo.index?geo.index.getX(offset+k):offset+k));
            if (!wholeTree) for(const axis of ['x','y','z'] as const){if(poly.every(v=>v.position[axis]<region.min[axis])||poly.every(v=>v.position[axis]>region.max[axis])){poly=[];break;}
              if(poly.some(v=>v.position[axis]<region.min[axis]))poly=clip(poly,axis,region.min[axis],1);
              if(poly.some(v=>v.position[axis]>region.max[axis]))poly=clip(poly,axis,region.max[axis],-1);}
            for(let k=1;k+1<poly.length;k++){put(poly[0]);put(poly[k]);put(poly[k+1]);}
          }
          if(!pos.length)continue;
          const g=new BufferGeometry();
          g.setAttribute('position',new Float32BufferAttribute(pos,3));g.setAttribute('normal',new Float32BufferAttribute(norm,3));
          g.setAttribute('uv',new Float32BufferAttribute(uv,2));
          if(tangents.length)g.setAttribute('tangent',new Float32BufferAttribute(tangents,4));
          if(bend)g.setAttribute('bend',new Float32BufferAttribute(bends,1));
          if(attributes.color||instColor)g.setAttribute('color',new Float32BufferAttribute(col,4));
          const m=new Mesh(g,material);m.name=object.name+' / '+source.name;m.userData.sourceMaterial=source.name;
          m.castShadow=true;m.receiveShadow=true;group.add(m);
          audit.selected.push({name:object.name,material:source.name,triangles:pos.length/9,leaf:/thin leaf/i.test(source.name)});
        }
      }
    });
  }
  audit.excluded=[...omissions].sort();
  camera.position.set(...FIXTURE_CAMERA.eye);camera.up.set(0,1,0);camera.lookAt(...FIXTURE_CAMERA.target);camera.fov=FIXTURE_CAMERA.verticalFov;camera.aspect=16/9;camera.zoom=1;camera.near=.05;camera.far=350;camera.clearViewOffset();camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
  return {group,sourceRoots,audit};
}



/** Additional genuine secondary-ray donor geometry. Four disjoint strips exclude
 * all primary fixture triangles while retaining their neighbors on every side. */
export function buildTransportSurround(scene:Scene,camera:PerspectiveCamera,weather:Weather,authoredTangents=false){
  const inner=FIXTURE_BOUNDS,edge=8;
  const boxes=[
    [inner.min.x-edge,inner.min.z-edge,inner.min.x,inner.max.z+edge],
    [inner.max.x,inner.min.z-edge,inner.max.x+edge,inner.max.z+edge],
    [inner.min.x,inner.min.z-edge,inner.max.x,inner.min.z],
    [inner.min.x,inner.max.z,inner.max.x,inner.max.z+edge],
  ];
  const group=new Group();group.name='8 metre secondary-only surround';
  const parts=boxes.map(([x,z,u,v])=>buildTransportFixture(scene,camera,weather,{authoredTangents,bounds:new Box3(new Vector3(x,inner.min.y,z),new Vector3(u,inner.max.y,v))}));
  for(const part of parts)group.add(...[...part.group.children]);
  const audit={...parts[0].audit,secondaryOnly:true,guardMetres:edge,bounds:[[inner.min.x-edge,inner.min.y,inner.min.z-edge],[inner.max.x+edge,inner.max.y,inner.max.z+edge]],selected:parts.flatMap(p=>p.audit.selected),excluded:[...new Set(parts.flatMap(p=>p.audit.excluded))]};
  return {group,sourceRoots:parts[0].sourceRoots,audit};
}
