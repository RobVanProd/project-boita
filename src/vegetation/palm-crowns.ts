import { Color, Vector3 } from 'three';
import { PlantGeometry } from './geometry';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const UP = new Vector3(0, 1, 0);

function atPitch(radial: Vector3, pitch: number) {
  return radial.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(UP, Math.sin(pitch));
}

/** A costapalmate leaf opens along an extended, curved costa. The outer segments
 * remain narrow straps after they separate, and a few split or break at the ends.
 * Form reference: UF/IFAS, "Sorting out the Florida Sabal Palms", FR357. */
function sabalBlade(leaves: PlantGeometry, petiole: Vector3, axis: Vector3, widthAxis: Vector3,
  size: number, age: number, color: Color, random: () => number) {
  const spread = 1.18 + random() * .30;
  const sag = .15 + age * .43 + random() * .28;
  const roll = (random() - .5) * (1.18 + age * .75);
  const side = widthAxis.clone().applyAxisAngle(axis, roll);
  const normal = axis.clone().cross(side).normalize();
  if (normal.y < 0) normal.negate();
  const lobes = 30 + Math.floor(random() * 6);
  const phase = random() * 6.28;
  const dry = age > .85;
  // Inner ribs originate farther up the costa than the outside ribs. As a
  // result the blade folds like two wings, rather than a single pleated disc.
  const sizeAt = (a: number) => size * (.73 + .27 * Math.cos(a));
  const tipPath = (a: number, t: number, fold: number, curl: number, sway: number) => {
    const fromCentre = Math.abs(a) / spread;
    const length = sizeAt(a), rib = Math.max(0, Math.cos(a)) ** 1.7;
    const root = .38 * rib;
    const forward = root + Math.cos(a) * t * (1 - .25 * rib) - .10 * t ** 3;
    const outward = Math.sin(a) * t * (.82 + .12 * t) + sway * t ** 2;
    const keel = (.17 * rib * (1 - t) + .14 * Math.sin(Math.PI * t) - .18 * fromCentre * t) * size;
    const p = petiole.clone().addScaledVector(axis, forward * length)
      .addScaledVector(side, outward * length).addScaledVector(normal, keel + fold);
    // Gravity rotates the blade towards the ground without stretching it.
    const restReach = p.distanceTo(petiole);
    p.y -= size * (sag * t ** 2.25 + curl * t ** 4);
    return p.sub(petiole).setLength(restReach).add(petiole);
  };
  const firstVertex = leaves.bends.length;
  const base = leaves.vertex(petiole, color.clone().multiplyScalar(.59));
  // Neighbouring segments share the varying tear edge of the living web.
  const seams = Array.from({length: lobes + 1}, (_, j) => {
    const a = (2 * j / lobes - 1) * spread;
    return {a, split: .30 + .15 * (.5 + .5 * Math.sin(a * 7 + phase)) + .13 * random()};
  });
  for (let j = 0; j < lobes; j++) {
    const left = seams[j], right = seams[j + 1], mid = (left.a + right.a) * .5;
    const crease = .018 * size, split = (left.split + right.split) * .5;
    const tone = color.clone().multiplyScalar(.84 + .26 * random());
    const shade = tone.clone().multiplyScalar(.76);
    // Wind exposure frays contiguous sections, revealing strips of dried
    // tissue beside still-green ones on the same aging frond.
    const exposed = Math.max(0, Math.sin(mid * 3.7 + phase));
    const wear = dry ? .23 + random() * .42 : Math.max(0, age - .42) * exposed * .97;
    const tipTone = tone.clone().lerp(new Color(dry ? '#b39c71' : '#ab8c51'), wear);
    const distal = tone.clone().lerp(tipTone, .47);
    const ridged = distal.clone().multiplyScalar(1.08);
    const tipLength = .86 + .15 * random() - (random() < .08 ? .24 : 0);
    const curl = (random() - .44) * (.31 + age * .17);
    const sway = (random() - .5) * .165;
    const inner = leaves.vertex(tipPath(mid, .15, crease * .60, 0, 0), shade);
    const a = leaves.vertex(tipPath(left.a, left.split, 0, 0, 0), shade);
    const b = leaves.vertex(tipPath(right.a, right.split, 0, 0, 0), tone);
    const ridge = leaves.vertex(tipPath(mid, split, crease, 0, 0), tone);
    leaves.indices.push(base, a, inner, base, inner, b, inner, a, ridge, inner, ridge, b);
    const bend = split + (tipLength - split) * .62;
    const halfWidth = (right.a - left.a) * .30;
    const c = leaves.vertex(tipPath(mid - halfWidth, bend, 0, curl, sway), shade);
    const d = leaves.vertex(tipPath(mid + halfWidth, bend, 0, curl, sway), distal);
    const high = leaves.vertex(tipPath(mid, bend, crease * .52, curl, sway), ridged);
    leaves.indices.push(a, c, ridge, c, high, ridge, ridge, high, b, high, d, b);
    // Some segments bifurcate into unequal ribbons. Both tips have their own
    // curvature and transverse offset so their silhouettes separate in profile.
    const tip = leaves.vertex(tipPath(mid - halfWidth * .26, tipLength, 0, curl, sway), tipTone);
    leaves.indices.push(c, tip, high);
    if (random() < .46) {
      const fork = leaves.vertex(tipPath(mid + halfWidth * .83, tipLength - .05 + random() * .09,
        0, curl + .05 + random() * .07, sway + .026), tipTone);
      leaves.indices.push(high, fork, d);
    } else leaves.indices.push(high, tip, d);
  }
  for (let i = firstVertex; i < leaves.bends.length; i++) {
    const index = 3 * i;
    const reach = Math.hypot(leaves.positions[index] - petiole.x, leaves.positions[index + 1] - petiole.y,
      leaves.positions[index + 2] - petiole.z) / size;
    leaves.bends[i] = Math.min(1, leaves.bends[i] + .13 * Math.min(1, reach * reach));
  }
}

