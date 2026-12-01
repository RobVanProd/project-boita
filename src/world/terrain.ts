import { BufferAttribute, Color, Group, Mesh, PlaneGeometry, IcosahedronGeometry, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { color, float, Fn, mix, mx_noise_float, normalMap, positionLocal, positionPrevious, positionWorld, smoothstep, texture, vec2, vec3, uniform } from 'three/tsl';
import type { WorldLayout, WorldSystem } from '../core/types';
import { seededRandom } from '../core/random';
import { materialTexture } from '../materials/textures';
import { staticInstancePreviousPosition } from '../renderer/instance-motion';

export function createTerrain(layout: WorldLayout): WorldSystem {
  const group = new Group(); group.name = 'coastal-terrain';
  const wetness = uniform(0);
  const grass = materialTexture('leafy_grass', 'diff');
  const sparse = materialTexture('sparse_grass', 'diff');
  const sand = materialTexture('sandy_gravel_02', 'diff');
  const grassNormal = materialTexture('leafy_grass', 'nor_gl');
  const sparseNormal = materialTexture('sparse_grass', 'nor_gl');
  const sandNormal = materialTexture('sandy_gravel_02', 'nor_gl');
  const grassRough = materialTexture('leafy_grass', 'rough');
  const sandRough = materialTexture('sandy_gravel_02', 'rough');
  const p = positionWorld;
  const shore = p.z.div(101).sin().mul(10).add(p.z.div(29).sin().mul(2.4)).add(15);
  const inland = shore.sub(p.x);
  const road = p.z.div(108).sin().mul(9).add(-34);
  const shoulder = p.x.sub(road).abs();
  const macro = mx_noise_float(p.xz.mul(0.024));
  const dryShore = smoothstep(5, 20, inland.add(macro.mul(5)));
  const shoulderGrass = smoothstep(5.2, 8.5, shoulder.add(mx_noise_float(p.xz.mul(0.3)).mul(1.1)));
  const biome = dryShore.mul(shoulderGrass);
  const grassUV = p.xz.div(2);
  const sparseUV = p.xz.div(2).add(vec2(0.37,0.61));
  const sandUV = p.xz.div(2.5);
  const material = new MeshStandardNodeMaterial({roughness:0.91, metalness:0});
  const sparseAmount = smoothstep(-0.30,0.45,macro).mul(0.40);
  // The scan includes trampled dry litter. A restrained regrowth tint restores
  // green leaf albedo while the separate sparse-soil patches retain dry browns.
  const regrowth=texture(grass,grassUV).rgb.mul(vec3(0.62,0.93,0.48));
  const grassColor = mix(regrowth,texture(sparse,sparseUV).rgb,sparseAmount);
  const sandColor = texture(sand, sandUV).rgb.mul(color('#e4dbb7'));
  const macroVariation = macro.mul(0.12).add(0.97);
  const tidalWet = float(1).sub(smoothstep(-0.2, 1.6, p.y));
  const damp = tidalWet.max(wetness.mul(0.75));
  material.colorNode = mix(sandColor, grassColor, biome).mul(macroVariation).mul(float(1).sub(damp.mul(0.3)));
  const landNormal=mix(texture(grassNormal,grassUV),texture(sparseNormal,sparseUV),sparseAmount);
  // Both turf layers share the leafy-ground roughness. This keeps the complete
  // lighting shader within WebGPU's baseline 16 sampled-texture limit.
  const landRough=texture(grassRough,grassUV).r;
  material.normalNode = normalMap(mix(texture(sandNormal,sandUV),landNormal,biome),vec2(0.45));
  material.roughnessNode = mix(texture(sandRough,sandUV).r,landRough,biome).mul(0.25).add(0.65).sub(damp.mul(0.3));

  // Near grid spacing is 1.30 × 1.65 m; outer patches use coarser sampling of
  // the same height field. Runtime terrain LOD and stitched transitions are absent.
  const makePatch = (width:number, depth:number, sx:number, sz:number, cx:number, cz:number, name:string) => {
    const g = new PlaneGeometry(width,depth,sx,sz); g.rotateX(-Math.PI/2);g.translate(cx,0,cz);
    const a = g.getAttribute('position') as BufferAttribute;
    const uv=g.getAttribute('uv') as BufferAttribute;
    for(let i=0;i<a.count;i++){
      a.setY(i,layout.heightAt(a.getX(i),a.getZ(i)));
      // Tangent basis follows the same world X/Z axes as all material layers.
      uv.setXY(i,a.getX(i),a.getZ(i));
    }
    uv.needsUpdate=true;
    a.needsUpdate=true;g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();
    const mesh=new Mesh(g,material);mesh.name=name;mesh.receiveShadow=true;group.add(mesh);
  };
  makePatch(520,660,400,400,-8,0,'graded-terrain-and-seabed');
  makePatch(450,1700,100,220,-493,0,'inland-extension');
  makePatch(380,620,100,160,-78,-640,'north-headland');
  makePatch(380,620,100,160,-78,640,'south-headland');

  const rng=seededRandom(layout.seed+43);
  const rockMaterial = new MeshStandardNodeMaterial({color:'#817d6d',roughness:0.96});
  // r181's instance stage only transforms the current vertex. Retain the same
  // fixed instance transform for history so stationary stones report zero motion.
  rockMaterial.positionNode = Fn(() => {
    const base = positionLocal.toVar();
    positionPrevious.assign(staticInstancePreviousPosition(base));
    return base;
  })();
  const rocks=new InstancedMesh(new IcosahedronGeometry(1,2),rockMaterial,210);
  const m=new Matrix4(),q=new Quaternion(),s=new Vector3(),v=new Vector3();
  let count=0;
  for(let i=0;i<210;i++) {
    const z=-290+rng()*580,x=layout.shoreX(z)-1.0-rng()*8;
    if(z>32&&z<87)continue;
    const size=0.13+Math.pow(rng(),3)*1.1;
    v.set(x,layout.heightAt(x,z)+size*0.16,z);s.set(size*(1.3+rng()),size*(0.4+rng()*0.5),size);
    q.setFromAxisAngle(new Vector3(0,1,0),rng()*Math.PI*2);m.compose(v,q,s);rocks.setMatrixAt(count,m);
    rocks.setColorAt(count,new Color().setHSL(0.10,0.07+rng()*0.08,0.36+rng()*0.18));count++;
  }
  rocks.count=count;rocks.castShadow=true;rocks.receiveShadow=true;rocks.name='tidal-stones';rocks.computeBoundingSphere();group.add(rocks);
  return { group, update:e=>{wetness.value=e.wetness;}, assets:[
    {id:'coastal-terrain',kind:'terrain',source:'Original authored height field and grade masks',license:'Project original',version:'1',seed:layout.seed,dimensions:[970,30,1900]},
    {id:'terrain-grass-pbr',kind:'material',source:'https://polyhaven.com/a/leafy_grass',license:'CC0-1.0',version:'1k-pinned-sha256',seed:0},
    {id:'terrain-sparse-grass-pbr',kind:'material',source:'https://polyhaven.com/a/sparse_grass',license:'CC0-1.0',version:'1k-pinned-sha256',seed:0},
    {id:'terrain-sand-pbr',kind:'material',source:'https://polyhaven.com/a/sandy_gravel_02',license:'CC0-1.0',version:'1k-pinned-sha256',seed:0},
    {id:'tidal-stones',kind:'props',source:'Original procedural geometry',license:'Project original',version:'1',seed:layout.seed+43,count},
  ]};
}
