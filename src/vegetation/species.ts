import { Color, Vector3 } from 'three';
import { PlantGeometry } from './geometry';
import { seededRandom } from '../core/random';

export interface PlantVariant {
  bark: ReturnType<PlantGeometry['build']>;
  leaves: ReturnType<PlantGeometry['build']>;
  height: number;
}

export interface PalmGeometryOptions {
  /** Optional geometric crease in each pinna; zero preserves the baseline mesh. */
  pinnaFoldRadians?: number;
}

export function makePalm(seed: number, short = false, options: PalmGeometryOptions = {}): PlantVariant {
  const random = seededRandom(seed);
  const height = short ? 7.2 + random() * 1.3 : 10.4 + random() * 3;
  const bark = new PlantGeometry(height + 3);
  const leaves = new PlantGeometry(height + 3);
  const leanX = (random() - .5) * 1.8;
  const leanZ = (random() - .5) * 1.8;
  const crown = new Vector3(leanX, height, leanZ);
  const points: Vector3[] = [], radii: number[] = [];
  for (let i = 0; i <= 34; i++) {
    const t = i / 34;
    points.push(new Vector3(leanX * t * t, height * t, leanZ * t * t));
    radii.push((short ? .30 : .25) * (1 - t * .38) * (1 + (i % 2) * .035) + Math.pow(1 - t, 12) * .15);
  }
  bark.tube(points, radii, new Color('#827965'), 10, .03);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const frondCount = short ? 29 : 27;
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
    for (let k = 0; k <= 10; k++) { rachis.push(at(k / 10)); widths.push(.042 * (1 - k / 10) + .006); }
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
  const random = seededRandom(seed);
  const height = species === 'oak' ? 8.9 : species === 'grape' ? 3.8 : 2.4;
  const bark = new PlantGeometry(height + 2.4), leaves = new PlantGeometry(height + 2.4);
  const crownWidth = species === 'oak' ? 4.3 : species === 'grape' ? 2.6 : 1.6;
  const trunkColor = new Color(species === 'grape' ? '#938c73' : '#6e695c');
  bark.tube([
    new Vector3(0, 0, 0), new Vector3(.15, height * .22, -.12), new Vector3(-.1, height * .45, 0), new Vector3(.25, height * .71, .15),
  ], [height * .054, height * .043, height * .033, .055], trunkColor, 8, .09);
  const clusters: { position: Vector3; radius: number }[] = [];
  const count = species === 'oak' ? 14 : 8;
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996323 + random() * .4;
    const radial = new Vector3(Math.cos(a), 0, Math.sin(a));
    const length = crownWidth * (.6 + random() * .32);
    const root = new Vector3(.05, height * (.32 + (i % 3) * .08), 0);
    const joint = root.clone().addScaledVector(radial, length * .5).add(new Vector3(0, height * .23, 0));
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
  // Each alpha-tested cluster contains dozens of physically small leaves; layering
  // these supplies leaf area without inflating individual leaf geometry to metre size.
  const leafCount = species === 'oak' ? (reduced ? 430 : 760) : species === 'grape' ? 420 : 230;
  const palette = species === 'oak' ? ['#4d6337', '#58713b', '#657a43', '#3e5936']
    : species === 'grape' ? ['#58794c', '#688051', '#476c43', '#77864e'] : ['#647342', '#788350', '#5b6f48'];
  for (let i = 0; i < leafCount; i++) {
    const cluster = clusters[i % clusters.length];
    const theta = random() * Math.PI * 2;
    const v = random() * 2 - 1;
    const r = Math.cbrt(random()) * cluster.radius;
    const spread = Math.sqrt(1 - v * v);
    const p = cluster.position.clone().add(new Vector3(Math.cos(theta) * spread * r, v * r * .72, Math.sin(theta) * spread * r));
    const dir = random() * Math.PI * 2;
    const size = species === 'grape' ? .95 + random() * .34 : species === 'oak' ? .88 + random() * .29 : .54 + random() * .26;
    const color = new Color(palette[i % palette.length]).multiplyScalar(.86 + random() * .28);
    leaves.cluster(p, size, size * (.82 + random() * .23), dir, (random() - .5) * Math.PI, color);
  }
  return { bark: bark.build(), leaves: leaves.build(), height };
}

export function makeGrass(seed: number, tall = false) {
  const random = seededRandom(seed), h = tall ? .85 : .30;
  const plant = new PlantGeometry(h);
  const colors = tall ? ['#7b8251', '#6b774a', '#99945e'] : ['#566b3d', '#6e7c45', '#485f37'];
  const count = tall ? 10 : 6;
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2;
    const base = new Vector3((random() - .5) * .25, 0, (random() - .5) * .25);
    const lean = h * (.25 + random() * .34);
    const tip = base.clone().add(new Vector3(Math.cos(a) * lean, h * (.56 + random() * .44), Math.sin(a) * lean));
    // Full blade widths remain 10–19 mm; coverage comes from stems per square metre.
    plant.blade(base, tip, .005 + random() * (tall ? .0045 : .003), new Color(colors[i % colors.length]));
  }
  return plant.build();
}
