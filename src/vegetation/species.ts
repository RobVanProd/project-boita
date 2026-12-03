import { seaGrapeFoliage } from './sea-grape';
import { Color, Vector3 } from 'three';
import { PlantGeometry } from './geometry';
import { seededRandom } from '../core/random';
import { addPinnateCrown, addSabalCrown } from './palm-crowns';
import { makeLiveOak } from './live-oak';

export interface PlantVariant {
  bark: ReturnType<PlantGeometry['build']>;
  leaves: ReturnType<PlantGeometry['build']>;
  height: number;
}

export interface PalmGeometryOptions {
  /** Optional geometric crease in each pinna; zero preserves the baseline mesh. */
  pinnaFoldRadians?: number;
  /** A curved textured sheet that keeps the fine outer silhouette at distance. */
  texturedFronds?: boolean;
}

export function makePalm(seed: number, short = false, options: PalmGeometryOptions = {}): PlantVariant {
  const random = seededRandom(seed);
  const height = short ? 7.2 + random() * 1.3 : 10.4 + random() * 3;
  const bark = new PlantGeometry(height + 3);
  const leaves = new PlantGeometry(height + 3);
  const leanX = (random() - .5) * (short ? 2.2 : 3.7);
  const leanZ = (random() - .5) * (short ? 1.6 : 2.8);
  const crown = new Vector3(leanX, height, leanZ);
  const points: Vector3[] = [], radii: number[] = [];
  for (let i = 0; i <= 34; i++) {
    const t = i / 34;
    points.push(new Vector3(leanX * t * t, height * t, leanZ * t * t));
    radii.push((short ? .30 : .25) * (1 - t * .38) * (1 + (i % 2) * .035) + Math.pow(1 - t, 12) * .15);
  }
  bark.tube(points, radii, new Color('#827965'), 10, .03);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  if (options.texturedFronds) addPinnateCrown(bark, leaves, crown, short, random);
  const frondCount = options.texturedFronds ? 0 : short ? 29 : 27;
  for (let f = 0; f < frondCount; f++) {
    const angle = f * goldenAngle + random() * .24;
    const radial = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const sideways = new Vector3(-radial.z, 0, radial.x);
    const age = f / (frondCount - 1);
    const length = (short ? 3.2 : 4.6) * (.78 + random() * .24) * (1 - Math.max(0, age - .72) * 1.05);
    const old = f < 3;
    // New fronds stand upright; mature fronds arch outward, older ones droop.
    // This gives the crown real vertical volume instead of one umbrella plane.
    const pitch = -.34 + age ** 1.75 * 1.35 + (random() - .5) * .13;
    const rise = old ? .32 : .65 + random() * .8;
    const droop = old ? 2.4 : 1.6 * (1 - age) + .65 + random() * .5;
    const at = (t: number) => crown.clone().addScaledVector(radial, length * Math.cos(pitch) * t)
      .add(new Vector3(0, length * Math.sin(pitch) * t + Math.sin(t * Math.PI) * rise - t * t * droop, 0));
    const rachis: Vector3[] = [], widths: number[] = [];
    const ribs = 10;
    for (let k = 0; k <= ribs; k++) { rachis.push(at(k / 10)); widths.push(.042 * (1 - k / 10) + .006); }
    bark.tube(rachis, widths, new Color(old ? '#8a7950' : '#697447'), 4);
    const green = new Color(old ? '#778044' : ['#547033', '#4f6935', '#607a3c', '#708341'][f % 4]);
    const n = short ? 38 : 48;
    for (let k = 0; k < n; k++) {
      const t = .12 + k / n * .84;
      const spread = Math.sin(t * Math.PI) * (short ? 1.1 : 1.35) * (.8 + random() * .25);
      for (const side of [-1, 1]) {
        const root = at(t);
        const tip = root.clone().addScaledVector(sideways, spread * side)
          .addScaledVector(radial, .24 + spread * .25)
          .add(new Vector3(0, -.14 - spread * .22 + (random() - .5) * .2, 0));
        const c = green.clone().multiplyScalar(.84 + random() * .30);
        leaves.pinna(root, tip, .021 + spread * .012, c, side * (.12 + random() * .20), options.pinnaFoldRadians ?? 0);
      }
    }
  }
  // Retained leaf-base fibers at the crown, with no spherical canopy proxy.
  for (let i = 0; i < 14; i++) {
    const a = i * goldenAngle;
    const start = crown.clone().add(new Vector3(0, -.3, 0));
    const end = start.clone().add(new Vector3(Math.cos(a) * .42, -.9 - random() * .4, Math.sin(a) * .42));
    bark.leaf(start, end, .12, new Color('#756449'), a);
  }
  return { bark: bark.build(), leaves: leaves.build(), height };
}

