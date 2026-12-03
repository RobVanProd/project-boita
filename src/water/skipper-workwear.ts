import {
  Color,
  DataTexture,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  LinearMipMapLinearFilter,
  RGBAFormat,
  SphereGeometry,
  Vector3,
  Float32BufferAttribute,
  BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { batchStatic } from '../world/geometry';
import { garmentSurface } from '../world/work-shirt';

type Section = [number, number, number, number, number]; // x, y, z, width and depth radii
const point = (x: number, y: number, z: number) => new Vector3(x, y, z);
const ridge = (x: number, w: number) => Math.exp(-((x / w) ** 2));

function weave() {
  // Tangent-space twill relief. The yarn pitch is submillimetric on the torso.
  const size = 64,
    data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const warp = (x >> 2) % 4 === (y >> 2) % 4;
      const slope = 0.28 * Math.sin(((warp ? x : y) * Math.PI) / 2);
      const i = (y * size + x) * 4;
      data.set(
        [Math.round(127.5 * (1 + (warp ? slope : 0))), Math.round(127.5 * (1 + (warp ? 0 : slope))), 250, 255],
        i,
      );
    }
  const map = new DataTexture(data, size, size, RGBAFormat);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.set(40, 22);
  map.generateMipmaps = true;
  map.minFilter = LinearMipMapLinearFilter;
  map.needsUpdate = true;
  return map;
}

/** Cut garments around body sections. The arms and legs use moving cross sections
 * to preserve volume as they bend. Padded PFD panels are cut away at the armholes. */