export function addSabalCrown(bark: PlantGeometry, leaves: PlantGeometry, crown: Vector3, random: () => number) {
  const mature = 25 + Math.floor(random() * 4), skirt = 3 + Math.floor(random() * 4);
  const lean = random() * Math.PI * 2;
  const radialBias = new Vector3(Math.cos(lean), 0, Math.sin(lean));
  const green = ['#46572d', '#405331', '#6e773e', '#56633a', '#778049'];
  const straw = ['#85744d', '#726343', '#a18a58', '#696545'];
  for (let f = 0; f < mature + skirt; f++) {
    const age = f / (mature + skirt - 1), dry = f >= mature;
    const angle = f * GOLDEN_ANGLE + (random() - .5) * .68;
    const radial = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const tangent = new Vector3(-radial.z, 0, radial.x);
    // Older fronds emerge lower down. Even living neighbours differ in
    // elevation, reach and roll because their petioles flex independently.
    const pitch = 1.18 - age * 1.84 + (random() - .5) * .78;
    const axis = atPitch(radial, pitch);
    const origin = crown.clone().addScaledVector(radial, .10);
    origin.y += .36 - .70 * age;
    const spread = .60 + .64 * random() + .17 * radial.dot(radialBias);
    const joint = origin.clone().addScaledVector(axis, spread).addScaledVector(tangent, (random() - .5) * .28);
    const elbow = origin.clone().lerp(joint, .54); elbow.y += .14 + random() * .12;
    bark.tube([origin, elbow, joint], [.048, .033, .019], new Color(dry ? '#7a674a' : '#77804c'), 5);
    const size = (1.05 + random() * .40) * (f < 3 ? .74 : 1);
    const bladePitch = pitch - .04 - random() * .38;
    const palette = dry ? straw : green;
    sabalBlade(leaves, joint, atPitch(radial, bladePitch), tangent, size, age,
      new Color(palette[Math.floor(random() * palette.length)]), random);
  }
  // Newly emerged spears stay nearly closed alongside the developing buds.
  for (let i = 0; i < 3; i++) {
    const angle = lean + i * 2.3, axis = atPitch(new Vector3(Math.cos(angle), 0, Math.sin(angle)), 1.30 - .12 * i);
    const end = crown.clone().addScaledVector(axis, 1.35 + random() * .42);
    leaves.pinna(crown, end, .026 + .009 * i, new Color('#838c51'), i * .52, .39);
  }
}