export function makeBroadleaf(seed: number, species: 'oak' | 'grape' | 'scrub', reduced = false): PlantVariant {
  if (species === 'oak') return makeLiveOak(seed, reduced);
  const random = seededRandom(seed);
  const height = species === 'grape' ? 3.1 : 2.1;
  const bark = new PlantGeometry(height + 2.4), leaves = new PlantGeometry(height + 2.4);
  const crownWidth = species === 'grape' ? 2.6 : 1.6;
  const crownLean = random() * Math.PI * 2;
  const branchSpread = .13;
  const trunkColor = new Color(species === 'grape' ? '#938c73' : '#6e695c');
  bark.tube([
    new Vector3(0, 0, 0), new Vector3(.15, height * .22, -.12), new Vector3(-.1, height * .45, 0), new Vector3(.25, height * .71, .15),
  ], [height * .054, height * .043, height * .033, .055], trunkColor, 8, .09);
  const clusters: { position: Vector3; radius: number }[] = [];
  const count = 8;
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996323 + random() * .4;
    const radial = new Vector3(Math.cos(a), 0, Math.sin(a));
    const length = crownWidth * (.57 + random() * .41 + Math.cos(a - crownLean) * branchSpread);
    const root = new Vector3(.05, height * (.32 + (i % 3) * .08), 0);
    const joint = root.clone().addScaledVector(radial, length * .55).add(new Vector3(0, height * (.13 + random() * .12), 0));
    const end = root.clone().addScaledVector(radial, length).add(new Vector3(0, height * (.31 + random() * .26), 0));
    bark.tube([root, joint, end], [height * .024, height * .011, .022], trunkColor, 6, .08);
    clusters.push({position: end, radius: crownWidth * (.29 + random() * .12)});
    clusters.push({position: joint.clone().lerp(end, .28), radius: crownWidth * .34});
    for (let t = 0; t < 3; t++) {
      const branchEnd = end.clone().add(new Vector3((random() - .5) * 1.1, .2 + random() * .7, (random() - .5) * 1.1));
      bark.tube([joint.clone().lerp(end, .6), branchEnd], [.032, .008], trunkColor, 4);
    }
  }
  clusters.push({ position: new Vector3(.2, height, -.1), radius: crownWidth * .38 });
  if(species==='grape'){
    const foliage=seaGrapeFoliage(clusters,bark,height,random);
    return {bark:bark.build(),leaves:foliage,height};
  }
  // Each alpha-tested cluster contains dozens of physically small leaves; layering
  // these supplies leaf area without inflating individual leaf geometry to metre size.
  const leafCount = 230;
  const palette = ['#647342', '#788350', '#5b6f48'];
  const envelopeNormals: Vector3[] = [];
  for (let i = 0; i < leafCount; i++) {
    const cluster = clusters[i % clusters.length];
    const theta = random() * Math.PI * 2;
    const v = random() * 2 - 1;
    const r = Math.cbrt(random()) * cluster.radius;
    const spread = Math.sqrt(1 - v * v);
    const p = cluster.position.clone().add(new Vector3(Math.cos(theta) * spread * r, v * r * .72, Math.sin(theta) * spread * r));
    const dir = random() * Math.PI * 2;
    const size = .54 + random() * .26;
    const twigShade = .83 + .15 * Math.min(1, Math.hypot(p.x, p.z) / crownWidth) + random() * .13;
    const color = new Color(palette[i % palette.length]).multiplyScalar(twigShade);
    // Each card stands for a volume of small leaves. Relight it partly from
    // the local branch envelope instead of assigning one flat plane to a twig.
    const envelope = p.clone().sub(cluster.position);
    envelope.y = envelope.y * 1.65 + cluster.radius * .30;
    envelopeNormals.push(envelope.normalize());
    leaves.cluster(p, size, size * (.82 + random() * .23), dir, (random() - .5) * Math.PI, color);
  }
  const foliage = leaves.build(), normals = foliage.getAttribute('normal');
  const face = new Vector3(), guide = new Vector3();
  for (let i = 0; i < normals.count; i++) {
    face.fromBufferAttribute(normals, i);
    guide.copy(envelopeNormals[Math.floor(i / 4)]);
    if (guide.dot(face) < 0) guide.negate();
    face.lerp(guide, .60).normalize();
    normals.setXYZ(i, face.x, face.y, face.z);
  }
  normals.needsUpdate = true;
  return { bark: bark.build(), leaves: foliage, height };
}

