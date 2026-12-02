import { BufferGeometry, CatmullRomCurve3, Color, Float32BufferAttribute, Vector3 } from 'three';
import { seededRandom } from '../core/random';
import { PlantGeometry } from './geometry';
import type { PlantVariant } from './species';

interface LeafMass { center: Vector3; radius: number; depth: number; heading: number; length: number }
interface Shoot { base:Vector3; direction:Vector3 }
const STEM_U=250/512, STEM_V=24/512;

/** Put a vertex at the atlas stem so the wind deforms the sprig and the wood
 * beneath it at the same position. The existing card corners and UVs stay put. */
function attachCards(leaves:BufferGeometry,height:number){
  const corners=leaves.getAttribute('position').count, cards=corners/4;
  const indices:number[]=[];
  for(const [name,source] of Object.entries(leaves.attributes)){
    const stride=source.itemSize;
    const values=new Float32Array((corners+cards)*stride);
    values.set(source.array);
    for(let i=0;i<cards;i++){
      for(let c=0;c<stride;c++){
        const a=4*i*stride+c, b=a+stride, d=a+3*stride;
        values[(corners+i)*stride+c]=values[a]*(1-STEM_U-STEM_V)+values[b]*STEM_U+values[d]*STEM_V;
      }
    }
    leaves.setAttribute(name,new Float32BufferAttribute(values,stride));
  }
  const bend=leaves.getAttribute('bend'),position=leaves.getAttribute('position');
  for(let i=0;i<cards;i++){
    const a=4*i,b=a+1,c=a+2,d=a+3,stem=corners+i;
    bend.setX(stem,Math.max(0,Math.min(1,position.getY(stem)/height)));
    indices.push(a,b,stem,b,d,stem,d,a,stem,b,c,d);
  }
  leaves.setIndex(indices);
}

/** Grow shared laterals towards groups of nearby leafy shoots. The last section
 * enters the stem painted on the twig card in its own direction of growth. */
function connectShoots(wood:PlantGeometry, root:Vector3, shoots:Shoot[], bark:Color) {
  if (shoots.length === 1) {
    const {base,direction} = shoots[0];
    const neck = base.clone().addScaledVector(direction, -Math.min(.12, root.distanceTo(base)*.28));
    wood.tube([root,root.clone().lerp(neck,.56),neck,base], [.009,.007,.0055,.0045], bark, 4);
    return;
  }
  const min=shoots[0].base.clone(), max=min.clone(), mean=new Vector3();
  for(const shoot of shoots){min.min(shoot.base);max.max(shoot.base);mean.add(shoot.base);}
  mean.divideScalar(shoots.length);
  const span=max.sub(min);
  const axis=span.x>=span.y && span.x>=span.z?'x':span.y>=span.z?'y':'z';
  shoots.sort((a,b)=>a.base[axis]-b.base[axis]);
  const middle=Math.ceil(shoots.length/2);
  for(const batch of [shoots.slice(0,middle),shoots.slice(middle)]){
    if(batch.length===1){connectShoots(wood,root,batch,bark);continue;}
    const tip=new Vector3();
    for(const shoot of batch)tip.add(shoot.base);
    tip.divideScalar(batch.length);
    // Keep the split inside the occupied crown and provide a short shared
    // leader before the next fork. Cross-sectional area follows shoot count.
    const fork=root.clone().lerp(tip,.63), shoulder=root.clone().lerp(fork,.52);
    shoulder.addScaledVector(tip.clone().sub(mean),-.07);
    const radius=.009*Math.sqrt(batch.length);
    wood.tube([root,shoulder,fork],[radius,radius*.89,radius*.77],bark,5);
    connectShoots(wood,fork,batch,bark);
  }
}

