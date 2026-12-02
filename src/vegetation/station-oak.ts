import { BufferGeometry, Float32BufferAttribute, Vector2, Vector3 } from 'three';

export interface OakMass {
  center: Vector3;
  radius: number;
  depth: number;
  heading: number;
  length: number;
}
interface Stem {
  point: Vector3;
  radius: number;
  children: Stem[];
}
type Loop = number[];
type Face = { loop: Loop; uv: Vector2[] };
const up = new Vector3(0, 1, 0);
const knot = (point: Vector3, radius: number, ...children: Stem[]): Stem => ({ point, radius, children });
const offset = (from: Vector3, bearing: number, spread: number, rise: number) =>
  from.clone().add(new Vector3(Math.cos(bearing) * spread, rise, Math.sin(bearing) * spread));

/** The station specimen has five scaffold limbs and a continuing leader. Each
 * limb fans into unequal laterals, carrying sprays from the inside of the
 * crown all the way to the exposed tips. All dimensions are local metres. */
function growScaffold(sweep: number, random: () => number) {
  const masses: OakMass[] = [];
  function spray(p: Vector3, radius: number, a: number) {
    masses.push({
      center: p,
      radius,
      depth: radius * (0.55 + 0.23 * random()),
      heading: a,
      length: 1 + 0.26 * random(),
    });
    return knot(p, 0.019);
  }
  function arm(base: Vector3, i: number, leader: boolean) {
    const a = sweep + i * 2.43 + (random() - 0.5) * 0.38;
    const span = leader ? 2.15 : 4.35 + 0.85 * random();
    const rise = leader ? 3.6 : 1.25 + 0.85 * random() + i * 0.15;
    const bend = a + (random() - 0.5) * 0.57;
    const first = offset(base, a, 0.97, leader ? 1.1 : 0.75);
    const elbow = offset(base, bend, span * 0.54, rise * 0.69);
    const wrist = offset(elbow, a + (random() - 0.5) * 0.55, span * 0.32, rise * 0.13);
    const last = offset(wrist, a + 0.13, span * 0.19, rise * 0.37);
    function fan(from: Vector3, heading: number, length: number, lift: number, thickness: number) {
      const shoulder = offset(from, heading, length * 0.42, lift * 0.35);
      const divide = offset(shoulder, heading + 0.15, length * 0.16, lift * 0.23);
      const leader = offset(divide, heading - 0.24, length * 0.43, lift * 0.43);
      const side = offset(divide, heading + 0.83, length * 0.44, lift * (0.35 + 0.38 * random()));
      return knot(
        shoulder,
        thickness,
        knot(
          divide,
          thickness * 0.74,
          spray(leader, 1.52 + 0.55 * random(), heading),
          spray(side, 1.26 + 0.52 * random(), heading + 0.83),
        ),
      );
    }
    const below = fan(
      elbow,
      bend + (i % 2 ? 1.18 : -1.38),
      1.65 + 0.55 * random(),
      0.7 + 0.75 * random(),
      0.11,
    );
    const outer = fan(last, a - 0.68, 1.6 + 0.6 * random(), 0.8 + random() * 0.88, 0.081);
    const high = fan(last, a + 0.87, 1.42 + 0.86 * random(), 1.02 + random() * 0.82, 0.078);
    // A subleader bears foliage between the terminal fans. Without it each
    // bough ends in isolated spheres separated by a band of empty sky.
    const bridge = fan(
      wrist,
      a + (i % 2 === 0 ? 2.05 : -1.72),
      1.24 + 0.47 * random(),
      0.78 + 0.87 * random(),
      0.075,
    );
    const ascending = knot(wrist, 0.166, knot(last, 0.114, outer, high), bridge);
    return knot(first, leader ? 0.35 : 0.28, knot(elbow, 0.231, ascending, below));
  }
  const axis = (i: number) =>
    new Vector3(0.12 * Math.sin(i * 0.96) - 0.055 * i, 1.55 + i * 0.95, 0.1 * i + 0.12 * Math.sin(i * 1.13));
  let tree: Stem;
  for (let i = 4; i >= 0; i--) {
    const p = axis(i),
      limbs = [arm(p, i, false), i === 4 ? arm(p, 5, true) : tree!];
    tree = knot(p, 0.49 - i * 0.04, ...limbs);
  }
  const root = knot(
    new Vector3(0, -0.32, 0),
    0.79,
    knot(new Vector3(0.05, 0.16, 0.03), 0.62, knot(new Vector3(0.12, 0.88, 0.02), 0.5, tree!)),
  );
  return { root, masses };
}

