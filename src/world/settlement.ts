import { BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Path, PlaneGeometry, Shape, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import type { WorldLayout, WorldSystem } from '../core/types';
import { seededRandom, smoothstep } from '../core/random';
import { batchStatic, box, quad, rod } from './geometry';
import { signTexture, surfaceMaterial, tintMaterial } from './surfaces';
import { materialTexture } from '../materials/textures';
import { forecourtFilletEdge, FORECOURT_CORNER_RADIUS, FORECOURT_MAX_Z, FORECOURT_MIN_Z } from './pavement';

const UP = new Vector3(0, 1, 0);

export function createSettlement(layout: WorldLayout): WorldSystem {
  const raw = new Group(); raw.name = 'Palmetto Bay — built environment';
  const rng = seededRandom(layout.seed + 61);
  const asphalt = surfaceMaterial('asphalt', { color: 0xc9cbc6, roughness: .98, bumpScale: .007 });
  const lotAsphalt = surfaceMaterial('asphalt', { color: 0xdedbd2, roughness: 1, seed: 2448, bumpScale: .013 });
  const oldPatch = surfaceMaterial('asphalt', { color: 0xa7aaa5, roughness: .93, seed: 415 });
  for (const m of [asphalt, lotAsphalt, oldPatch]) {
    m.map = materialTexture('asphalt_02', 'diff'); m.normalMap = materialTexture('asphalt_02', 'nor_gl');
    // The first render showed oversized specular aggregate and deep-looking grooves. Preserve the scan's
    // albedo/normal detail while keeping dry asphalt matte; wetness still changes the material explicitly.
    m.roughnessMap = null;m.roughness=.94;
    m.bumpMap = null; m.normalScale.set(.27,.27);
  }
  const concrete = surfaceMaterial('concrete');
  const white = new MeshStandardMaterial({ color: 0xe0dfca, roughness: .88 }); white.name = 'weathered-road-white';
  const yellow = new MeshStandardMaterial({ color: 0xc7ab54, roughness: .85 }); yellow.name = 'road-centre-ochre';
  const crackMat = new MeshStandardMaterial({ color: 0x424540, roughness: 1 }); crackMat.name = 'local-repair-seams';
  const soil = surfaceMaterial('concrete', { color: 0x8b805c, roughness: 1, seed: 1458 });
  const wood = surfaceMaterial('wood', { color: 0xd8d6cd, roughness: .98 });
  const darkWood = surfaceMaterial('wood', { color: 0x817a63, roughness: 1, seed: 748 });
  const siding = surfaceMaterial('siding');
  const roof = surfaceMaterial('metal', { color: 0xa2afa4, roughness: .72, bumpScale: .002 });
  const metal = new MeshStandardMaterial({ color: 0x7e8780, roughness: .63, metalness: .72 }); metal.name = 'galvanized-hardware';
  const trim = new MeshStandardMaterial({ color: 0x38574d, roughness: .72 }); trim.name = 'painted-marina-trim';
  const rubber = new MeshStandardMaterial({ color: 0x262b27, roughness: .95 }); rubber.name = 'rubber-dock-fenders';
  const glass = new MeshPhysicalMaterial({ color: 0x76999b, roughness: .16, metalness: .08, transparent: true, opacity: .64 }); glass.name = 'marina-window-glass';
  const interior = new MeshStandardMaterial({ color: 0x635e4c, roughness: .93 }); interior.name = 'unlit-interior-wood';

  const strip = (offset: number, width: number, z0: number, z1: number, y: number, material: MeshStandardMaterial, segments = Math.ceil((z1 - z0) / 2)) => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const z = z0 + (z1 - z0) * i / segments;
      for (const s of [-1, 1]) { const ragged=material===soil?s*(.12*Math.sin(z*.74)+.18*Math.sin(z*.13)):0;pos.push(layout.roadX(z) + offset + s * width / 2+ragged, y, z); uv.push((offset + s * width / 2) / 3, z / 3); }
      if (i < segments) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new Mesh(g, material); m.receiveShadow = true; raw.add(m); return m;
  };
  // A wide, flat brown overlay produced a triangular slab at the forecourt end in the chase view.
  // Only the actual granular pavement margins receive an overlay; alpha fades onto the graded ground.
  const gravel=soil.clone();gravel.name='graded-gravel-pavement-transition';gravel.color.set('#e4dbb7');gravel.map=materialTexture('sandy_gravel_02','diff');gravel.normalMap=materialTexture('sandy_gravel_02','nor_gl');gravel.bumpMap=null;gravel.normalScale.set(.30,.30);gravel.vertexColors=true;gravel.transparent=true;gravel.depthWrite=false;gravel.roughness=.96;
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
  strip(0, 8.45, -155, 155, 2.676, asphalt);
  for (const x of [-.13, .13]) strip(x, .085, -132, 132, 2.683, yellow);
  for (const x of [-3.43, 3.43]) strip(x, .11, -132, 132, 2.684, white);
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
  for (const z of [-126, -81, -32, 21, 112]) {
    strip(-1.5 + rng() * 3, 1.8 + rng() * .7, z, z + 5 + rng() * 7, 2.680, oldPatch, 4);
  }
  for (let z = -129; z < 132; z += 9) {
    box(raw, [.11, .027, .15], [layout.roadX(z), 2.70, z], yellow, .018);
  }
  for (let z = -70; z < 106; z += 2) {
    if ((z > 65 && z < 79) || (z > -18 && z < -6)) continue;
    const x = layout.roadX(z);
    const curb = box(raw, [.19, .22, 2.025], [x + 4.5, 2.736, z], concrete, .035);
    const sidewalk = box(raw, [1.65, .13, 2], [x + 5.42, 2.745, z], concrete, .017);
    const angle = Math.atan2(layout.roadX(z + .5) - layout.roadX(z - .5), 1);
    curb.rotation.y = sidewalk.rotation.y = angle;
  }

  // Parking lot: real stalls and an open east entry, with localized repairs and cracks.
  {
    // Match the actual curved roadside. The initial four-corner lot left an unnaturally straight dirt wedge.
    const p:number[]=[],uv:number[]=[],index:number[]=[];
    for(let i=0;i<=32;i++){const z=-54+i*2;for(const x of[-71,layout.roadX(z)-4.19]){p.push(x,2.69,z);uv.push(x/3,z/3);}if(i<32){const k=i*2;index.push(k,k+2,k+1,k+1,k+2,k+3);}}
    const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(p,3));g.setAttribute('uv',new Float32BufferAttribute(uv,2));g.setIndex(index);g.computeVertexNormals();const lot=new Mesh(g,lotAsphalt);lot.receiveShadow=true;raw.add(lot);
    const pairs:Array<[[number,number],[number,number]]>=[],edge=layout.roadX(10)-4.19;
    for(let x=-71;x<=edge;x+=.7)pairs.push([[x,9.98],[x,10.64+.09*Math.sin(x*1.4)]]);
    pairs.push([[edge,9.98],[edge,10.64]]);gravelRibbon(pairs);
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
      for(const x of[edge.outerX,edge.innerX]){positions.push(x,y,z);uvs.push(x/3,z/3);}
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
  quad(raw, [[-44, 2.692, -18], [-44, 2.692, -6], [layout.roadX(-6) - 3.5, 2.692, -6], [layout.roadX(-18) - 3.5, 2.692, -18]], asphalt, [4, 3]);
  for (let z = -49; z < -11; z += 2.75) {
    box(raw, [5.15, .006, .085], [-64.8, 2.699, z], white);
    box(raw, [.24, .13, 1.72], [-67, 2.76, z + 1.36], concrete, .04);
  }
  for (let z = -3; z < 8; z += 2.75) {
    box(raw, [5.1, .006, .085], [-64.7, 2.699, z], white);
  }
  for (const [x, z, w, d] of [[-57, -11, 7, 4], [-61, -40, 3.5, 5], [-48, -5, 5, 2.3]]) {
    quad(raw, [[x - w / 2, 2.694, z - d / 2], [x - w / 2 - .13, 2.694, z + d / 2], [x + w / 2, 2.694, z + d / 2 + .3], [x + w / 2 + .15, 2.694, z - d / 2]], oldPatch, [w / 4, d / 4]);
  }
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
    box(parent, [w, .065, .04], [x, y, z + .13], white);
    box(parent, [w + .34, .09, .27], [x, y - h / 2 - .1, z + .12], trim, .015);
  }
  function building(parent: Group, width: number, depth: number, height: number, position: [number, number, number], rotation: number, service = false) {
    const b = new Group(); b.position.set(...position); b.rotation.y = rotation; parent.add(b);
    const cladding = service ? tintMaterial(siding, 0xc2c0a8) : siding;
    box(b, [width + .2, .38, depth + .2], [0, -.1, 0], concrete, .03);
    box(b, [width, height, .2], [0, height / 2, -depth / 2], cladding);
    box(b, [.2, height, depth], [-width / 2, height / 2, 0], cladding);
    box(b, [.2, height, depth], [width / 2, height / 2, 0], cladding);
    const openings = service ? [{x:6.2,w:1.55,lo:1.25,hi:2.55}] : [
      ...[-7.2,-3.8,3.8,7.2].map(x=>({x,w:2.1,lo:1.155,hi:2.805})),
      {x:0,w:1.6,lo:0,hi:2.25},
    ];
    const frontShape=new Shape();frontShape.moveTo(-width/2,0);frontShape.lineTo(width/2,0);frontShape.lineTo(width/2,height);frontShape.lineTo(-width/2,height);frontShape.closePath();
    for(const aperture of openings){
      // Door starts a millimetre above the foundation so its contour remains a valid internal hole.
      const p=new Path();const lo=Math.max(.001,aperture.lo);p.moveTo(aperture.x-aperture.w/2,lo);p.lineTo(aperture.x-aperture.w/2,aperture.hi);p.lineTo(aperture.x+aperture.w/2,aperture.hi);p.lineTo(aperture.x+aperture.w/2,lo);p.closePath();frontShape.holes.push(p);
    }
    const front=new Mesh(new ExtrudeGeometry(frontShape,{depth:.16,bevelEnabled:false}),cladding);front.position.z=depth/2-.08;front.castShadow=front.receiveShadow=true;b.add(front);
    box(b, [width - .3, .15, depth - .3], [0, .22, 0], wood);
    box(b, [width - .3, .12, depth - .3], [0, height - .15, 0], interior);
    // Fine overlapping siding edges have actual geometry and correct silhouette/contact.
    for (let y = .3; y < height; y += .21) {
      const cuts=openings.filter(o=>y>=o.lo-.025&&y<=o.hi+.025).sort((a,b)=>a.x-b.x);let cursor=-width/2;
      for(const cut of [...cuts,{x:width/2,w:0,lo:0,hi:0}]){
        const end=cut.x-cut.w/2;if(end>cursor+.01)box(b,[end-cursor,.027,.037],[(end+cursor)/2,y,depth/2+.105],cladding);cursor=cut.x+cut.w/2;
      }
      box(b, [width + .02, .027, .037], [0, y, -depth / 2 - .105], cladding);
      box(b, [.037, .027, depth], [-width / 2 - .105, y, 0], cladding);
      box(b, [.037, .027, depth], [width / 2 + .105, y, 0], cladding);
    }
    for (const x of [-width / 2, width / 2]) for (const z of [-depth / 2, depth / 2]) box(b, [.2, height + .05, .22], [x, height / 2, z], trim, .012);
    const ridge = height + (service ? 1.65 : 2.15), eave = height + .05, over = .5;
    const w = width / 2 + over, d = depth / 2 + over;
    // Two opaque roof shells. Ribbed standing seams are separate low-profile geometry.
    quad(b, [[-w, eave, d], [w, eave, d], [w, ridge, 0], [-w, ridge, 0]], roof, [width / 2, depth / 2]);
    quad(b, [[-w, ridge, 0], [w, ridge, 0], [w, eave, -d], [-w, eave, -d]], roof, [width / 2, depth / 2]);
    for (const sign of [-1, 1]) {
      for (let x = -w; x < w; x += .53) rod(b, new Vector3(x, ridge + .015, 0), new Vector3(x, eave + .015, sign * d), .018, roof, .018, 5);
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
      for (const x of [-7.2, -3.8, 3.8, 7.2]) windowUnit(b, x, 1.98, depth / 2 + .12, 2.1, 1.65);
      for (const x of [-6, 0, 6]) { const back = new Group(); back.rotation.y = Math.PI; b.add(back); windowUnit(back, x, 2.0, depth / 2 + .12, 1.8, 1.5); }
      for(const dx of[-.73,.73])box(b,[.14,2.25,.18],[dx,1.125,depth/2+.15],trim,.018);
      box(b,[1.32,.64,.18],[0,.32,depth/2+.15],trim,.018);box(b,[1.32,.13,.18],[0,2.185,depth/2+.15],trim,.018);
      box(b, [1.29, 1.48, .025], [0, 1.45, depth / 2 + .26], glass);
      box(b, [.045, .55, .08], [.5, 1.05, depth / 2 + .3], metal, .01);
      // Full-length porch, repeated structural posts, rafters and shallow metal canopy.
      box(b, [width + 1, .22, 3.15], [0, .03, depth / 2 + 1.56], wood, .025);
      for (let x = -width / 2; x <= width / 2; x += width / 5) {
        box(b, [.18, 3.1, .18], [x, 1.6, depth / 2 + 2.8], white, .02);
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
      // Two workshop roll-up doors and a small side office.
      for (const x of [-4.5, .3]) {
        box(b, [4.0, 2.85, .15], [x, 1.43, depth / 2 + .13], trim, .018);
        box(b, [3.74, 2.63, .04], [x, 1.39, depth / 2 + .24], metal);
        for (let y = .2; y < 2.7; y += .17) box(b, [3.72, .025, .034], [x, y, depth/2+.27], trim);
      }
      windowUnit(b, 6.2, 1.9, depth/2+.12,1.55,1.3);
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
  // Picnic tables have real leg structure and seats, on the marina side of the road.
  for(const [x,z]of[[-11,34],[-12,82]]){
    const p=new Group();p.position.set(x,layout.heightAt(x,z),z);p.rotation.y=.3;raw.add(p);
    box(p,[1.8,.085,.76],[0,.78,0],wood,.02);
    for(const dz of[-.67,.67])box(p,[1.9,.065,.25],[0,.45,dz],wood,.015);
    for(const dx of[-.58,.58])for(const sign of[-1,1])rod(p,new Vector3(dx,.05,sign*.64),new Vector3(dx,.75,-sign*.25),.04,metal);
  }

  const group=batchStatic(raw);
  const opaqueMaterials=new Set<MeshStandardMaterial>();group.traverse(o=>{if(o instanceof Mesh&&o.material instanceof MeshStandardMaterial&&!o.material.transparent)opaqueMaterials.add(o.material);});
  const original=new Map([...opaqueMaterials].map(m=>[m,{roughness:m.roughness,color:m.color.clone()}]));
  return {
    group,
    assets:[
      {id:'coastal-road',kind:'road',source:'Original procedural geometry and material maps in src/world/settlement.ts',license:'Project original',version:'1',seed:layout.seed+61,dimensions:[6.9,.22,330]},
      {id:'service-lot',kind:'parking-lot',source:'Original authored-scale geometry, repairs and markings',license:'Project original',version:'1',seed:layout.seed+61,dimensions:[31,.15,64]},
      {id:'tidehouse-marina',kind:'building',source:'Original timber/coastal architecture',license:'Project original',version:'1',seed:layout.seed+61,dimensions:[13.2,6.05,21]},
      {id:'bay-motor-works',kind:'building',source:'Original repair workshop',license:'Project original',version:'1',seed:layout.seed+61,dimensions:[11,5.55,19]},
      {id:'utility-line',kind:'utility',source:'Original poles, sagging conductors and transformer',license:'Project original',version:'1',seed:layout.seed+61,dimensions:[2.2,10.9,312],count:poles.length},
      {id:'timber-marina',kind:'dock',source:'Original timber pilings, slatted decks, slip fingers and fenders',license:'Project original',version:'1',seed:layout.seed+61,dimensions:[46.5,4.7,30]},
      {id:'world-surface-maps',kind:'texture',source:'Original deterministic canvas albedo/roughness/bump generators in src/world/surfaces.ts',license:'Project original',version:'1',seed:812,count:10},
      {id:'polyhaven-asphalt-02',kind:'texture',source:'https://polyhaven.com/a/asphalt_02 — Rob Tuytel; acquisition manifest records hashes',license:'CC0-1.0',version:'1k-jpg',seed:0,count:3},
    ],
    update(env){
      for(const [material,base]of original){
        const exposed=material===asphalt||material===lotAsphalt||material===oldPatch||material===concrete||material===wood;
        if(exposed){material.roughness=base.roughness*(1-env.wetness*.65);material.color.copy(base.color).multiplyScalar(1-env.wetness*.22);}
      }
    },
    dispose(){group.traverse(o=>{if(o instanceof Mesh)o.geometry.dispose();});},
  };
}