function fanLeaf(leaves: PlantGeometry, joint: Vector3, axis: Vector3, tangent: Vector3, radius: number,
  color: Color, random: () => number, segments: number, droop: number) {
  const base = leaves.vertex(joint, color);
  const fanPoint = (angle: number, length: number, ridge: number) => {
    const point = joint.clone().addScaledVector(axis, Math.cos(angle) * length)
      .addScaledVector(tangent, Math.sin(angle) * length);
    point.y += ridge;
    return point;
  };
  const spread = 1.26;
  let edge = leaves.vertex(fanPoint(-spread, radius * .49, 0), color);
  for (let j = 0; j < segments; j++) {
    const step = spread * 2 / segments;
    const middle = -spread + (j + .5) * step;
    const length = radius * (.72 + .28 * Math.cos(middle)) * (.91 + random() * .16);
    const next = leaves.vertex(fanPoint(middle + step / 2, radius * .49, 0), color);
    const ridge = leaves.vertex(fanPoint(middle, radius * .54, radius * .071), color);
    const tip = leaves.vertex(fanPoint(middle, length, -droop * (.72 + random() * .43)), color);
    leaves.indices.push(base, edge, ridge, base, ridge, next, edge, tip, ridge, ridge, tip, next);
    edge = next;
  }
}

/** A transplanted cabbage palm, with split costapalmate leaves and retained leaf boots. */
export function makeCabbagePalm(seed: number): PlantVariant {
  const random = seededRandom(seed), crownHeight = 3.55 + random() * .62;
  const height = crownHeight + 2.25;
  const bark = new PlantGeometry(height), leaves = new PlantGeometry(height);
  // Nursery braces meet the padded collar below the growing crown.
  const timber = new Color('#99826a');
  for (let j = 0; j < 3; j++) {
    const a = j * Math.PI * 2 / 3;
    const radial = new Vector3(Math.cos(a), 0, Math.sin(a));
    const toe = radial.clone().multiplyScalar(1.16); toe.y = -.035;
    const shoulder = radial.clone().multiplyScalar(.255); shoulder.y = 1.62;
    bark.tube([toe, shoulder], [.061, .059], timber, 4);
  }
  bark.tube([new Vector3(0,1.44,0), new Vector3(0,1.72,0)], [.27,.266], new Color('#665e48'), 10);
  for (let i = 0; i < bark.bends.length; i++) bark.bends[i] = 0;
  const stem = new Color('#82735b'), crown = new Vector3(.09, crownHeight, -.05);
  const trunk: Vector3[] = [], radii: number[] = [];
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    trunk.push(new Vector3(crown.x * t * t, crownHeight * t, crown.z * t * t));
    radii.push(.238 - .034 * t + .062 * (1-t) ** 10 + (i % 2) * .006);
  }
  bark.tube(trunk, radii, stem, 14, .035);
  // Remnant split leaf bases clasp both sides of the stem. Lower weathered
  // boots fall away while the overlapping newer bases mass beneath the crown.
  const bootRandom = seededRandom(seed + 41);
  for (let i = 0; i < 58; i++) {
    const t = i / 57, angle = i * 2.39996;
    const radial = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const tangent = new Vector3(-radial.z, 0, radial.x);
    const y = 1.02 + (crownHeight - .88) * t, centre = new Vector3(.06*t, y, -.04*t);
    if (y < 1.85 && i % 4 !== 0) continue;
    const reach = .052 + .13 * t + bootRandom() * .06;
    const heel = centre.clone().addScaledVector(radial, .198); heel.y -= .11;
    const throat = centre.clone().addScaledVector(radial, .235 + reach * .44);
    const left = centre.clone().addScaledVector(radial, .195).addScaledVector(tangent, -.108);
    const right = centre.clone().addScaledVector(radial, .195).addScaledVector(tangent, .115);
    const tint = new Color(['#715e47','#967e5b','#817056','#a58c69'][i % 4]);
    const root = bark.vertex(heel, tint.clone().multiplyScalar(.73));
    const mid = bark.vertex(throat, tint);
    const l = bark.vertex(left,tint,.12,.44), r = bark.vertex(right,tint,.87,.44);
    bark.indices.push(root,l,mid,root,mid,r);
    for (const [sign,edge] of [[-1,l],[1,r]]) {
      const tip = centre.clone().addScaledVector(radial, .22 + reach)
        .addScaledVector(tangent, sign * (.10 + bootRandom() * .055));
      tip.y += .15 + bootRandom() * .17;
      const corner = bark.vertex(tip, tint.clone().multiplyScalar(1.16), sign < 0 ? 0 : 1, 1);
      if (sign < 0) bark.indices.push(edge,corner,mid);
      else bark.indices.push(mid,corner,edge);
    }
  }
  addSabalCrown(bark, leaves, crown, random);
  return {bark: bark.build(), leaves: leaves.build(), height};
}