/** Build one continuous skin. At a fork, the incoming ring divides along a
 * raised bark ridge. Both outgoing loops share the ridge's vertices. One
 * Catmull–Clark step rounds the saddle and maintains a common surface normal. */
export function stationScaffold(sweep: number, random: () => number, height: number) {
  const { root, masses } = growScaffold(sweep, random);
  const points: Vector3[] = [],
    faces: Face[] = [];
  const add = (p: Vector3) => points.push(p) - 1;
  const count = 8,
    half = count / 2;
  const direction = (s: Stem, t: Stem) => t.point.clone().sub(s.point).normalize();
  function circle(s: Stem, tangent: Vector3, prior?: Loop): Loop {
    const u = prior ? points[prior[0]].clone().sub(s.point) : new Vector3(1, 0, 0);
    u.addScaledVector(tangent, -u.dot(tangent));
    if (u.lengthSq() < 0.00001) u.crossVectors(tangent, new Vector3(0, 0, 1));
    u.normalize();
    const v = new Vector3().crossVectors(tangent, u);
    const loop = Array.from({ length: count }, (_, j) => {
      const a = (j / count) * Math.PI * 2;
      const rootFlute = Math.max(0, 1 - s.point.y / 0.9) * (0.11 * Math.cos(3 * a) + 0.08 * Math.sin(5 * a));
      const radius = s.radius * (1 + rootFlute);
      return add(
        s.point
          .clone()
          .addScaledVector(u, radius * Math.cos(a))
          .addScaledVector(v, radius * Math.sin(a)),
      );
    });
    if (!prior) return loop;
    // Carry the orientation of each outgoing arc across its first true ring.
    const costs = loop.map((_, shift) =>
      prior.reduce((sum, k, j) => sum + points[k].distanceToSquared(points[loop[(j + shift) % count]]), 0),
    );
    const offset = costs.indexOf(Math.min(...costs));
    return loop.map((_, j) => loop[(j + offset) % count]);
  }
  const cap = (loop: Loop) =>
    faces.push({
      loop,
      uv: loop.map(
        (_, j) =>
          new Vector2(
            0.5 + 0.45 * Math.cos((2 * Math.PI * j) / count),
            0.5 + 0.45 * Math.sin((2 * Math.PI * j) / count),
          ),
      ),
    });
  function run(s: Stem, ring: Loop, level: number, repeats: number) {
    if (!s.children.length) {
      cap(ring);
      return;
    }
    let loops = [ring];
    if (s.children.length === 2) {
      const d0 = direction(s, s.children[0]),
        d1 = direction(s, s.children[1]);
      const across = d0.clone().sub(d1).normalize();
      const scores = ring.map((id) => points[id].clone().sub(s.point).dot(across));
      const outside = scores.indexOf(Math.max(...scores));
      const rotate = ring.map((_, j) => ring[(outside + count - half / 2 + j) % count]);
      const seam: Loop = [];
      const lift = d0
        .add(d1)
        .normalize()
        .multiplyScalar(s.radius * 0.95);
      for (let j = 1; j < half; j++) {
        const t = j / half;
        seam.push(
          add(
            points[rotate[half]]
              .clone()
              .lerp(points[rotate[0]], t)
              .addScaledVector(lift, Math.sin(Math.PI * t)),
          ),
        );
      }
      loops = [
        [...rotate.slice(0, half + 1), ...seam],
        [...rotate.slice(half), rotate[0], ...seam.slice().reverse()],
      ];
    }
    for (let i = 0; i < s.children.length; i++) {
      const child = s.children[i],
        start = loops[i];
      const tangent = direction(s, child);
      if (child.children.length === 1) tangent.add(direction(child, child.children[0])).normalize();
      const end = circle(child, tangent, start),
        nextLevel = level + s.point.distanceTo(child.point) / 2;
      const tile = s.children.length > 1 ? Math.max(1, Math.round(2 * Math.PI * child.radius)) : repeats;
      for (let j = 0; j < count; j++) {
        const k = (j + 1) % count,
          u = (j * tile) / count,
          w = ((j + 1) * tile) / count;
        faces.push({
          loop: [start[j], start[k], end[k], end[j]],
          uv: [
            new Vector2(u, level),
            new Vector2(w, level),
            new Vector2(w, nextLevel),
            new Vector2(u, nextLevel),
          ],
        });
      }
      run(child, end, nextLevel, tile);
    }
  }
  const base = circle(root, up);
  cap(base.slice().reverse());
  run(root, base, 0, 3);
  const mid = faces.map((f) =>
    f.loop.reduce((p, i) => p.add(points[i]), new Vector3()).divideScalar(f.loop.length),
  );
  const byVertex = points.map(() => [] as number[]),
    neighbors = points.map(() => new Set<number>());
  const edges = new Map<string, { a: number; b: number; faces: number[]; out: number }>();
  const key = (a: number, b: number) => (a < b ? a + ',' + b : b + ',' + a);
  for (const [i, f] of faces.entries())
    for (const [j, a] of f.loop.entries()) {
      const b = f.loop[(j + 1) % f.loop.length],
        k = key(a, b);
      byVertex[a].push(i);
      neighbors[a].add(b);
      neighbors[b].add(a);
      if (!edges.has(k)) edges.set(k, { a, b, faces: [], out: -1 });
      edges.get(k)!.faces.push(i);
    }
  const smooth = points.map((p, i) => {
    const incident = byVertex[i],
      n = incident.length;
    const next = p.clone().multiplyScalar(n - 3);
    for (const f of incident) next.addScaledVector(mid[f], 1 / n);
    for (const j of neighbors[i]) next.addScaledVector(points[j].clone().add(p), 1 / n);
    return next.divideScalar(n);
  });
  for (const e of edges.values()) {
    if (e.faces.length !== 2) throw Error('Open station oak collar');
    e.out =
      smooth.push(
        points[e.a].clone().add(points[e.b]).add(mid[e.faces[0]]).add(mid[e.faces[1]]).multiplyScalar(0.25),
      ) - 1;
  }
  const centers = mid.map((p) => smooth.push(p) - 1),
    normals = smooth.map(() => new Vector3());
  const facesOut: { ids: number[]; uvw: Vector2[] }[] = [];
  for (const [i, { loop, uv }] of faces.entries()) {
    const uvCenter = uv.reduce((m, u) => m.add(u), new Vector2()).divideScalar(uv.length);
    for (const [j, a] of loop.entries()) {
      const prev = (j + loop.length - 1) % loop.length,
        next = (j + 1) % loop.length;
      const ids = [a, edges.get(key(a, loop[next]))!.out, centers[i], edges.get(key(a, loop[prev]))!.out];
      const uvw = [uv[j], uv[j].clone().lerp(uv[next], 0.5), uvCenter, uv[j].clone().lerp(uv[prev], 0.5)];
      for (const [a, b, c] of [
        [0, 1, 2],
        [0, 2, 3],
      ]) {
        const area = smooth[ids[b]]
          .clone()
          .sub(smooth[ids[a]])
          .cross(smooth[ids[c]].clone().sub(smooth[ids[a]]));
        for (const t of [a, b, c]) normals[ids[t]].add(area);
      }
      facesOut.push({ ids, uvw });
    }
  }
  normals.forEach((n) => n.normalize());
  const pos: number[] = [],
    nor: number[] = [],
    uvs: number[] = [],
    colors: number[] = [],
    bends: number[] = [],
    indices: number[] = [];
  for (const f of facesOut) {
    const first = pos.length / 3;
    for (const [j, id] of f.ids.entries()) {
      pos.push(...smooth[id].toArray());
      nor.push(...normals[id].toArray());
      uvs.push(...f.uvw[j].toArray());
      colors.push(1, 1, 1);
      bends.push(Math.max(0, Math.min(1, smooth[id].y / height)));
    }
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const geometry = new BufferGeometry();
  for (const [name, data, size] of [
    ['position', pos, 3],
    ['normal', nor, 3],
    ['uv', uvs, 2],
    ['color', colors, 3],
    ['bend', bends, 1],
  ] as const)
    geometry.setAttribute(name, new Float32BufferAttribute(data, size));
  geometry.setIndex(indices);
  return { geometry, masses };
}