/** Open-grown, forked woodland and wind-swept forms of the same coastal live oak. */
export function makeLiveOak(seed: number, reduced: boolean, connectedCrown = false): PlantVariant {
  const rng = seededRandom(seed), habit = seed % 3;
  const height = [8.7, 7.3, 8.1][habit] * (.95 + rng() * .12);
  const reach = height * [.58, .82, .72][habit];
  const sweep = rng() * Math.PI * 2, wood = new PlantGeometry(height, .97, connectedCrown), foliage = new PlantGeometry(height);
  const bark = new Color(['#756c56', '#665e4f', '#787161'][habit]);
  function limb(points:Vector3[], radii:number[], sides:number, roughness=0) {
    if(!connectedCrown || points.length<3){wood.tube(points,radii,bark,sides,roughness);return;}
    const steps=(points.length-1)*4, smooth=new CatmullRomCurve3(points).getPoints(steps);
    const thickness=smooth.map((_,i)=>{
      const u=i/4, j=Math.floor(u);
      return radii[j]+((radii[j+1]??radii[j])-radii[j])*(u-j);
    });
    wood.tube(smooth,thickness,bark,Math.max(sides,8),roughness*.7);
  }
  const point = (from: Vector3, azimuth: number, distance: number, lift: number) =>
    from.clone().add(new Vector3(Math.cos(azimuth) * distance, lift, Math.sin(azimuth) * distance));
  // The trunk terminates in a major fork. Lower scaffold limbs arise at
  // different heights along the same curved stem and continue into the crown.
  const base = new Vector3(0, -.20, 0);
  const knee = point(base, sweep + .8, .18, height * .16);
  const fork = point(knee, sweep, [.13, .39, .77][habit], height * [.23, .11, .16][habit]);
  const girth = height * [.046, .062, .053][habit];
  limb([base, knee, fork], [girth * 1.54, girth, girth * .83], 8, .13);
  for (let i = 0; i < 5; i++) {
    const a = sweep + (i + rng() * .55) * Math.PI * 2 / 5;
    const buttress = point(base, a, girth * 1.30, .28);
    wood.tube([knee.clone().lerp(base, .54), buttress, point(base, a, girth * (2.1 + rng() * .75), -.13)],
      [girth * .51, girth * .38, .035], bark, 5, .09);
  }

  const masses: LeafMass[] = [];
  const limbs = [4, 6, 5][habit];
  for (let i = 0; i < limbs; i++) {
    const a = sweep + i * Math.PI * 2 / limbs + (rng() - .5) * .73;
    const leader = i === 0 || (habit === 0 && i === 2);
    const len = reach * (leader ? .52 : .83 + rng() * .39) * (1 + (habit === 2 ? .30 : .09) * Math.cos(a - sweep));
    const takeoff = leader ? fork : knee.clone().lerp(fork, .05 + rng() * .93);
    const elbow = point(takeoff, a - .26 + rng() * .52, len * .37, height * (leader ? .27 : .07 + rng() * .14));
    const wrist = point(elbow, a + (rng() - .5) * .8, len * .39, height * (leader ? .18 : -.06 + rng() * .14));
    const tip = point(wrist, a + (rng() - .5) * .66, len * .25, height * (.10 + rng() * .11));
    const scaffold = new CatmullRomCurve3([takeoff, elbow, wrist, tip]);
    limb(scaffold.getPoints(6), [girth * (leader ? .82 : .60), girth * .55, girth * .49,
      girth * .39, girth * .31, girth * .21, .065], reduced ? 5 : 6, .09);

    // Inner laterals retain a shaded lower tier between the outer sprays
    // and the top of the leader. Their tips turn back towards neighbouring limbs.
    const inward = a + (i % 2 ? -1 : 1) * (1.72 + rng() * .53);
    const inside = point(elbow, inward, reach * (.13 + rng() * .15), height * (.13 + rng() * .08));
    const spray = point(inside, inward + .36, reach * .14, height * .08);
    limb([elbow, inside, spray], [girth * .24, girth * .12, .023], reduced ? 4 : 5);
    masses.push({center: spray, radius: reach * .34, depth: reach * .29, heading: inward, length: 1.05});

    for (let j = 0; j < 4; j++) {
      const forkHeading = a + (j % 2 === 0 ? -1 : 1) * (.57 + rng() * .88);
      const stem = j < 2 ? elbow.clone().lerp(wrist, .23 + rng() * .62) : wrist.clone().lerp(tip, .36 + rng() * .56);
      const forkReach = reach * (.24 + rng() * .27);
      const inner = point(stem, forkHeading, forkReach * .48, height * (.025 + rng() * .077));
      const outer = point(inner, forkHeading + (rng() - .5) * .75, forkReach * .52, height * (.06 + rng() * .119));
      if (reduced && j >= 2) wood.tube([stem, outer], [girth * .23, .021], bark, 4);
      else {
        let attached=stem;
        if(connectedCrown){
          // The lateral originates on the curved scaffold; its crown stays at
          // the measured location even where the old chord missed the wood.
          const nearby=scaffold.getPoints(36);
          attached=nearby.reduce((best,p)=>p.distanceToSquared(stem)<best.distanceToSquared(stem)?p:best,nearby[0]);
        }
        limb([attached, inner, outer], [girth * .23, girth * .12, .021], reduced ? 4 : 5, .08);
      }
      const radius = reach * (.23 + rng() * .13);
      masses.push({center: outer, radius, depth: radius * (.49 + rng() * .31), heading: forkHeading, length: 1.2 + rng() * .34});
      if (j < 2) {
        const innerTip = point(inner, forkHeading + 1.48, radius * .72, radius * .52);
        if (!reduced) wood.tube([inner, innerTip], [.065, .016], bark, 4);
        masses.push({center: innerTip, radius: radius * .83, depth: radius * .48, heading: forkHeading + 1.48, length: 1.21});
      }
    }
  }

  const palette = ['#485c35', '#536b3c', '#5d7340', '#637747'].map(tone => new Color(tone));
  const count = reduced ? 400 : 670;
  const guides: Vector3[] = [];
  const shoots=connectedCrown?masses.map(()=>[] as Shoot[]):null;
  for (let i = 0; i < count; i++) {
    const m = masses[i % masses.length], a = rng() * Math.PI * 2, v = rng() * 2 - 1, r = Math.cbrt(rng());
    const horizontal = Math.sqrt(1 - v * v), along = Math.cos(a) * horizontal, across = Math.sin(a) * horizontal;
    const p = point(m.center, m.heading, along * r * m.radius * m.length, v * r * m.depth);
    p.addScaledVector(new Vector3(-Math.sin(m.heading), 0, Math.cos(m.heading)), across * r * m.radius);
    // Approximate sky exposure once, on the CPU. Overlapping leaf masses above
    // a twig shade it; exposed tips keep their brighter upper-surface colour.
    let cover = 0;
    for (const other of masses) {
      const h = other.center.y + other.depth * .75 - p.y;
      if (h <= 0) continue;
      const d2 = (p.x - other.center.x) ** 2 + (p.z - other.center.z) ** 2;
      const radius = other.radius;
      cover += Math.max(0, 1 - d2 / (radius * radius * 1.65)) * Math.min(1, h / (radius + .6));
    }
    const shade = .58 + .49 / (1 + cover * .92);
    const tint = palette[(i + habit) % palette.length].clone().multiplyScalar(shade * (.96 + rng() * .10));
    const size = .99 + rng() * .48;
    const guide = p.clone().sub(m.center); guide.y = guide.y * 1.8 + m.depth * .45;
    guides.push(guide.normalize());
    foliage.cluster(p, size * (1.12 + rng() * .16), size * (.73 + rng() * .29), m.heading + (rng() - .5) * 2.7, (rng() - .42) * Math.PI, tint);
    if(shoots){
      const offset=foliage.positions.length-12;
      const corner=new Vector3().fromArray(foliage.positions,offset);
      const u=new Vector3().fromArray(foliage.positions,offset+3).sub(corner);
      const v=new Vector3().fromArray(foliage.positions,offset+9).sub(corner);
      // createLeafClusterTexture paints from (250,488) towards (214,310) on
      // a 512-pixel canvas. Image rows run in the opposite direction to UV v.
      const base=corner.addScaledVector(u,STEM_U).addScaledVector(v,STEM_V);
      const direction=u.multiplyScalar(-36).addScaledVector(v,178).normalize();
      shoots[i%masses.length].push({base,direction});
    }
  }
  if(shoots)for(let i=0;i<masses.length;i++)connectShoots(wood,masses[i].center,shoots[i],bark);
  const leaves = foliage.build(), normals = leaves.getAttribute('normal'), face = new Vector3(), guide = new Vector3();
  for (let i = 0; i < normals.count; i++) {
    face.fromBufferAttribute(normals, i); guide.copy(guides[Math.floor(i / 4)]);
    if (guide.dot(face) < 0) guide.negate();
    face.lerp(guide, .62).normalize(); normals.setXYZ(i, face.x, face.y, face.z);
  }
  if(connectedCrown)attachCards(leaves,height);
  return {bark: wood.build(), leaves, height};
}
