import { BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Path, PlaneGeometry, Shape, SphereGeometry, SpotLight, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import type { WorldLayout, WorldSystem } from '../core/types';
import { seededRandom, smoothstep } from '../core/random';
import { batchStatic, box, quad, rod } from './geometry';
import { roadPaintTexture, sidingExposure, standingSeamFinish, signTexture, surfaceMaterial, tintMaterial } from './surfaces';
import { uniform } from 'three/tsl';
import { asphaltFinish } from './ground-materials';
import { timberFinish, mapTimberMembers } from './timber-material';
import { materialTexture } from '../materials/textures';
import { forecourtFilletEdge, FORECOURT_CORNER_RADIUS, FORECOURT_MAX_Z, FORECOURT_MIN_Z } from './pavement';

import { addYardTrailer } from './yard-trailer';
import { addWorkshopRoof } from './workshop-roof';
import { addRepairShelter, addServiceBay } from './workshop';
import { configurePracticalLight } from './practical-light';
import { addRoadsideWalk } from './sidewalk';
import { addForecourtWear } from './forecourt-wear';
import { clapboardLip, workshopContactShadow } from './clapboard-shadow';
import { createWindsock } from './windsock';

export function createSettlement(layout: WorldLayout,contactShadows=true): WorldSystem {
  const raw = new Group(); raw.name = 'Palmetto Bay — built environment';
  const rng = seededRandom(layout.seed + 61);
  const wetness=uniform(0);
  const claddingSun=uniform(new Vector3(0,1,0));
  const asphalt=asphaltFinish('turn',wetness);
  const lotAsphalt=asphaltFinish('yard',wetness);
  const oldPatch=asphaltFinish('cut',wetness);
  const nightFixtures=new Group();
  nightFixtures.name='Road and workshop night lighting';nightFixtures.visible=false;
  const lampGlass=new MeshStandardMaterial({color:0xf3e5be,emissive:0xffd9a2,emissiveIntensity:0,roughness:.52});
  lampGlass.name='road-and-workshop-lamp-lenses';
  const concrete = surfaceMaterial('concrete');
  const white = new MeshStandardMaterial({ color: 0xe0dfca, roughness: .88 }); white.name = 'weathered-road-white';
  const yellow = new MeshStandardMaterial({ color: 0xc7ab54, roughness: .85 }); yellow.name = 'road-centre-ochre';
  const lineWhite = white.clone();
  lineWhite.name = 'worn-edge-line';
  lineWhite.map = roadPaintTexture(layout.seed + 74);
  lineWhite.alphaTest = .44;
  const lineYellow = yellow.clone();
  lineYellow.name = 'worn-centre-line';
  lineYellow.map = lineWhite.map;
  lineYellow.alphaTest = .44;
  const crackMat = new MeshStandardMaterial({ color: 0x424540, roughness: 1 }); crackMat.name = 'local-repair-seams';
  const soil = surfaceMaterial('concrete', { color: 0x8b805c, roughness: 1, seed: 1458 });
  const wood=timberFinish(false), darkWood=timberFinish(true);
  const siding = surfaceMaterial('siding');
  const roof = surfaceMaterial('metal', { color: 0xa2afa4, roughness: .72, bumpScale: .002 });
  const metal = new MeshStandardMaterial({ color: 0x7e8780, roughness: .63, metalness: .72 }); metal.name = 'galvanized-hardware';
  const trim = new MeshStandardMaterial({ color: 0x38574d, roughness: .72 }); trim.name = 'painted-marina-trim';
  const rubber = new MeshStandardMaterial({ color: 0x262b27, roughness: .95 }); rubber.name = 'rubber-dock-fenders';
  const glass = new MeshPhysicalMaterial({ color: 0x76999b, roughness: .16, metalness: .08, transparent: true, opacity: .64 }); glass.name = 'marina-window-glass';
  const interior = new MeshStandardMaterial({ color: 0x635e4c, roughness: .93 }); interior.name = 'unlit-interior-wood';

  const strip = (offset: number, width: number, z0: number, z1: number, y: number, material: MeshStandardMaterial, segments = Math.ceil((z1 - z0) / 2)) => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const marking = material === lineWhite || material === lineYellow;
    for (let i = 0; i <= segments; i++) {
      const z = z0 + (z1 - z0) * i / segments;
      for (const s of [-1, 1]) { const ragged=material===soil?s*(.12*Math.sin(z*.74)+.18*Math.sin(z*.13)):0;pos.push(layout.roadX(z) + offset + s * width / 2+ragged, y, z); if (marking) uv.push((s + 1) / 2, z / 5.8 + offset * 3.77);
        else uv.push((offset + s * width / 2) / 3, z / 3); }
      if (i < segments) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new Mesh(g, material); m.receiveShadow = true; raw.add(m); return m;
  };
  // A wide, flat brown overlay produced a triangular slab at the forecourt end in the chase view.
  // Only the actual granular pavement margins receive an overlay; alpha fades onto the graded ground.
  const gravel=soil.clone();gravel.name='graded-gravel-pavement-transition';gravel.color.set('#e4dbb7');gravel.map=materialTexture('sandy_gravel_02_balanced','diff');gravel.normalMap=materialTexture('sandy_gravel_02','nor_gl');gravel.roughnessMap=materialTexture('sandy_gravel_02','rough');gravel.bumpMap=null;gravel.normalScale.set(.54,.54);gravel.vertexColors=true;gravel.transparent=true;gravel.depthWrite=false;gravel.roughness=.96;
  const gravelRibbon=(pairs:Array<[[number,number],[number,number]]>)=>{
    const positions:number[]=[],uvs:number[]=[],colors:number[]=[],indices:number[]=[];
    for(let i=0;i<pairs.length;i++){
      for(let edge=0;edge<2;edge++){const[x,z]=pairs[i][edge];positions.push(x,layout.heightAt(x,z)+.005,z);uvs.push(x/2,z/2);colors.push(1,1,1,edge===0?.88:0);}
      if(i<pairs.length-1){const k=i*2;indices.push(k,k+2,k+1,k+1,k+2,k+3);}
    }
    const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2));geometry.setAttribute('color',new Float32BufferAttribute(colors,4));geometry.setIndex(indices);geometry.computeVertexNormals();
    if(geometry.getAttribute('normal').getY(0)<0){for(let i=0;i<indices.length;i+=3)[indices[i+1],indices[i+2]]=[indices[i+2],indices[i+1]];geometry.setIndex(indices);geometry.computeVertexNormals();}
    // Both road margins use the same construction; double-sided coverage keeps either winding valid.
    const material=gravel.clone();material.side=DoubleSide;const mesh=new Mesh(geometry,material);mesh.receiveShadow=true;raw.add(mesh);
  };
  for(const side of[-1,1]){
    const pairs:Array<[[number,number],[number,number]]>=[];
    for(let i=0;i<=248;i++){const z=-155+i*1.25,center=layout.roadX(z),outer=5.03+.10*Math.sin(z*.61)+.07*Math.sin(z*.17);pairs.push([[center+side*4.12,z],[center+side*outer,z]]);}
    gravelRibbon(pairs);
  }
  // Wheel paths polish the aggregate in broad, slightly wandering bands. Vertex
  // tint multiplies the existing scanned surface, preserving its cracks and grain.
  const drivenSurface=asphaltFinish('lane',wetness);
  const roadPositions:number[]=[], roadColors:number[]=[], roadUvs:number[]=[], roadIndices:number[]=[];
  const crossSections=42, rows=155;
  for(let i=0;i<=rows;i++){
    const z=-155+i*2, center=layout.roadX(z);
    const approach=1-smoothstep(122,153,Math.abs(z));
    const meander=.08*Math.sin(z*.13)+.05*Math.sin(z*.046);
    for(let n=0;n<=crossSections;n++){
      const offset=(n/crossSections-.5)*8.45, lateral=Math.abs(offset)-meander;
      const axleOffset=Math.abs(lateral-1.73)-.78;
      const trafficWear=Math.exp(-((axleOffset/.30)**2))*approach;
      const edgeDust=smoothstep(3.6,4.22,Math.abs(offset))*(.5+.5*Math.sin(z*.087));
      roadPositions.push(center+offset,2.676,z);
      roadColors.push(trafficWear,edgeDust,0);
      roadUvs.push(offset/3,z/3);
      if(i<rows&&n<crossSections){
        const a=i*(crossSections+1)+n, b=a+crossSections+1;
        roadIndices.push(a,b,a+1,a+1,b,b+1);
      }
    }
  }
  const roadGeo=new BufferGeometry();
  roadGeo.setAttribute('position',new Float32BufferAttribute(roadPositions,3));
  roadGeo.setAttribute('uv',new Float32BufferAttribute(roadUvs,2));
  roadGeo.setAttribute('color',new Float32BufferAttribute(roadColors,3));
  roadGeo.setIndex(roadIndices);roadGeo.computeVertexNormals();
  const roadSurface=new Mesh(roadGeo,drivenSurface);
  roadSurface.receiveShadow=true;raw.add(roadSurface);
  for (const x of [-.13, .13]) strip(x, .085, -132, 132, 2.683, lineYellow);
  for (const x of [-3.43, 3.43]) strip(x, .11, -132, 132, 2.684, lineWhite);
  // Real turnaround bulbs keep the road's 330m extent and give traffic a continuous paved loop.
  for(const sign of[-1,1]){
    for(let j=0;j<20;j++){
      const za=sign*(125+j*1.5),zb=sign*(126.5+j*1.5);
      const wa=4.225+4.625*smoothstep(125,155,Math.abs(za)),wb=4.225+4.625*smoothstep(125,155,Math.abs(zb));
      const verts:[[number,number,number],[number,number,number],[number,number,number],[number,number,number]]=[[layout.roadX(za)-wa,2.675,za],[layout.roadX(zb)-wb,2.675,zb],[layout.roadX(zb)+wb,2.675,zb],[layout.roadX(za)+wa,2.675,za]];
      if(sign<0)verts.reverse();const patch=quad(raw,verts,asphalt,[1,1]);const uv=patch.geometry.getAttribute('uv'),pos=patch.geometry.getAttribute('position');for(let k=0;k<4;k++)uv.setXY(k,pos.getX(k)/3,pos.getZ(k)/3);
    }
    const center=new Vector3(layout.roadX(sign*155),2.678,sign*155),positions:number[]=[],uvs:number[]=[],indices:number[]=[];
    positions.push(center.x,center.y,center.z);uvs.push(center.x/3,center.z/3);
    for(let j=0;j<=64;j++){const angle=-j/64*Math.PI*2,x=center.x+Math.cos(angle)*8.85,z=center.z+Math.sin(angle)*8.85;positions.push(x,center.y,z);uvs.push(x/3,z/3);if(j<64)indices.push(0,j+1,j+2);}
    const geo=new BufferGeometry();geo.setAttribute('position',new Float32BufferAttribute(positions,3));geo.setAttribute('uv',new Float32BufferAttribute(uvs,2));geo.setIndex(indices);geo.computeVertexNormals();const bulb=new Mesh(geo,asphalt);bulb.receiveShadow=true;raw.add(bulb);
    for(let j=0;j<18;j++){const a=j/18*Math.PI,b=(j+1)/18*Math.PI;rod(raw,new Vector3(center.x+Math.cos(a)*9.05,2.73,center.z+sign*Math.sin(a)*9.05),new Vector3(center.x+Math.cos(b)*9.05,2.73,center.z+sign*Math.sin(b)*9.05),.09,concrete,.09,6);}
  }
  // Low-contrast rolling lane history, interrupted by local resurfacing repairs.
  const roadRepair=asphaltFinish('repair',wetness);
  for(const [centerZ,centerOffset,length,width] of [[-126,1.7,4.2,.89],[-81,-1.05,3.2,1.15],[-32,-2.2,5.3,.72],[21,1.1,2.7,.91],[112,-.9,3.9,1.24]]){
    const vertices:number[]=[],tex:number[]=[],colors:number[]=[],indices:number[]=[];
    const add=(lateral:number,z:number,shade:number)=>{
      vertices.push(layout.roadX(z)+lateral,2.680,z);tex.push(lateral/3,z/3);colors.push(shade,shade*.995,shade*.98);
    };
    const sectors=21,shape=Array.from({length:sectors},()=>.84+.26*rng());
    add(centerOffset,centerZ,.75);
    for(let ring=0;ring<2;ring++)for(let i=0;i<sectors;i++){
      const a=i/sectors*Math.PI*2,r=shape[i]*(ring===0?.78:1);
      add(centerOffset+Math.cos(a)*r*width,centerZ+Math.sin(a)*r*length,ring===0?.77+.06*rng():.94);
      if(ring===0){
        const next=(i+1)%sectors+1,k=i+1;
        indices.push(0,next,k,k,next,next+sectors,k,next+sectors,k+sectors);
      }
    }
    const g=new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(vertices,3));g.setAttribute('uv',new Float32BufferAttribute(tex,2));
    g.setAttribute('color',new Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();
    const repair=new Mesh(g,roadRepair);repair.receiveShadow=true;raw.add(repair);
  }
  for (let z = -129; z < 132; z += 9) {
    box(raw, [.11, .027, .15], [layout.roadX(z), 2.70, z], yellow, .018);
  }
  const updateWalkDeposits=addRoadsideWalk(raw,layout,wetness);

  // Parking lot: real stalls and an open east entry, with localized repairs and cracks.
  {
    // Match the actual curved roadside. The initial four-corner lot left an unnaturally straight dirt wedge.
    const p:number[]=[],uv:number[]=[],index:number[]=[];
    for(let i=0;i<=32;i++){const z=-54+i*2;for(const x of[-71,layout.roadX(z)-4.19]){p.push(x,2.69,z);uv.push((x+3.7)/30,(z-9.6)/30);}if(i<32){const k=i*2;index.push(k,k+2,k+1,k+1,k+2,k+3);}}
    const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(p,3));g.setAttribute('uv',new Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();const lot=new Mesh(g,lotAsphalt);lot.receiveShadow=true;raw.add(lot);
    const edge=layout.roadX(10)-4.19;
    // Grounded pavement thickness, with outward-facing edges rather than an open single-plane pad.
    const northEnd=edge-FORECOURT_CORNER_RADIUS;
    quad(raw,[[-71,2.69,10],[-71,layout.heightAt(-71,10)+.001,10],[northEnd,layout.heightAt(northEnd,10)+.001,10],[northEnd,2.69,10]],oldPatch,[10,.02]);
    const southEnd=layout.roadX(FORECOURT_MIN_Z)-4.19-FORECOURT_CORNER_RADIUS;
    quad(raw,[[-71,2.69,FORECOURT_MIN_Z],[southEnd,2.69,FORECOURT_MIN_Z],[southEnd,layout.heightAt(southEnd,FORECOURT_MIN_Z)+.001,FORECOURT_MIN_Z],[-71,layout.heightAt(-71,FORECOURT_MIN_Z)+.001,FORECOURT_MIN_Z]],oldPatch,[10,.02]);
    quad(raw,[[-71,2.69,FORECOURT_MIN_Z],[-71,layout.heightAt(-71,FORECOURT_MIN_Z)+.001,FORECOURT_MIN_Z],[-71,layout.heightAt(-71,FORECOURT_MAX_Z)+.001,FORECOURT_MAX_Z],[-71,2.69,FORECOURT_MAX_Z]],oldPatch,[20,.02]);
  }
  // Real four-metre outside-corner fillets join both ends of the forecourt to the roadside.
  // The hard square cutoff previously read as a trench against the shoulder and pole shadow.
  const cornerAsphalt=lotAsphalt.clone();cornerAsphalt.name='forecourt-corner-asphalt';
  for(const direction of[-1,1]){
    const start=direction>0?FORECOURT_MAX_Z:FORECOURT_MIN_Z,positions:number[]=[],uvs:number[]=[],indices:number[]=[],outer:Vector3[]=[],pairs:Array<[[number,number],[number,number]]>=[];
    for(let i=0;i<=32;i++){
      const z=start+direction*FORECOURT_CORNER_RADIUS*i/32,edge=forecourtFilletEdge(layout,z)!;
      const y=2.69-.014*edge.u;
      for(const x of[edge.outerX,edge.innerX]){positions.push(x,y,z);uvs.push((x+3.7)/30,(z-9.6)/30);}
      outer.push(new Vector3(edge.outerX,y,z));pairs.push([[edge.outerX+.02,z],[edge.outerX-.48,z+direction*.23]]);
      if(i<32){const k=i*2;if(direction>0)indices.push(k,k+2,k+1,k+1,k+2,k+3);else indices.push(k,k+1,k+2,k+1,k+3,k+2);}
    }
    const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2));geometry.setIndex(indices);geometry.computeVertexNormals();
    const mesh=new Mesh(geometry,cornerAsphalt);mesh.receiveShadow=true;raw.add(mesh);
    for(let i=0;i<outer.length-1;i++){
      const a=outer[i],b=outer[i+1];const vertices:[number,number,number][]=[[a.x,a.y,a.z],[a.x,layout.heightAt(a.x,a.z)+.001,a.z],[b.x,layout.heightAt(b.x,b.z)+.001,b.z],[b.x,b.y,b.z]];
      if(direction<0)vertices.reverse();quad(raw,vertices,oldPatch,[.25,.04]);
    }
    gravelRibbon(pairs);
  }
  for (let z = -49; z < -11; z += 2.75) {
    box(raw, [5.15, .006, .085], [-64.8, 2.699, z], white);
    box(raw, [.24, .13, 1.72], [-67, 2.76, z + 1.36], concrete, .04);
  }
  for (let z = -3; z < 8; z += 2.75) {
    box(raw, [5.1, .006, .085], [-64.7, 2.699, z], white);
  }
  addForecourtWear(raw,layout,gravel);
  const crack = (x: number, z: number, count: number, yaw: number, w = .018) => {
    let a = new Vector3(x, 2.703, z);
    for (let j = 0; j < count; j++) {
      yaw += (rng() - .5) * .8;
      const length = .22 + rng() * .55; const b = a.clone().add(new Vector3(Math.cos(yaw) * length, 0, Math.sin(yaw) * length));
      const dx = b.x - a.x, dz = b.z - a.z, n = Math.hypot(dx, dz);
      quad(raw, [[a.x - dz / n * w, a.y, a.z + dx / n * w], [b.x - dz / n * w, b.y, b.z + dx / n * w], [b.x + dz / n * w, b.y, b.z - dx / n * w], [a.x + dz / n * w, a.y, a.z - dx / n * w]], crackMat);
      a = b;
    }
  };
  for (let i = 0; i < 38; i++) crack(-69 + rng() * 23, -51 + rng() * 58, 4 + Math.floor(rng() * 8), rng() * Math.PI * 2, .006 + rng() * .017);
  for (const z of [-48, -5, 34, 87]) {
    const x = layout.roadX(z) + 4.16;
    box(raw, [.56, .02, .72], [x, 2.69, z], crackMat);
    for (let i = 0; i < 9; i++) box(raw, [.48, .025, .028], [x, 2.706, z - .3 + i * .075], metal);
  }

  function windowUnit(parent: Group, x: number, y: number, z: number, w = 1.4, h = 1.4) {
    for(const dx of[-w/2-.05,w/2+.05])box(parent,[.10,h+.2,.16],[x+dx,y,z],trim,.015);
    for(const dy of[-h/2-.05,h/2+.05])box(parent,[w,.10,.16],[x,y+dy,z],trim,.015);
    box(parent, [w, h, .035], [x, y, z + .095], glass);
    box(parent, [.065, h, .04], [x, y, z + .13], white);
    for(const side of [-1,1])box(parent, [(w-.065)/2, .065, .04], [x+side*(w+.065)/4, y, z + .13], white);
    box(parent, [w + .34, .09, .27], [x, y - h / 2 - .1, z + .12], trim, .015);
  }
  function building(parent: Group, width: number, depth: number, height: number, position: [number, number, number], rotation: number, service = false) {
    const b = new Group(); b.position.set(...position); b.rotation.y = rotation; parent.add(b);
    const cladding = service ? tintMaterial(siding, 0xc2c0a8) : siding;
    box(b, [width + .32, .38, depth + .32], [0, -.19, 0], concrete, .03);
    const exposedWall = cladding.clone();
    exposedWall.name = service ? 'workshop-exposed-clapboard' : 'tidehouse-exposed-clapboard';
    exposedWall.map = sidingExposure(layout.seed + (service ? 431 : 649));
    const cornerW=.24,cornerD=.26,wallWidth=width-cornerW;
    box(b, [.2, height, depth-cornerD], [-width / 2, height / 2, 0], exposedWall);
    box(b, [.2, height, depth-cornerD], [width / 2, height / 2, 0], exposedWall);
    const openings = service ? [{x:-4.5,w:3.8,lo:0,hi:2.8},{x:.3,w:3.74,lo:0,hi:2.7},
      {x:6.2,w:1.55,lo:1.25,hi:2.55},{x:8,w:1.29,lo:0,hi:2.06}] : [
      ...[-7.2,-3.8,3.8,7.2].map(x=>({x,w:2.1,lo:1.155,hi:2.805})),
      {x:0,w:1.6,lo:0,hi:2.25},
    ];
    if(service&&contactShadows){
      Object.assign(exposedWall,{receivedShadowNode:workshopContactShadow(position,rotation,depth,height,openings,claddingSun)});
    }
    const rearOpenings=service?[]:[-6,0,6].map(x=>({x,w:1.8,lo:1.25,hi:2.75}));
    for(const [direction,cuts] of [[1,openings],[-1,rearOpenings]] as const){
      const shape=new Shape();shape.moveTo(-wallWidth/2,0);shape.lineTo(wallWidth/2,0);
      shape.lineTo(wallWidth/2,height);shape.lineTo(-wallWidth/2,height);shape.closePath();
      for(const aperture of cuts){
        const p=new Path(),lo=Math.max(.001,aperture.lo),left=aperture.x-aperture.w/2,right=aperture.x+aperture.w/2;
        p.moveTo(left,lo);p.lineTo(left,aperture.hi);p.lineTo(right,aperture.hi);p.lineTo(right,lo);p.closePath();shape.holes.push(p);
      }
      const thickness=direction>0?.16:.20;
      const geo=new ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false});
      const uv=geo.getAttribute('uv'),pos=geo.getAttribute('position');
      for(let i=0;i<uv.count;i++)uv.setXY(i,pos.getX(i)/wallWidth+.5,pos.getY(i)/height);
      const wall=new Mesh(geo,exposedWall);wall.position.z=direction*(depth/2-thickness/2);
      wall.rotation.y=direction>0?0:Math.PI;wall.castShadow=wall.receiveShadow=true;b.add(wall);
    }
    box(b, [width - .3, .15, depth - .3], [0, service ? -.052 : .22, 0], service ? concrete : wood);
    box(b, [width - .3, .12, depth - .3], [0, height - .15, 0], interior);
    // Fine overlapping siding edges have actual geometry and correct silhouette/contact.
    for (let y = clapboardLip.first; y < height; y += clapboardLip.pitch) {
      for(const [direction,apertures] of [[1,openings],[-1,rearOpenings]] as const){
        const cuts=apertures.filter(o=>y>=o.lo-.125&&y<=o.hi+.105).sort((a,b)=>a.x-b.x);
        let cursor=-wallWidth/2-.012;
        for(const cut of cuts){
          const end=cut.x-cut.w/2-.102;
          if(end>cursor)box(b,[end-cursor,clapboardLip.height,clapboardLip.depth],[(end+cursor)/2,y,direction*(depth/2+clapboardLip.centre)],cladding);
          cursor=cut.x+cut.w/2+.102;
        }
        const end=wallWidth/2+.012;
        if(end>cursor)box(b,[end-cursor,clapboardLip.height,clapboardLip.depth],[(end+cursor)/2,y,direction*(depth/2+clapboardLip.centre)],cladding);
      }
      box(b, [clapboardLip.depth, clapboardLip.height, depth-cornerD+.024], [-width / 2 - clapboardLip.centre, y, 0], cladding);
      box(b, [clapboardLip.depth, clapboardLip.height, depth-cornerD+.024], [width / 2 + clapboardLip.centre, y, 0], cladding);
    }
    for (const x of [-width / 2, width / 2]) for (const z of [-depth / 2, depth / 2]) box(b, [cornerW, height + .05, cornerD], [x, height / 2, z], trim, .012);
    const ridge = height + (service ? 1.65 : 2.15), eave = height + .05, over = .5;
    const w = width / 2 + over, d = depth / 2 + over;
    if(service){
      addWorkshopRoof(b,w,d,eave,ridge,layout.seed+817);
    }else{
      const tin=roof.clone();
      tin.name='marina-standing-seam';
      tin.map=standingSeamFinish(w*2,layout.seed+493);
      tin.color.setHex(0xb6c2bd);
      quad(b,[[-w,eave,d],[w,eave,d],[w,ridge,0],[-w,ridge,0]],tin);
      const back=quad(b,[[-w,ridge,0],[w,ridge,0],[w,eave,-d],[-w,eave,-d]],tin);
      const uv=back.geometry.getAttribute('uv');
      for(let i=0;i<4;i++)uv.setY(i,1-uv.getY(i));
      for(const sign of [-1,1])for(let x=-w;x<w;x+=.53)
        rod(b,new Vector3(x,ridge+.015,0),new Vector3(x,eave+.015,sign*d),.018,roof,.018,5);
    }
    for(const sign of [-1,1]){
      rod(b, new Vector3(-w, eave - .025, sign * d), new Vector3(w, eave - .025, sign * d), .062, trim);
    }
    rod(b, new Vector3(-w, ridge, 0), new Vector3(w, ridge, 0), .075, roof, .075, 8);
    for (const x of [-width / 2, width / 2]) {
      const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute([x, height, -depth / 2, x, height, depth / 2, x, ridge - .05, 0], 3)); g.setAttribute('uv', new Float32BufferAttribute([0,0,1,0,.5,1],2)); g.computeVertexNormals();
      const gm = cladding.clone(); gm.side = DoubleSide; const m = new Mesh(g, gm); m.castShadow = m.receiveShadow = true; b.add(m);
      // End wall gable louver.
      box(b, [.08, .56, 1.08], [x + Math.sign(x) * .13, height + .55, 0], trim);
      for (let y = height + .34; y < height + .83; y += .08) box(b, [.1, .036, .98], [x + Math.sign(x) * .18, y, 0], white);
    }
    if (!service) {
      for (const x of [-7.2, -3.8, 3.8, 7.2]) windowUnit(b, x, 1.98, depth / 2 + .163, 2.1, 1.65);
      for (const x of [-6, 0, 6]) { const back = new Group(); back.rotation.y = Math.PI; b.add(back); windowUnit(back, x, 2.0, depth / 2 + .183, 1.8, 1.5); }
      for(const dx of[-.73,.73])box(b,[.14,2.25,.18],[dx,1.125,depth/2+.15],trim,.018);
      box(b,[1.32,.64,.18],[0,.32,depth/2+.15],trim,.018);box(b,[1.32,.13,.18],[0,2.185,depth/2+.15],trim,.018);
      box(b, [1.29, 1.48, .025], [0, 1.45, depth / 2 + .26], glass);
      box(b, [.045, .55, .08], [.5, 1.05, depth / 2 + .3], metal, .01);
      // Full-length porch, repeated structural posts, rafters and shallow metal canopy.
      box(b, [width + 1, .22, 3.15], [0, .03, depth / 2 + 1.56], wood, .025);
      for (let x = -width / 2; x <= width / 2; x += width / 5) {
        box(b, [.18, 3.05, .18], [x, 1.575, depth / 2 + 2.8], white, .02);
        rod(b, new Vector3(x, 2.85, depth / 2 + 2.8), new Vector3(x + .6, 3.25, depth / 2 + 2.8), .05, white);
      }
      box(b, [width + .65, .18, .18], [0, 3.19, depth / 2 + 2.8], trim);
      const canopy = box(b, [width + 1, .10, 3.3], [0, 3.42, depth / 2 + 1.45], roof); canopy.rotation.x = .115;
      for (let x = -width / 2; x < width / 2; x += .55) { const r = box(b, [.025, .025, 3.27], [x, 3.49, depth / 2 + 1.45], roof); r.rotation.x = .115; }
      // Sign stays on the wall at human-readable scale, never painted into the view.
      const signMat = new MeshStandardMaterial({ map: signTexture('TIDEHOUSE MARINA', 'FUEL  ·  TACKLE  ·  COFFEE'), roughness: .8 }); signMat.name = 'original-tidehouse-sign';
      box(b, [7.2, 1.2, .13], [0, 3.08, depth / 2 + .2], signMat, .025);
      // Chairs, counter, and shaded interior give glass actual depth.
      box(b, [7.4, .9, .75], [-4.0, .65, 1.6], wood, .025);
      for (const x of [-7, -5, 4.4, 6.4]) {
        box(b, [.5, .09, .5], [x, .65, depth / 2 + 1.5], trim, .025);
        box(b, [.5, .52, .075], [x, .93, depth / 2 + 1.23], trim, .02);
        for (const dx of [-.2, .2]) for (const dz of [-.2,.2]) box(b, [.055, .55, .055], [x+dx,.35,depth/2+1.5+dz],trim);
      }
      for (const x of [-4.5,4.5]) {
        box(b, [.08, .75, .08], [x, .5, depth/2+1.6], metal);
        box(b, [1.25, .08, .85], [x, .9, depth/2+1.6], wood,.035);
      }
      for (let j = 0; j < 3; j++) box(b, [3.4, .16, .45], [0, -.12 - j * .13, depth / 2 + 3.2 + j * .38], concrete, .02);
      // Restrained roof details and real drains.
      box(b,[1.15,.65,.85],[-6,ridge-.45,-1.8],metal,.04);
      for(const x of [-width/2+.2,width/2-.2]) rod(b,new Vector3(x,eave,-d),new Vector3(x,.15,-d),.048,trim);
    } else {
      // Flashed stacks ventilate the service bays just below the roof ridge.
      for(const [vx,vz] of [[-4.4,1.18],[.38,1.45]]){
        const vy=ridge-(ridge-eave)*vz/d;
        const boot=box(b,[.63,.045,.64],[vx,vy+.025,vz],metal);
        boot.rotation.x=Math.atan2(ridge-eave,d);
        rod(b,new Vector3(vx,vy-.045,vz),new Vector3(vx,vy+.47,vz),.145,metal,.14,14);
        const cap=new Mesh(new CylinderGeometry(.07,.245,.12,16),metal);
        cap.position.set(vx,vy+.51,vz);cap.castShadow=cap.receiveShadow=true;b.add(cap);
      }
      const workshopMaterials = {wood, roof, metal, trim, rubber, white};
      addRepairShelter(b, -width/2, workshopMaterials);
      addServiceBay(b, -4.5, depth, workshopMaterials);
      // A hooded fixture above the loading bay, with a warm wash on the sill and apron.
      box(b,[.80,.20,.32],[-4.5,2.99,depth/2+.32],metal,.03);
      box(b,[.68,.045,.25],[-4.5,2.88,depth/2+.34],lampGlass,.014);
      const workLight=new SpotLight(0xffd5a1,115,19,1.12,.62,2);
      workLight.name='outboard-shop-wall-pack';configurePracticalLight(workLight);
      workLight.position.copy(b.localToWorld(new Vector3(-4.5,2.83,depth/2+.34)));
      workLight.target.position.copy(b.localToWorld(new Vector3(-4.5,.05,depth/2+1.52)));
      nightFixtures.add(workLight,workLight.target);
      { const x = .3;
        box(b, [4.0, 2.85, .15], [x, 1.43, depth / 2 + .13], trim, .018);
        box(b, [3.74, 2.63, .04], [x, 1.39, depth / 2 + .24], metal);
        for (let y = .2; y < 2.7; y += .17) box(b, [3.72, .025, .034], [x, y, depth/2+.27], trim);
      }
      windowUnit(b, 6.2, 1.9, depth/2+.163,1.55,1.3);
      const sm = new MeshStandardMaterial({ map: signTexture('BAY MOTOR WORKS', 'OUTBOARD SERVICE  ·  EST. 1978', '#ddd5bd', '#4e5547'), roughness: .91 }); sm.name = 'original-motorworks-sign';
      box(b,[10.0,.85,.12],[-1,3.36,depth/2+.2],sm);
      box(b,[1.4,2.12,.15],[8,1.06,depth/2+.12],trim,.015);
    }
    return b;
  }
  building(raw, 20.0, 10, 3.9, [-3, 2.40, 55], Math.PI / 2);
  building(raw, 19, 11, 3.9, [-54, 2.73, -31], Math.PI / 2, true);

  // The service/boat ramp follows terrain instead of cutting through it as one straight floating quad.
  // It begins at the road edge and reaches just below the waterline, as a small craft ramp should.
  {
    const centerZ=75,z0=centerZ-2.7,z1=centerZ+2.7,x0=layout.roadX(centerZ)+4.22,x1=layout.shoreX(centerZ)+1.8;
    const n=Math.ceil((x1-x0)/.85),positions:number[]=[],uvs:number[]=[],indices:number[]=[];
    for(let i=0;i<=n;i++){
      const x=x0+(x1-x0)*i/n;
      for(const z of[z0,z1]){positions.push(x,layout.heightAt(x,z)+.036,z);uvs.push(x/2,z/2);}
      if(i<n){const k=i*2;indices.push(k,k+1,k+2,k+1,k+3,k+2);}
    }
    const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(positions,3));g.setAttribute('uv',new Float32BufferAttribute(uvs,2));g.setIndex(indices);g.computeVertexNormals();const ramp=new Mesh(g,concrete);ramp.receiveShadow=true;raw.add(ramp);
    // Expansion joints follow individual slabs and the same graded surface.
    for(let x=x0+3.5;x<x1;x+=3.5){
      const y0=layout.heightAt(x,z0)+.039,y1=layout.heightAt(x,z1)+.039;
      quad(raw,[[x-.009,y0,z0],[x-.009,y1,z1],[x+.009,y1,z1],[x+.009,y0,z0]],crackMat);
    }
  }
  // Timber pier and fingers: all boards retain small gaps and structural pilings.
  const deckY = 1.12;
  for (let x = 17.5; x < 64; x += .23) {
    box(raw,[.214,.12,3.4],[x,deckY,55],wood,.009);
  }
  for (const z of [42,68]) for(let x=43;x<62.6;x+=.23) box(raw,[.214,.12,2.0],[x,deckY,z],wood,.009);
  for(let z=41.1;z<69;z+=.23) box(raw,[2.1,.12,.214],[43,deckY,z],wood,.009);
  for(const z of [53.7,56.3]) box(raw,[46,.22,.15],[40.5,.89,z],darkWood);
  for(const z of [42,55,68]) {
    for(let x=23;x<=64;x+=10) {
      if(z!==55&&x<43)continue;
      for(const dz of [-1.5,1.5]) {
        rod(raw,new Vector3(x,-3.1,z+dz),new Vector3(x,1.52,z+dz),.16,darkWood,.14,9);
        box(raw,[.36,.08,.36],[x,1.55,z+dz],wood,.045);
        const fender = new Mesh(new TorusGeometry(.25,.075,8,20),rubber); fender.rotation.y=Math.PI/2; fender.position.set(x, .65,z+dz); fender.castShadow=true; raw.add(fender);
      }
    }
  }
  // Low boardwalk between marina and access apron, following the actual coast.
  // Stop the pedestrian boardwalk before the adjacent service/boat ramp, leaving its full width clear.
  for(let z=34;z<70;z+=.24){const x=layout.shoreX(z)-3.4;box(raw,[2.6,.13,.224],[x,1.18,z],wood,.008);}
  for(let i=0;i<=7;i++){const z=34+36*i/7,x=layout.shoreX(z)-2.15;rod(raw,new Vector3(x,-.4,z),new Vector3(x,2.2,z),.075,darkWood);}
  for(let i=0;i<7;i++){const z0=34+36*i/7,z1=34+36*(i+1)/7;const a=new Vector3(layout.shoreX(z0)-2.15,2.07,z0),b=new Vector3(layout.shoreX(z1)-2.15,2.07,z1);rod(raw,a,b,.033,darkWood);}
  // A graded timber approach makes the marina door, public boardwalk and slip system one coherent route.
  const rampStart=6.15,rampEnd=layout.shoreX(55)-3.4,rampY=(x:number)=>2.03+(1.18-2.03)*(x-rampStart)/(rampEnd-rampStart);
  const rampAngle=Math.atan2(1.18-2.03,rampEnd-rampStart);
  for(let x=rampStart;x<rampEnd;x+=.24){const plank=box(raw,[.223,.12,2.65],[x,rampY(x),55],wood,.009);plank.rotation.z=rampAngle;}
  for(const z of[53.85,56.15]){
    rod(raw,new Vector3(rampStart,rampY(rampStart)-.14,z),new Vector3(rampEnd,rampY(rampEnd)-.14,z),.075,darkWood,.075,6);
    for(let x=rampStart;x<rampEnd;x+=2.8){rod(raw,new Vector3(x,layout.heightAt(x,z)-.25,z),new Vector3(x,rampY(x)+.92,z),.062,darkWood,.062,8);}
    rod(raw,new Vector3(rampStart,rampY(rampStart)+.82,z),new Vector3(rampEnd,rampY(rampEnd)+.82,z),.035,darkWood,.035,8);
  }
  // Hardware belongs at mooring stations; spacing follows the slips rather than a random scatter.
  for(const [x,z]of[[31,53.9],[48,53.9],[59,53.9],[49,41.2],[59,41.2],[49,68.8],[59,68.8]]){
    box(raw,[.26,.03,.12],[x,1.205,z],metal,.025);
    for(const dx of[-.075,.075])rod(raw,new Vector3(x+dx,1.20,z),new Vector3(x+dx,1.29,z),.022,metal,.022,6);
    rod(raw,new Vector3(x-.19,1.29,z),new Vector3(x+.19,1.29,z),.027,metal,.027,8);
  }
  for(const z of[43.2,66.8]){
    box(raw,[.24,.68,.22],[43.05,1.52,z],white,.035);
    box(raw,[.13,.18,.018],[43.05,1.64,z+.12],trim,.015);
    box(raw,[.26,.06,.25],[43.05,1.89,z],metal,.025);
  }
  const lifeRingMaterial=new MeshStandardMaterial({color:0xb45b33,roughness:.73});lifeRingMaterial.name='safety-ring-painted-cork';
  rod(raw,new Vector3(22,1.1,53.6),new Vector3(22,2.18,53.6),.045,white,.045,8);
  const lifeRing=new Mesh(new TorusGeometry(.27,.07,10,40),lifeRingMaterial);lifeRing.position.set(22,1.88,53.52);lifeRing.castShadow=lifeRing.receiveShadow=true;raw.add(lifeRing);
  for(const sign of[-1,1])box(raw,[.12,.15,.15],[22+sign*.27,1.88,53.52],white,.025);

  // Power distribution: realistic pole size, crossarms, insulators and continuous hanging conductors.
  const poles: Vector3[]=[];
  for(let z=-148;z<155;z+=39){
    const x=layout.roadX(z)-7.4, y=layout.heightAt(x,z);
    const p=new Vector3(x,y,z);poles.push(p);
    rod(raw,p,new Vector3(x+.10,y+10.9,z),.16,darkWood,.10,10);
    box(raw,[2.2,.16,.18],[x,y+10.35,z],darkWood,.02);
    for(const dx of[-.85,0,.85]){
      rod(raw,new Vector3(x+dx,y+10.37,z),new Vector3(x+dx,y+10.72,z),.037,metal);
      const ins=new Mesh(new CylinderGeometry(.072,.072,.13,10),white);ins.position.set(x+dx,y+10.64,z);ins.castShadow=true;raw.add(ins);
    }
    if(z>-40&&z<65){
      const transformer=new Mesh(new CylinderGeometry(.32,.32,.92,14),metal);transformer.position.set(x+.44,y+8.4,z);transformer.castShadow=true;raw.add(transformer);
      rod(raw,new Vector3(x,y+9,z),new Vector3(x+2.6,y+9.3,z),.045,metal);
      box(raw,[.65,.14,.35],[x+2.7,y+9.25,z],metal,.07);
      box(raw,[.53,.043,.27],[x+2.7,y+9.16,z],lampGlass,.016);
      const street=new SpotLight(0xffd3a3,390,32,1.0,.62,2);
      street.name='coastal-road-luminaire';configurePracticalLight(street);
      street.position.set(x+2.7,y+9.12,z);street.target.position.set(layout.roadX(z)-.8,y,z+.8);
      nightFixtures.add(street,street.target);
    }
  }
  for(let i=0;i<poles.length-1;i++)for(const dx of[-.85,0,.85]){
    const a=poles[i],b=poles[i+1];
    for(let j=0;j<18;j++){
      const point=(t:number)=>new Vector3(a.x+(b.x-a.x)*t+dx,a.y+(b.y-a.y)*t+10.73-Math.sin(Math.PI*t)*1.15,a.z+(b.z-a.z)*t);
      rod(raw,point(j/18),point((j+1)/18),.014,rubber,.014,4);
    }
  }

  function fence(x0:number,z0:number,x1:number,z1:number,height=1.8){
    const length=Math.hypot(x1-x0,z1-z0), steps=Math.ceil(length/.17);
    const f=new Group();f.position.set(x0,2.70,z0);f.rotation.y=-Math.atan2(z1-z0,x1-x0);raw.add(f);
    for(let i=0;i<=steps;i++){const h=height+(rng()-.5)*.055;box(f,[.14,h,.07],[length*i/steps,h/2,0],wood,.008);}
    for(let x=0;x<=length;x+=2.4)box(f,[.14,height+.1,.14],[x,(height+.1)/2,0],darkWood,.014);
    for(const y of[.42,height-.3])box(f,[length,.11,.08],[length/2,y,-.07],darkWood);
  }
  fence(-71,-54,-71,10);fence(-71,-54,-45,-54);fence(-71,10,-47,10);

  // Signs, bins, bollards, stored dinghy/trailer parts and service equipment have plausible places.
  for(const [z,text]of [[-104,'35'],[103,'35']] as const){const x=layout.roadX(z)+5.7;rod(raw,new Vector3(x,2.65,z),new Vector3(x,5.1,z),.038,metal);const sm=new MeshStandardMaterial({map:signTexture(text,'SPEED LIMIT','#dbdcd3','#35433f',1),roughness:.75});sm.name=`speed-limit-${z}`;box(raw,[.58,.78,.04],[x,4.8,z],sm,.025);}
  const wayfinding=new MeshStandardMaterial({map:signTexture('TIDEHOUSE','MARINA & LANDING','#31564d','#e5dfcb',3),roughness:.88});wayfinding.name='marina-road-sign';
  const sg=new Group();sg.position.set(layout.roadX(84)+8.2,2.65,84);sg.rotation.y=-Math.PI/2;raw.add(sg);for(const x of[-1.4,1.4])box(sg,[.14,3.6,.14],[x,1.8,0],wood,.018);box(sg,[3.2,1.25,.15],[0,2.9,0],wayfinding,.035);
  for(const [x,z]of[[-45,-43],[-44,-40],[7,69],[8,41]]){
    const y=layout.heightAt(x,z);const barrel=new Mesh(new CylinderGeometry(.31,.28,.86,16),trim);barrel.position.set(x,y+.43,z);barrel.castShadow=barrel.receiveShadow=true;raw.add(barrel);box(raw,[.65,.055,.65],[x,y+.88,z],rubber,.06);
  }
  for(const z of[70,76])for(const x of[-18,-13,-8])rod(raw,new Vector3(x,2.35,z),new Vector3(x,3.15,z),.09,white,.09,10);
  for(let i=0;i<4;i++){
    const x=-50+i*.82,z=-46;box(raw,[.65,.5,.55],[x,2.97,z],wood,.025);
    for(const dz of[-.18,.18])box(raw,[.69,.055,.06],[x,3.25,z+dz],darkWood);
  }
  addYardTrailer(raw,{metal,rubber,wood,trim,darkWood});
  // Picnic tables have real leg structure and seats, on the marina side of the road.
  for(const [x,z]of[[-11,34],[-12,82]]){
    const p=new Group();p.position.set(x,layout.heightAt(x,z),z);p.rotation.y=.3;raw.add(p);
    box(p,[1.8,.085,.76],[0,.78,0],wood,.02);
    for(const dz of[-.67,.67])box(p,[1.9,.065,.25],[0,.45,dz],wood,.015);
    for(const dx of[-.58,.58])for(const sign of[-1,1])rod(p,new Vector3(dx,.05,sign*.64),new Vector3(dx,.75,-sign*.25),.04,metal);
  }

  const sockZ = 70.5, sockX = layout.shoreX(sockZ) - 4.8;
  const windsock = createWindsock(sockX, layout.heightAt(sockX,sockZ), sockZ, raw, metal);
  mapTimberMembers(raw,wood,darkWood,layout.seed);
  const group=batchStatic(raw);
  group.add(windsock.group,nightFixtures);
  const opaqueMaterials=new Set<MeshStandardMaterial>();group.traverse(o=>{if(o instanceof Mesh&&o.material instanceof MeshStandardMaterial&&!o.material.transparent)opaqueMaterials.add(o.material);});
  const original=new Map([...opaqueMaterials].map(m=>[m,{roughness:m.roughness,color:m.color.clone()}]));
  return {
    group,
    assets:[
      {id:'coastal-road',kind:'road',source:'Original procedural geometry and material maps in src/world/settlement.ts',license:'Project original',version:'1',seed:layout.seed+61,dimensions:[6.9,.22,330]},
      {id:'service-lot',kind:'parking-lot',source:'Original authored-scale geometry, repairs and markings',license:'Project original',version:'1',seed:layout.seed+61,dimensions:[31,.15,64]},
      {id:'tidehouse-marina',kind:'building',source:'Original timber/coastal architecture',license:'Project original',version:'1',seed:layout.seed+61,dimensions:[13.2,6.05,21]},
      {id:'workshop-roof-survey',kind:'material',source:'https://polyhaven.com/a/worn_corrugated_iron',license:'CC0-1.0',version:'1.8 m, measured transverse profile and registered pigment, roughness, metalness and residual normal',seed:layout.seed+817},
      {id:'bay-motor-works',kind:'building',source:'Original repair workshop',license:'Project original',version:'1',seed:layout.seed+61,dimensions:[11,5.55,19]},
      {id:'coastal-road-luminaires',kind:'lighting',source:'Original three utility streetlights and one workshop wall pack in src/world/settlement.ts',license:'Project original',version:'1',seed:layout.seed,count:4},
      {id:'workshop-service-stand',kind:'workshop-equipment',source:'Original skiff, outboard, cradle, shelter and open service bay in src/world/workshop.ts',license:'Project original',version:'1',seed:layout.seed,count:1},
      {id:'marina-windsock',kind:'wind-indicator',source:'Original segmented fabric and weather-driven posture in src/world/windsock.ts',license:'Project original',version:'1',seed:layout.seed,count:1},
      {id:'coastal-weathering',kind:'texture',source:'Original seeded line wear, siding exposure, standing-seam finish and drive-aisle wear in src/world/surfaces.ts and forecourt-wear.ts',license:'Project original',version:'1',seed:layout.seed,count:6},
      {id:'utility-line',kind:'utility',source:'Original poles, sagging conductors and transformer',license:'Project original',version:'1',seed:layout.seed+61,dimensions:[2.2,10.9,312],count:poles.length},
      {id:'timber-marina',kind:'dock',source:'Original timber pilings, slatted decks, slip fingers and fenders',license:'Project original',version:'1',seed:layout.seed+61,dimensions:[46.5,4.7,30]},
      {id:'world-surface-maps',kind:'texture',source:'Original deterministic canvas albedo/roughness/bump generators in src/world/surfaces.ts',license:'Project original',version:'1',seed:812,count:10},
      {id:'walk-brushed-concrete',kind:'texture',source:'https://polyhaven.com/a/brushed_concrete - provider hash and bytes in assets/materials.json',license:'CC0-1.0',version:'1k-jpg',seed:0,count:3},
      {id:'scanned-timber',kind:'texture',source:'https://polyhaven.com/a/wood_planks_grey',license:'CC0-1.0',version:'1k-pinned-sha256',seed:0,count:3},
      {id:'lot-aerial-asphalt',kind:'texture',source:'Poly Haven aerial_asphalt_01, gravel_floor_02 and sandy_gravel_02. Site-registered diffuse and normal/roughness/mineral fraction in assets/service-yard.json',license:'CC0-1.0',version:'3-site-registered',seed:0,count:5},
      {id:'polyhaven-asphalt-02',kind:'texture',source:'https://polyhaven.com/a/asphalt_02 — Rob Tuytel; acquisition manifest records hashes',license:'CC0-1.0',version:'1k-jpg',seed:0,count:3},
    ],
    update(env){
      wetness.value=env.wetness;
      updateWalkDeposits(env.wetness);
      claddingSun.value.copy(env.sunDirection);
      windsock.update(env);
      const night=env.weather==='night';
      nightFixtures.visible=night;lampGlass.emissiveIntensity=night?4.2:0;
      for(const [material,base]of original){
        const exposed=material===concrete||material===wood||material===darkWood;
        if(exposed){material.roughness=base.roughness*(1-env.wetness*.65);material.color.copy(base.color).multiplyScalar(1-env.wetness*.22);}
      }
    },
    dispose(){group.traverse(o=>{if(o instanceof Mesh)o.geometry.dispose();});},
  };
}