/** Saw palmetto has a low creeping stem and pleated, divided palmate fronds. */
export function makePalmetto(seed: number): PlantVariant {
  const random = seededRandom(seed), height = 1.7;
  const bark = new PlantGeometry(height), leaves = new PlantGeometry(height);
  const crown = new Vector3(.22, .35, .05);
  const stem = new Color('#716443');
  bark.tube([new Vector3(-.42, .04, 0), new Vector3(-.08, .19, .06), crown], [.13, .12, .095], stem, 7);
  for (let f = 0; f < 17; f++) {
    const a = f * 2.39996 + random() * .4;
    const radial = new Vector3(Math.cos(a), 0, Math.sin(a));
    const tangent = new Vector3(-radial.z, 0, radial.x);
    const dry = f < 3;
    const pitch = dry ? -.08 : .24 + (f / 16) * .82;
    const reach = .44 + random() * .4;
    const axis = radial.clone().multiplyScalar(Math.cos(pitch));
    axis.y = Math.sin(pitch);
    const joint = crown.clone().addScaledVector(axis, reach);
    bark.tube([crown, joint], [.027, .017], dry ? stem : new Color('#74814e'), 4);
    const radius = .47 + random() * .26;
    const color = new Color(dry ? '#a39469' : ['#839165', '#697f59', '#91a37a'][f % 3]);
    fanLeaf(leaves, joint, axis, tangent, radius, color, random, 14, dry ? .26 : .09);
  }
  return { bark: bark.build(), leaves: leaves.build(), height };
}

/** A low salt-tolerant herb rosette with leathery radiating leaves. */
export function makeVergeRosette() {
  const random = seededRandom(1493), plant = new PlantGeometry(.23);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + random() * .34, radius = .08 + random() * .14;
    const base = new Vector3(Math.cos(a) * .013, .008, Math.sin(a) * .013);
    const tip = new Vector3(Math.cos(a) * radius, .025 + random() * .085, Math.sin(a) * radius);
    const c = new Color(['#65773d', '#738042', '#54663a', '#998a52'][i % 4]);
    plant.leaf(base, tip, .011 + random() * .012, c, (random() - .5) * .46);
  }
  return plant.build();
}

function curvedDuneGrass(random: () => number) {
  const grass = new PlantGeometry(.85);
  const living = new Color('#647441'), newLeaf = new Color('#7d8850');
  const dry = new Color('#978356');
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3 + (random() - .5) * .7;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const x = (random() - .5) * .09, z = (random() - .5) * .09;
    const height = .36 + random() * .44, reach = .11 + random() * .31;
    const drop = .07 + random() * .16, twist = (random() - .5) * 1.45;
    const width = .0067 + random() * .0025;
    const leaf = living.clone().lerp(newLeaf, random() * .78);
    const dead = random() < .3 ? .62 : .18;
    const pairs = [[0, .36], [.37, 1], [.70, .72]] as const;
    const at = (t: number) => new Vector3(x + dx * reach * t * t,
      height * (t - drop * t * t * t), z + dz * reach * t * t);
    const first = grass.positions.length / 3;
    for (const [t, taper] of pairs) {
      const centre = at(t), roll = twist * Math.sin(t * Math.PI * .8);
      const side = new Vector3(-dz * Math.cos(roll), Math.sin(roll), dx * Math.cos(roll))
        .multiplyScalar(width * taper);
      const pigment = leaf.clone().lerp(dry, dead * t * t).multiplyScalar(.74 + .26 * Math.min(1, t * 3));
      grass.vertex(centre.clone().add(side), pigment, 0, t);
      grass.vertex(centre.clone().sub(side), pigment, 1, t);
    }
    const tip = grass.vertex(at(1), leaf.clone().lerp(dry, dead), .5, 1);
    for (let j = 0; j < 4; j += 2) {
      const k = first + j;
      grass.indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    grass.indices.push(first + 4, first + 5, tip);
  }
  return grass.build();
}

export function makeGrass(seed: number, tall = false) {
  const random = seededRandom(seed);
  if (tall) return curvedDuneGrass(random);
  const h = .30, plant = new PlantGeometry(h);
  const colors = ['#566b3d', '#6e7c45', '#485f37'];
  for (let i = 0; i < 6; i++) {
    const a = random() * Math.PI * 2;
    const base = new Vector3((random() - .5) * .25, 0, (random() - .5) * .25);
    const lean = h * (.25 + random() * .34);
    const tip = base.clone().add(new Vector3(Math.cos(a) * lean, h * (.56 + random() * .44), Math.sin(a) * lean));
    // Full blade widths remain 10–16 mm; coverage comes from stems per square metre.
    plant.blade(base, tip, .005 + random() * .003, new Color(colors[i % colors.length]));
  }
  return plant.build();
}
