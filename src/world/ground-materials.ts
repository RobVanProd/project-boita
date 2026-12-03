import binder from '../../assets/service-yard-binder.json';
import strip from '../../assets/service-yard-paint.json';
import { Color, DoubleSide } from 'three';
import { MeshStandardNodeMaterial, type Node } from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, normalMap, normalWorldGeometry, positionWorld, texture, uv, vec2, vec3 } from 'three/tsl';
import { materialResponse, materialTexture, serviceYardPaintTexture, serviceYardTexture } from '../materials/textures';

// The packed response stores the original OpenGL normal XY and perceptual
// roughness as linear data. Reconstruct Z before filtering the tangent lobes.
export function scanNormal(response:Node) {
  const xy=response.rg.mul(2).sub(1);
  return vec3(xy,float(1).sub(xy.dot(xy)).max(.0001).sqrt());
}

export function asphaltFinish(use:'lane'|'turn'|'repair'|'yard'|'cut',wetness:Node) {
  const mat=new MeshStandardNodeMaterial({metalness:0,roughness:1});
  const yard=use==='yard';
  // Register both scales to the road, including the physical origins of each scan.
  const fineUV=yard?positionWorld.xz.div(3):uv();
  const coarseUV=yard?positionWorld.xz.add(vec2(73,59)).div(vec2(40,74)):positionWorld.xz.add(vec2(3.7,-9.6)).div(30);
  const fine=texture(materialResponse('asphalt_02'),fineUV);
  const broad=texture(yard?serviceYardTexture('response'):materialResponse('aerial_asphalt_01','2k'),coarseUV);
  const base=yard?texture(serviceYardTexture('albedo'),coarseUV).rgb:
    texture(materialTexture('asphalt_02','diff'),fineUV).rgb;
  // The yard photo composite records settled gravel coverage in response alpha.
  // Less binder is visible through swept-in gravel, even after rain.
  const mineral=yard?broad.a.mul(2).sub(1).clamp():float(0);
  // The photo's archived luma is stored in the top half of alpha. Centre it
  // at the actual asphalt source median (approximately 0.36 sRGB).
  const stain=yard?float(0):broad.a.mul(2).sub(1.38).clamp(-.33,.46);
  // The 50 mm yard pigment map cannot resolve exposed aggregate. Recover the
  // registered scan's unit-mean fine reflectance only where binder is exposed.
  const grain=yard?mix(fine.a.mul(255).sub(binder.alphaZero).mul(binder.linearGain/binder.alphaSteps),float(1),mineral).mul(binder.oldMean):float(1);
  const mask=attribute('color','vec3');
  const polishing=use==='lane'?mask.r:float(use==='repair'?.18:0);
  const dust=use==='lane'?mask.g:mineral;
  const repair=use==='repair'?mask.r:float(use==='cut'?.66:1);
  const dryTone=stain.mul(yard?.14:.76).add(1).mul(grain)
    .mul(polishing.mul(-.14).add(1)).mul(repair);
  const dryRough=mix(fine.b,broad.b,yard?mineral.mul(.37).add(.6):float(.20)).sub(polishing.mul(.105)).add(dust.mul(.035));
  // Lower, burnished wheel tracks retain a more continuous film than raised grit.
  const film=wetness.mul(float(.63).add(polishing.mul(.27)).sub(dust.mul(.15)).sub(stain.mul(.20))).clamp();
  // Damp aggregate in the parking bays keeps more of its scanned slope
  // distribution. Retain the absorbed moisture and reduce surface smoothing.
  const opticalFilm=yard?film.mul(.5):film;
  const dryBase=base.mul(yard?.78:.67).mul(dryTone);
  const dryColor=yard?dryBase:mix(dryBase,dryBase.mul(vec3(1.15,1.11,1.02)),dust);
  mat.colorNode=dryColor.mul(film.mul(-.44).add(1));
  mat.roughnessNode=mix(dryRough,float(.185),opticalFilm).clamp(.16,.99);
  const n=scanNormal(fine).xy.mul(mineral.mul(-.40).add(.75)).add(scanNormal(broad).xy.mul(mineral.mul(.44).add(.26))).mul(polishing.mul(-.25).add(1)).mul(opticalFilm.mul(-.38).add(1));
  let relief=n;
  if(yard) {
    // Paint follows the same pavement surface. The pinned mask records broken
    // pigment on raised aggregate and burial below wheel-stop shell deposits.
    const [x0,z0,x1,z1]=strip.boundsXZ;
    const st=positionWorld.xz.sub(vec2(x0,z0)).div(vec2(x1-x0,z1-z0)).clamp();
    const cover=texture(serviceYardPaintTexture(),st).r;
    const pigment=new Color('#'+strip.binderSRGB),paint=vec3(pigment.r,pigment.g,pigment.b);
    mat.colorNode=mix(mat.colorNode,paint.mul(wetness.mul(-.24).add(1)),cover);
    mat.roughnessNode=mix(mat.roughnessNode,mix(float(.88),float(.29),wetness.mul(.5)),cover);
    relief=n.mul(cover.mul(-.17).add(1));
  }
  mat.normalNode=normalMap(vec3(relief,1).normalize().mul(.5).add(.5));
  mat.name=({lane:'travel-worn-road-asphalt',turn:'turnaround-road-asphalt',yard:'service-yard-aerial-asphalt',repair:'road-aggregate-repairs',cut:'cut-asphalt-edge'})[use];
  return mat;
}

export function sidewalkFinish(wetness:Node,roadSurfaceY:number) {
  const mat=new MeshStandardNodeMaterial({roughness:1,metalness:0,side:DoubleSide});
  mat.name='walk-brushed-concrete';
  const base=texture(materialTexture('brushed_concrete','diff'),uv()).rgb;
  const response=texture(materialResponse('brushed_concrete'),uv());
  // Exposure at slab edges and joints, shoe polishing in the middle, and
  // water that wicks into the pores all affect the same material interface.
  const shade=attribute('color','vec3').r;
  const runoff=mx_noise_float(positionWorld.xz.mul(.36)).mul(.5).add(.5);
  const margin=float(1).sub(shade).mul(2).clamp();
  const lateral=positionWorld.x.sub(positionWorld.z.div(108).sin().mul(9).add(-34));
  const track=lateral.sub(5.30).add(runoff.sub(.5).mul(.23)).abs().smoothstep(.20,.75).oneMinus();
  const film=wetness.mul(float(.49).add(margin.mul(.26)).add(runoff.mul(.13))).clamp();
  // Absorbed rain darkens the whole porous pour. A coherent water film also
  // needs a supporting surface. The wall drains and its bottom remains exposed
  // to gutter splash, while the upward cap and slab retain their old response.
  const vertical=normalWorldGeometry.y.abs().smoothstep(.20,.85).oneMinus();
  const splash=positionWorld.y.sub(roadSurfaceY).smoothstep(.012,.09).oneMinus();
  const retention=mix(float(1),splash.mul(.34).add(.2),vertical);
  const surfaceFilm=film.mul(retention);
  mat.colorNode=base.mul(shade.mul(.69).add(.31)).mul(runoff.sub(.5).mul(.13).add(1))
    .mul(track.mul(.04).add(1)).mul(film.mul(-.39).add(1));
  mat.roughnessNode=mix(response.b.sub(track.mul(.047)).add(margin.mul(.029)),float(.24),surfaceFilm).clamp(.17,.99);
  const normal=scanNormal(response);
  mat.normalNode=normalMap(normal.mul(.5).add(.5),vec2(float(.68).sub(track.mul(.09)).sub(surfaceFilm.mul(.21))));
  return mat;
}
