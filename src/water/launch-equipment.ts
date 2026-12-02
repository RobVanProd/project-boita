import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { box, rod } from '../world/geometry';

type Point = [number, number, number];
type Profile = [height: number, halfBeam: number, aft: number, forward: number];
type Vertex = (u: number, v: number) => Point;

function surface(
  columns: number,
  rows: number,
  vertex: Vertex,
  wrap = false,
  flip = false,
  omit?: (x: number, y: number) => boolean,
) {
  const positions: number[] = [],
    indices: number[] = [];
  const stride = wrap ? columns : columns + 1;
  for (let y = 0; y <= rows; y++) {
    for (let x = 0; x < stride; x++) positions.push(...vertex(x / columns, y / rows));
  }
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < columns; x++) {
      if (omit?.(x, y)) continue;
      const a = y * stride + x,
        b = y * stride + ((x + 1) % stride);
      if (flip) indices.push(a, a + stride, b, b, a + stride, b + stride);
      else indices.push(a, b, a + stride, b, b + stride, a + stride);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

export function tintPart(mesh: Mesh, color: Color) {
  const n = mesh.geometry.getAttribute('position').count,
    rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(rgb, i * 3);
  mesh.geometry.setAttribute('color', new Float32BufferAttribute(rgb, 3));
}

/** Original outboard. Local +Z faces the transom, with the prop shaft running aft. */
export function fitOutboard(
  group: Group,
  paint: MeshStandardMaterial,
  gasket: MeshStandardMaterial,
  metal: MeshStandardMaterial,
) {
  const enamel = new Color('#46585e'),
    darkEnamel = new Color('#35454a');
  const put = (name: string, geometry: BufferGeometry, material: MeshStandardMaterial, tint?: Color) => {
    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    if (tint) tintPart(mesh, tint);
    group.add(mesh);
    return mesh;
  };
  // A family of horizontal sections. The ends taper independently rather than
  // scaling a box, so the cowl sweeps forward as it rises above the transom.
  function profilePoint(row: Profile, u: number): Point {
    const [y, beam, aft, forward] = row,
      t = u * Math.PI * 2;
    const power = (v: number) => Math.sign(v) * Math.abs(v) ** 0.77;
    return [beam * power(Math.sin(t)), y, (aft + forward) / 2 + ((forward - aft) / 2) * power(Math.cos(t))];
  }
  function body(
    name: string,
    profile: Profile[],
    material: MeshStandardMaterial,
    tint?: Color,
    intakeRow = -1,
  ) {
    const segments = 32,
      last = profile.length - 1,
      inletStart = 12,
      inletEnd = 20;
    const section = (i: number, u: number): Point => {
      const p = profilePoint(profile[i], u);
      if (intakeRow < 0) return p;
      const theta = u * Math.PI * 2,
        wing = Math.min(1, Math.abs(u - 0.5) * 8);
      if (i === intakeRow) p[1] += 0.019 * wing ** 2;
      if (i === intakeRow + 1) p[1] -= 0.013 * wing ** 2;
      if (i >= 3 && i <= 5) p[1] += 0.048 * Math.cos(theta);
      return p;
    };
    const skin = surface(
      segments,
      last,
      (u, v) => section(Math.round(v * last), u),
      true,
      false,
      (x, y) => y === intakeRow && x >= inletStart && x < inletEnd,
    );
    const panel = put(name, skin, material, tint);
    if (intakeRow >= 0 && tint) {
      const partColor = panel.geometry.getAttribute('color'),
        capColor = new Color('#303d41');
      const creaseColor = new Color('#39484c');
      for (let row = 0; row <= last; row++)
        for (let column = 0; column < segments; column++) {
          const c = row >= intakeRow + 2 ? capColor : row === 4 ? creaseColor : tint;
          partColor.setXYZ(row * segments + column, c.r, c.g, c.b);
        }
    }
    // Face caps are separate from the side normals; the nearest rings soften the edge.
    for (const i of [0, last]) {
      const points: number[] = [],
        row = profile[i];
      for (let k = 0; k < segments; k++) {
        const a = profilePoint(row, k / segments),
          b = profilePoint(row, (k + 1) / segments);
        const center: Point = [0, row[0], (row[2] + row[3]) / 2];
        points.push(...center, ...(i === last ? a : b), ...(i === last ? b : a));
      }
      const cap = new BufferGeometry();
      cap.setAttribute('position', new Float32BufferAttribute(points, 3));
      cap.computeVertexNormals();
      put(name + ' cap', cap, material, intakeRow >= 0 && i === last ? new Color('#303d41') : tint);
    }
    if (intakeRow >= 0) {
      // The recessed intake has a back, ceiling and end walls. The opening removes
      // actual enamel faces, so the dark interior also reads from a glancing angle.
      const opening = (u: number, v: number, depth: number): Point => {
        const angle = (inletStart + u * (inletEnd - inletStart)) / segments;
        const p = section(intakeRow, angle),
          q = section(intakeRow + 1, angle);
        return [p[0] + (q[0] - p[0]) * v, p[1] + (q[1] - p[1]) * v, p[2] + (q[2] - p[2]) * v + depth * 0.036];
      };
      put(
        'Intake cavity',
        surface(8, 1, (u, v) => opening(u, v, 1)),
        gasket,
      );
      for (const v of [0, 1])
        put(
          'Intake return lip',
          surface(8, 1, (u, d) => opening(u, v, d), false, v === 1),
          gasket,
        );
      for (const u of [0, 1])
        put(
          'Intake return end',
          surface(1, 1, (d, v) => opening(u, v, d), false, u === 1),
          gasket,
        );
      for (const u of [0.33, 0.67]) {
        rod(
          group,
          new Vector3(...opening(u, 0, 0.63)),
          new Vector3(...opening(u, 1, 0.75)),
          0.005,
          gasket,
          0.005,
          6,
        );
      }
    }
  }
  body(
    'Outboard swivel housing',
    [
      [-0.46, 0.062, -3.18, -2.99],
      [-0.29, 0.078, -3.21, -2.98],
      [-0.08, 0.084, -3.23, -2.965],
      [0.035, 0.115, -3.26, -2.96],
      [0.1, 0.17, -3.34, -2.96],
    ],
    paint,
    darkEnamel,
  );
  body(
    'Lower cowling pan',
    [
      [0.08, 0.16, -3.33, -2.96],
      [0.12, 0.22, -3.4, -2.89],
      [0.196, 0.258, -3.445, -2.865],
    ],
    paint,
    enamel,
  );
  body(
    'Lid compression seal',
    [
      [0.194, 0.258, -3.444, -2.865],
      [0.21, 0.26, -3.448, -2.864],
    ],
    gasket,
  );
  body(
    'Enamel outboard cover',
    [
      [0.208, 0.26, -3.448, -2.864],
      [0.232, 0.27, -3.459, -2.86],
      [0.35, 0.278, -3.48, -2.845],
      [0.458, 0.279, -3.481, -2.838],
      [0.473, 0.27, -3.471, -2.846],
      [0.485, 0.273, -3.475, -2.838],
      [0.54, 0.265, -3.461, -2.846],
      [0.617, 0.247, -3.442, -2.85],
      [0.67, 0.239, -3.436, -2.87],
      [0.696, 0.222, -3.421, -2.89],
      [0.737, 0.174, -3.365, -2.94],
      [0.758, 0.107, -3.281, -3.02],
      [0.761, 0.041, -3.2, -3.09],
    ],
    paint,
    enamel,
    7,
  );
  const latch = box(group, [0.064, 0.073, 0.014], [0, 0.216, -3.454], gasket, 0.005);
  latch.name = 'Lid latch housing';
  const lever = box(group, [0.041, 0.049, 0.011], [0, 0.224, -3.465], metal, 0.004);
  lever.name = 'Stainless over-centre latch';
  lever.rotation.x = -0.12;
  // The shafts and trim cylinders transfer thrust through a transverse tilt pivot.
  rod(group, new Vector3(-0.207, 0.445, -2.945), new Vector3(0.207, 0.445, -2.945), 0.038, metal, 0.038, 16);
  for (const side of [-1, 1]) {
    const x = side * 0.119;
    rod(group, new Vector3(x, 0.145, -2.86), new Vector3(x, 0.293, -3.026), 0.031, metal);
    rod(group, new Vector3(x, 0.284, -3.015), new Vector3(x, 0.345, -3.08), 0.017, metal);
  }
  // A streamlined underwater gearcase fairing, anti-ventilation plate and skeg.
  const pod = put('Gearcase torpedo', new SphereGeometry(1, 24, 12), paint, darkEnamel);
  pod.scale.set(0.068, 0.073, 0.207);
  pod.position.set(0, -0.463, -3.096);
  body(
    'Anti-ventilation plate',
    [
      [-0.275, 0.125, -3.295, -2.977],
      [-0.263, 0.131, -3.306, -2.975],
      [-0.253, 0.122, -3.294, -2.978],
    ],
    paint,
    darkEnamel,
  );
  body(
    'Skeg',
    [
      [-0.651, 0.006, -3.183, -3.156],
      [-0.62, 0.013, -3.184, -3.135],
      [-0.47, 0.022, -3.19, -3.016],
    ],
    paint,
    darkEnamel,
  );
  const hub = put('Propeller exhaust hub', new CylinderGeometry(0.046, 0.052, 0.12, 24), metal);
  hub.rotation.x = Math.PI / 2;
  hub.position.set(0, -0.463, -3.274);
  const exhaust = put('Recessed exhaust outlet', new CylinderGeometry(0.034, 0.034, 0.004, 18), gasket);
  exhaust.rotation.x = Math.PI / 2;
  exhaust.position.set(0, -0.463, -3.336);
  // Pitched blades have a cupped aft face and a swept outer tip.
  for (let blade = 0; blade < 3; blade++) {
    const bladeGeometry = surface(
      14,
      10,
      (u, v) => {
        const around = u * 2 * Math.PI,
          chord = Math.cos(around);
        const radius = 0.043 + 0.131 * v,
          width = 0.014 + 0.035 * Math.sin(Math.PI * v) ** 0.73 - 0.013 * v;
        const a = (blade * 2 * Math.PI) / 3 + v * 0.63 + (chord * width) / radius;
        const camber = 0.0055 * (1 - chord * chord) * Math.sin(v * Math.PI);
        return [
          radius * Math.cos(a),
          -0.463 + radius * Math.sin(a),
          -3.282 -
            0.022 * v +
            width * chord * (1.2 - 0.83 * v) +
            camber +
            0.003 * Math.sin(around) * (1 - 0.85 * v),
        ];
      },
      true,
    );
    put('Cupped propeller blade', bladeGeometry, metal);
  }
}

/** Sewn canvas with camber across its bows and drape between them. */
export function fitLaunchCanvas(group: Group, fabric: MeshStandardMaterial, metal: MeshStandardMaterial) {
  const bows = [0, 0.27, 0.73, 1];
  function at(u: number, v: number): Vector3 {
    const side = u * 2 - 1,
      fore = v * 2 - 1;
    const width = 0.827 - 0.062 * Math.abs(fore) ** 7;
    const z = -0.05 + fore * (0.862 - 0.078 * Math.abs(side) ** 8);
    const span = v <= bows[1] ? 0 : v <= bows[2] ? 1 : 2;
    const travel = (v - bows[span]) / (bows[span + 1] - bows[span]);
    const sag = 0.079 * (bows[span + 1] - bows[span]) ** 2 * Math.sin(travel * Math.PI);
    return new Vector3(width * side, 2.402 + 0.098 * (1 - side * side) - sag * (1 - 0.5 * side * side), z);
  }
  const yarn = new Color('#687b7d'),
    binding = new Color('#495f62'),
    sleeve = new Color('#5b7072');
  // Add the folded edge and doubled cloth over each internal bow to the same
  // continuous surface. Every band is a separate physical width in metres.
  const margins = [0, 0.007, 0.02, 0.025, 0.975, 0.98, 0.993, 1];
  const across = [...new Set([...margins, ...Array.from({ length: 17 }, (_, i) => (i + 1) / 18)])].sort(
    (a, b) => a - b,
  );
  const along = [
    ...new Set([
      ...margins,
      ...Array.from({ length: 15 }, (_, i) => (i + 1) / 16),
      ...bows.slice(1, -1).flatMap((b) => [b - 0.012, b - 0.009, b + 0.009, b + 0.012]),
    ]),
  ].sort((a, b) => a - b);
  function fabricPanel(bottom: boolean) {
    const tile = surface(
      across.length - 1,
      along.length - 1,
      (su, sv) => {
        const u = across[Math.round(su * (across.length - 1))],
          v = along[Math.round(sv * (along.length - 1))];
        const p = at(u, v);
        const seam = bows.slice(1, -1).some((b) => Math.abs(b - v) <= 0.011);
        p.y += (bottom ? -0.006 : 0) + (seam ? (bottom ? -0.002 : 0.002) : 0);
        return p.toArray() as Point;
      },
      false,
      !bottom,
    );
    const colors: number[] = [];
    for (const v of along)
      for (const u of across) {
        const folded = Math.min(u, v, 1 - u, 1 - v) <= 0.0201;
        const layered = bows.slice(1, -1).some((b) => Math.abs(b - v) < 0.011);
        colors.push(...(folded ? binding : layered ? sleeve : yarn).toArray());
      }
    tile.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const mesh = new Mesh(tile, fabric);
    mesh.name = bottom ? 'Canvas underside' : 'Tensioned canvas';
    group.add(mesh);
  }
  fabricPanel(false);
  fabricPanel(true);
  function continuousRail(name: string, sample: (t: number) => Vector3, drop: number) {
    const points = Array.from({ length: 9 }, (_, i) => {
      const p = sample(i / 8);
      p.y -= drop;
      return p;
    });
    const mesh = new Mesh(new TubeGeometry(new CatmullRomCurve3(points), 8, 0.017, 8, false), metal);
    mesh.name = name;
    group.add(mesh);
  }
  for (const v of bows) continuousRail('Continuous canopy bow', (u) => at(u, v), 0.023);
  for (const u of [0, 1]) continuousRail('Canopy edge rail', (v) => at(u, v), 0.021);
  for (const side of [-1, 1]) {
    for (const [v, z, y] of [
      [0.27, -0.65, 0.42],
      [0.73, 0.62, 0.54],
    ]) {
      const end = at((side * 0.81 + 1) / 2, v);
      end.y -= 0.023;
      rod(group, new Vector3(side * 0.67, y, z), end, 0.023, metal);
    }
  }
  for (let edge = 0; edge < 4; edge++) {
    const seam = surface(
      20,
      1,
      (t, h) => {
        const p = edge < 2 ? at(edge, t) : at(t, edge - 2);
        p.y -= h * 0.031;
        return p.toArray() as Point;
      },
      false,
      edge === 0 || edge === 3,
    );
    const hem = new Mesh(seam, fabric);
    hem.name = 'Canvas hem';
    tintPart(hem, binding);
    group.add(hem);
  }
}