/** Integrate each feather leaf's tangent from the sheath to its drooping tip,
 * allowing asymmetric arching and twist about the rachis. The atlas supplies
 * the thin pinnae; a second transverse joint on each side folds their tips. */
export function addPinnateCrown(bark: PlantGeometry, leaves: PlantGeometry, crown: Vector3, short: boolean,
  random: () => number) {
  const count = short ? 27 : 29;
  const bias = random() * Math.PI * 2;
  const green = ['#4d6332','#5f7437','#526c3f','#727c41','#708342'];
  for (let f = 0; f < count; f++) {
    const age = f / (count - 1), old = f > count - 4;
    const angle = f * GOLDEN_ANGLE + (random() - .5) * .74;
    const sweep = .29 * Math.sin(bias - angle) + (random() - .5) * .84;
    const length = (short ? 4.55 : 6.3) * (.79 + random() * .26) * (f < 4 ? .69 + f * .065 : 1);
    const startPitch = 1.45 - 1.08 * age + (random() - .5) * .48;
    const endPitch = startPitch - .63 - age * 1.04 - random() * .50;
    const centre = crown.clone().add(new Vector3(Math.cos(angle) * .11, .32 - .62 * age, Math.sin(angle) * .11));
    const color = new Color(old ? ['#7b7544','#868049','#a08b56'][f % 3] : green[f % green.length]);
    const rib: Vector3[] = [], ribRadius: number[] = [];
    const twist = (random() - .5) * 1.32, tilt = (random() - .5) * .92;
    const width = (short ? .79 : .91) * (.78 + random() * .39);
    const phase = random() * 6.28;
    const steps = 10, start = leaves.positions.length / 3;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, a = angle + sweep * t;
      const radial = new Vector3(Math.cos(a), 0, Math.sin(a));
      const pitch = startPitch + (endPitch - startPitch) * t ** .81;
      const direction = atPitch(radial, pitch);
      if (j) {
        const mid = (j - .5) / steps, ma = angle + sweep * mid;
        centre.addScaledVector(atPitch(new Vector3(Math.cos(ma), 0, Math.sin(ma)),
          startPitch + (endPitch - startPitch) * mid ** .81), length / steps);
      }
      if (j <= 3) { rib.push(centre.clone()); ribRadius.push(.052 * (1 - t * 2) + .008); }
      const across = new Vector3(-radial.z, 0, radial.x).applyAxisAngle(direction, tilt + t * twist);
      const extent = .022 + width * Math.sin(Math.PI * t ** .85) ** .61;
      for (const u of [-1,-.51,0,.51,1]) {
        const m = Math.abs(u), reach = extent * m * (1 + .16 * Math.sign(u) * Math.sin(t * 3.3 + phase));
        const point = centre.clone().addScaledVector(across, Math.sign(u) * reach)
          .addScaledVector(direction, reach * (.18 + .27 * t));
        point.y += extent * (.12 * Math.sin(m * Math.PI) - m * m * (.25 + .48 * t));
        const v = leaves.vertex(point, color.clone().multiplyScalar(.62 + .33 * t + .20 * m), (1 + u) / 2, t);
        leaves.bends[v] = Math.min(1, leaves.bends[v] + t * t * (.12 + .05 * m));
      }
      if (j) for (let k = 0; k < 4; k++) {
        const i = start + (j - 1) * 5 + k; leaves.indices.push(i,i+1,i+5,i+1,i+6,i+5);
      }
    }
    bark.tube(rib, ribRadius, new Color(old ? '#8a7950' : '#6f7848'), 5);
  }
}