export function workingClothes() {
  const body = new Group(),
    cap = new Group();
  const textile = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.89,
    normalMap: weave(),
    side: DoubleSide,
  });
  textile.normalScale.set(0.27, 0.27);
  textile.name = 'Twill, woven flotation cover and webbing';
  const rubber = new MeshStandardMaterial({ vertexColors: true, roughness: 0.64 });
  rubber.name = 'Work shoe rubber';
  const fadedOrange = '#ab643e',
    edge = '#784a38',
    shirt = '#77979c',
    dark = '#393c38',
    pants = '#525b53',
    web = '#474941';
  function piece(parent: Group, g: BufferGeometry, tint: string, mat = textile) {
    const color = new Color(tint),
      positions = g.getAttribute('position'),
      colors = [];
    for (let i = 0; i < positions.count; i++) {
      const f = 0.97 + 0.03 * Math.sin(positions.getX(i) * 19 + positions.getZ(i) * 9);
      colors.push(color.r * f, color.g * f, color.b * f);
    }
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const m = new Mesh(g, mat);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  function swept(rows: Section[], folds = 0, segments = 26, wrinkle?: (v: number, a: number) => number) {
    const s = rows.map((r) => point(r[0], r[1], r[2]));
    return garmentSurface((s.length - 1) * 5, segments, (v, a) => {
      const u = Math.min(v * (s.length - 1), s.length - 1 - 1e-8),
        j = Math.floor(u),
        t = u - j;
      // Hermite interpolation gives elbows and boot toes a continuous tangent.
      const p0 = s[Math.max(0, j - 1)],
        p1 = s[j],
        p2 = s[j + 1],
        p3 = s[Math.min(s.length - 1, j + 2)];
      const m1 = p2.clone().sub(p0).multiplyScalar(0.5),
        m2 = p3.clone().sub(p1).multiplyScalar(0.5);
      const pos = p1
        .clone()
        .multiplyScalar(2 * t ** 3 - 3 * t * t + 1)
        .addScaledVector(p2, -2 * t ** 3 + 3 * t * t)
        .addScaledVector(m1, t ** 3 - 2 * t * t + t)
        .addScaledVector(m2, t ** 3 - t * t);
      const axis = p1
        .clone()
        .multiplyScalar(6 * t * t - 6 * t)
        .addScaledVector(p2, -6 * t * t + 6 * t)
        .addScaledVector(m1, 3 * t * t - 4 * t + 1)
        .addScaledVector(m2, 3 * t * t - 2 * t)
        .normalize();
      const horizontal = point(1, 0, 0).addScaledVector(axis, -axis.x).normalize(),
        depth = horizontal.clone().cross(axis);
      const radius = (i: 3 | 4) => rows[j][i] + (rows[j + 1][i] - rows[j][i]) * t;
      const crease = wrinkle
        ? wrinkle(v, a)
        : folds * Math.sin(5 * a + 6 * v) * Math.sin(Math.PI * v) +
          folds * 2 * Math.sin(44 * v + 2 * Math.cos(a) + 0.8 * Math.sin(2 * a)) * ridge(v - 0.62, 0.27);
      return pos
        .addScaledVector(horizontal, Math.sin(a) * (radius(3) + crease))
        .addScaledVector(depth, Math.cos(a) * (radius(4) + crease));
    });
  }
  const levels = [
    [1.015, 0.139, 0.111, -0.927],
    [1.09, 0.161, 0.121, -0.93],
    [1.17, 0.152, 0.119, -0.923],
    [1.27, 0.162, 0.13, -0.916],
    [1.36, 0.181, 0.137, -0.908],
    [1.45, 0.194, 0.129, -0.895],
    [1.5, 0.199, 0.112, -0.883],
    [1.53, 0.169, 0.095, -0.869],
    [1.555, 0.112, 0.077, -0.853],
    [1.58, 0.056, 0.057, -0.846],
  ];
  function torso(a: number, y: number, gap = 0) {
    let i = 1;
    while (i < levels.length - 1 && levels[i][0] < y) i++;
    const lo = levels[i - 1],
      hi = levels[i],
      t = Math.max(0, Math.min(1, (y - lo[0]) / (hi[0] - lo[0])));
    const value = (j: number) => lo[j] + (hi[j] - lo[j]) * t;
    const fold =
      0.006 * Math.sin(49 * (y - 1.03) + 2 * Math.sin(a)) * ridge(y - 1.145, 0.085) +
      0.005 * Math.sin(4 * a + 4 * y) * ridge(y - 1.4, 0.1);
    return point(
      0.09 + Math.sin(a) * (value(1) + gap + fold),
      y,
      value(3) + Math.cos(a) * (value(2) + gap + fold),
    );
  }
  piece(
    body,
    garmentSurface(32, 48, (v, a) => torso(a, 1.017 + v * 0.56)),
    shirt,
  );
  // Open-sided vest. The broad back is cut in below the arms and tapers to two shoulder straps.
  const panel = (front: boolean, v: number, u: number, extra = 0) => {
    const lower = 1.167 + 0.016 * Math.cos(u * 2.7);
    const upper = 1.52 + 0.034 * ridge(Math.abs(u) - 0.56, 0.22) - 0.08 * Math.abs(u) ** 3;
    const y = lower + (upper - lower) * v;
    const half = 1.34 - 0.53 * v ** 1.65;
    const angle = (front ? 0 : Math.PI) + u * half;
    const puff =
      0.019 +
      0.014 * (1 - u * u) * Math.sin(Math.PI * v) -
      0.005 * ridge(Math.abs(u) - 0.52, 0.045) -
      0.004 * ridge(v - 0.29, 0.04);
    return torso(angle, y, puff + extra);
  };
  for (const front of [false, true]) {
    const surface = (v: number, u: number) => panel(front, v, u);
    piece(
      body,
      garmentSurface(28, 46, (v, a) => surface(v, a / Math.PI)),
      fadedOrange,
    );
    // Bind the padded edges back into the shirt. The thickness is visible
    // from the side when the operator leans towards the helm.
    const thickness = (v: number, u: number, t: number) => {
      const outer = panel(front, v, u),
        a = (front ? 0 : Math.PI) + u * (1.34 - 0.53 * v ** 1.65);
      return outer.lerp(torso(a, outer.y, 0.0015), t);
    };
    for (const side of [-1, 1]) {
      piece(
        body,
        garmentSurface(26, 5, (v, a) => thickness(v, side, (a / Math.PI + 1) / 2)),
        edge,
      );
      // Binding around the side of each foam panel and a narrow reflective tape at the shoulder.
      piece(
        body,
        garmentSurface(20, 4, (v, a) => panel(front, v, side * (0.975 + (0.025 * a) / Math.PI), 0.001)),
        edge,
      );
      piece(
        body,
        garmentSurface(7, 6, (v, a) =>
          panel(front, 0.69 + 0.22 * v, side * (0.54 + (0.082 * a) / Math.PI), 0.0016),
        ),
        '#c6c4a7',
      );
    }
    for (const hem of [0, 1])
      piece(
        body,
        garmentSurface(5, 40, (v, a) => thickness(hem, a / Math.PI, v)),
        edge,
      );
    piece(
      body,
      garmentSurface(4, 38, (v, a) => panel(front, 0.275 + 0.046 * v, a / Math.PI, 0.0015)),
      web,
    );
    if (front)
      piece(
        body,
        garmentSurface(22, 4, (v, a) => panel(true, v, (0.024 * a) / Math.PI, 0.0018)),
        dark,
      );
  }
  // The compressed seat and waistband are a continuous volume above the two thighs.
  piece(
    body,
    swept(
      [
        [0.09, 0.984, -0.931, 0.089, 0.073],
        [0.09, 1.005, -0.93, 0.136, 0.101],
        [0.09, 1.032, -0.927, 0.127, 0.097],
        [0.09, 1.065, -0.926, 0.128, 0.097],
      ],
      0.0011,
    ),
    pants,
  );
  // A fabric grab tab runs across the high back. Both ends turn down into the foam cover.
  piece(
    body,
    garmentSurface(5, 18, (v, a) => {
      const u = a / Math.PI,
        base = panel(false, 0.83 + 0.04 * v, 0.3 * u, 0.003);
      base.z -= 0.011 * (1 - u * u);
      return base;
    }),
    web,
  );
  for (const side of [-1, 1]) {
    // Two visible side webbing bridges, a shoulder binding and the crew neckline.
    for (const y of [1.225, 1.327])
      piece(
        body,
        garmentSurface(3, 24, (v, a) => torso((side * Math.PI) / 2 + a * 0.17, y + 0.022 * v, 0.013)),
        web,
      );
    // A single yoke crosses the shoulder from the rear panel to the front.
    // Both endpoints lie on the actual padded edges; the arch clears the trapezius.
    // Follow the shirt across each trapezius. Thickness is measured outward
    // from the underlying garment, including the turn from the back to chest.
    const yoke = (v: number, u: number, edgeDepth = 1) => {
      const lower = panel(true, 1, side * u).y;
      const span = Math.sin(Math.PI * v);
      const y = lower + span * (1.582 - 0.055 * u - lower);
      const theta = 0.81 * u;
      const angle = side * ((Math.PI - theta) * (1 - v) + theta * v);
      const end = 0.019 - 0.005 * ridge(u - 0.52, 0.045);
      const thickness = 0.004 + (end - 0.004) * (1 - span) ** 2;
      return torso(angle, y, 0.0007 + (thickness - 0.0007) * edgeDepth);
    };
    piece(
      body,
      garmentSurface(24, 18, (v, a) => yoke(v, 0.54 + (0.26 * a) / Math.PI)),
      fadedOrange,
    );
    for (const u of [0.28, 0.8])
      piece(
        body,
        garmentSurface(24, 4, (v, a) => yoke(v, u, (a / Math.PI + 1) / 2)),
        '#a46947',
      );
    const sx = 0.09 + side * 0.167,
      elbow = point(0.09 + side * 0.232, 1.291 + (side > 0 ? 0.022 : 0), -0.658);
    const shoulder = point(sx, 1.498, -0.867),
      vector = elbow.clone().sub(shoulder);
    const sleeve: Section[] = [];
    for (const [t, w, d] of [
      [-0.1, 0.044, 0.047],
      [0.08, 0.073, 0.073],
      [0.29, 0.077, 0.068],
      [0.52, 0.068, 0.062],
      [0.75, 0.058, 0.057],
      [0.8, 0.057, 0.056],
      [0.85, 0.0575, 0.056],
    ]) {
      const p = shoulder.clone().addScaledVector(vector, t);
      sleeve.push([p.x, p.y, p.z, w, d]);
    }
    // The sleeve hangs from the shoulder. Bunching stays near the inner
    // elbow and dies out around the back of the upper arm.
    const sleeveFold = (v: number, a: number) => {
      const inner = (1 + Math.cos(a + side * 0.8)) * 0.5;
      return (
        0.0028 * Math.sin(3 * a + 4 * v) * Math.sin(Math.PI * v) +
        inner *
          (0.0038 * ridge(v - 0.6 - 0.09 * Math.sin(a), 0.065) -
            0.002 * ridge(v - 0.67 - 0.09 * Math.sin(a), 0.044)) +
        0.0019 * ridge(v - 0.79 + 0.06 * Math.cos(a + side), 0.032)
      );
    };
    piece(body, swept(sleeve, 0, 36, sleeveFold), shirt);
    const hip = 0.09 + side * 0.087,
      knee = 0.09 + side * 0.143,
      ankle = 0.09 + side * 0.168;
    const trousers = swept(
      [
        [hip, 1.065, -0.988, 0.085, 0.08],
        [hip, 1.061, -0.9, 0.104, 0.088],
        [hip + side * 0.031, 1.004, -0.699, 0.097, 0.086],
        [knee, 0.947, -0.56, 0.079, 0.08],
        [knee, 0.904, -0.55, 0.08, 0.07],
        [knee + side * 0.012, 0.816, -0.574, 0.071, 0.061],
        [ankle, 0.65, -0.615, 0.061, 0.055],
        [ankle, 0.502, -0.621, 0.052, 0.052],
        [ankle, 0.482, -0.62, 0.058, 0.052],
        [ankle, 0.456, -0.619, 0.051, 0.046],
      ],
      0.0027,
    );
    // The seat has a flat top and a rounded 70 mm front edge. Compress the
    // underside of each thigh against that surface as it passes over the welt.
    const thigh = trousers.getAttribute('position');
    for (let i = 0; i < thigh.count; i++) {
      const z = thigh.getZ(i);
      if (z > -0.745 || z < -1.08) continue;
      const lip = Math.max(0, z + 0.815);
      const cushion = 0.91 + Math.sqrt(Math.max(0, 0.07 ** 2 - lip ** 2));
      thigh.setY(i, Math.max(thigh.getY(i), cushion - 0.001));
    }
    trousers.computeVertexNormals();
    piece(body, trousers, pants);
    const shoe = swept(
      [
        [ankle, 0.408, -0.683, 0.026, 0.025],
        [ankle, 0.415, -0.668, 0.049, 0.046],
        [ankle, 0.431, -0.629, 0.059, 0.066],
        [ankle, 0.422, -0.6, 0.057, 0.055],
        [ankle, 0.403, -0.545, 0.066, 0.044],
        [ankle, 0.394, -0.486, 0.063, 0.033],
        [ankle, 0.391, -0.45, 0.045, 0.025],
        [ankle, 0.391, -0.438, 0.018, 0.014],
      ],
      0.0008,
    );
    piece(body, shoe, '#584d40', rubber);
    const sole = new RoundedBoxGeometry(0.128, 0.028, 0.251, 4, 0.013);
    sole.translate(ankle, 0.37, -0.561);
    piece(body, sole, '#373933', rubber);
  }
  piece(
    body,
    garmentSurface(5, 36, (v, a) => torso(a, 1.558 + 0.018 * v - 0.008 * Math.cos(a), 0.003)),
    shirt,
  );
  // Soft six-panel crown over the scan and a visor which curls down at the sides.
  const capAt = (v: number, a: number, lift = 0) => {
    const rise = Math.sin((v * Math.PI) / 2),
      radius = Math.cos((v * Math.PI) / 2);
    const seam = 0.0018 * Math.cos(6 * a) * Math.sin(Math.PI * v);
    const lean = 0.009 * rise ** 2;
    return point(
      Math.sin(a) * (0.092 * radius + seam + lift),
      0.032 + 0.111 * rise + 0.012 * Math.cos(a) * (1 - v) + lift * rise,
      -0.008 + lean + Math.cos(a) * (0.106 * radius + seam + lift),
    );
  };
  piece(cap, garmentSurface(24, 84, capAt), '#58635d');
  piece(
    cap,
    garmentSurface(4, 84, (v, a) => capAt(0.002 + 0.065 * v, a, 0.0007)),
    '#424e49',
  );
  for (let seam = 0; seam < 6; seam++) {
    const meridian = (seam * Math.PI) / 3;
    piece(
      cap,
      garmentSurface(24, 3, (v, a) => capAt(0.06 + 0.91 * v, meridian + (0.016 * a) / Math.PI, 0.0009)),
      '#404c46',
    );
    piece(
      cap,
      garmentSurface(24, 3, (v, a) => capAt(0.06 + 0.91 * v, meridian + 0.025 + (0.007 * a) / Math.PI, 0.001)),
      '#737971',
    );
  }
  const peak = (v: number, u: number) => {
    const x = 0.091 * u,
      root = 0.073 - 0.046 * u * u;
    return point(
      x,
      0.046 - 0.014 * u * u - 0.013 * v - 0.004 * Math.sin(Math.PI * v),
      root + v * (0.097 * Math.sqrt(Math.max(0.001, 1 - u * u))),
    );
  };
  piece(
    cap,
    garmentSurface(12, 40, (v, a) => peak(v, a / Math.PI)),
    '#4c5953',
  );
  piece(
    cap,
    garmentSurface(12, 40, (v, a) => {
      const p = peak(v, a / Math.PI);
      p.y -= 0.0025;
      return p;
    }),
    '#37413d',
  );
  for (const at of [0.81, 0.92])
    piece(
      cap,
      garmentSurface(3, 40, (v, a) => {
        const p = peak(at + 0.011 * v, a / Math.PI);
        p.y += 0.0005;
        return p;
      }),
      '#68726a',
    );
  const stud = new SphereGeometry(0.005, 12, 8);
  stud.scale(1, 0.55, 1).translate(0, 0.143, 0.001);
  piece(cap, stud, '#455149');
  return { body: batchStatic(body), cap: batchStatic(cap) };
}
