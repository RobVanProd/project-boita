/** Runs inside the registered native cabin fixture, independently of any shadow map. */
export function traceCabinExterior(confidence) {
  const { a, witness } = window.__cabinControls;
  const {
    Mesh,
    BufferGeometry,
    Float32BufferAttribute,
    MeshBasicMaterial,
    DoubleSide,
    MeshBVH,
    CENTER,
    acceleratedRaycast,
    Raycaster,
    Vector3,
  } = window.__cabinMath;
  const rows = Object.values(witness)
    .flat()
    .filter((row) => row.cabinSunMask !== undefined);
  const origins = rows.map((row) => new Vector3().fromArray(row.world));
  const center = origins.reduce((v, p) => v.add(p), new Vector3()).multiplyScalar(1 / origins.length);
  const maxDistance = 256;
  const sun = a.atmosphere.state.sunDirection.clone().normalize();
  const u = new Vector3(0, 1, 0).cross(sun).normalize(),
    v = sun.clone().cross(u).normalize();
  const disk = Math.tan((0.266 * Math.PI) / 180);
  const directions = [sun];
  for (let i = 0; i < 12; i++) {
    const r = disk * Math.sqrt((i + 0.5) / 12),
      angle = i * 2.39996323;
    directions.push(
      sun
        .clone()
        .addScaledVector(u, r * Math.cos(angle))
        .addScaledVector(v, r * Math.sin(angle))
        .normalize(),
    );
  }
  const independent = [sun];
  if (confidence)
    for (let i = 0; i < 64; i++) {
      const r = disk * Math.sqrt((i + 0.5) / 64),
        angle = 1.19 - i * 2.39996323;
      independent.push(
        sun
          .clone()
          .addScaledVector(u, r * Math.cos(angle))
          .addScaledVector(v, r * Math.sin(angle))
          .normalize(),
      );
    }
  const margin = Math.max(...origins.map((p) => p.distanceTo(center))) + maxDistance * disk + 1;
  const test = new Raycaster(),
    query = new Raycaster();
  test.ray.set(center, sun);
  query.near = 0.0005;
  query.far = maxDistance;
  const temp = new Vector3(),
    obstacles = [],
    sources = new Map(),
    found = new Map(),
    alphaImages = new Map();
  const unsupported = new Set(),
    distances = new Map();
  const car = a.scene.getObjectByName('CarConcept-unbranded-licensed-hero'),
    excluded = new Set();
  car.traverse((o) => excluded.add(o));
  let highestCaster = -Infinity;
  function alphaImage(texture) {
    if (!texture || alphaImages.has(texture)) return;
    const im = texture.image;
    if (!im?.width || !im?.height) throw Error('Missing exterior caster coverage texture: ' + texture.name);
    if (im.data) {
      if (!(im.data instanceof Uint8Array) || im.data.length !== im.width * im.height * 4)
        throw Error('Unsupported exterior coverage pixels on ' + texture.name);
      alphaImages.set(texture, im);
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = im.width;
    canvas.height = im.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(im, 0, 0);
    alphaImages.set(texture, ctx.getImageData(0, 0, im.width, im.height));
  }
  function coverage(texture, uv, channel) {
    if (!texture) return 1;
    const image = alphaImages.get(texture),
      t = texture.transformUv(uv.clone());
    const x = t.x * image.width - 0.5,
      y = t.y * image.height - 0.5,
      i = Math.floor(x),
      j = Math.floor(y);
    let value = 0;
    for (let dy = 0; dy < 2; dy++)
      for (let dx = 0; dx < 2; dx++) {
        const wrap = (k, length, mode) =>
          mode === 1000 ? ((k % length) + length) % length : Math.max(0, Math.min(length - 1, k));
        const ix = wrap(i + dx, image.width, texture.wrapS),
          iy = wrap(j + dy, image.height, texture.wrapT);
        value +=
          (image.data[(iy * image.width + ix) * 4 + channel] / 255) *
          (dx ? x - i : 1 - x + i) *
          (dy ? y - j : 1 - y + j);
      }
    return value;
  }
  const t = a.atmosphere.state.time,
    strength = a.atmosphere.state.wind;
  if (!Number.isFinite(t) || !Number.isFinite(strength)) throw Error('Unknown frozen wind');
  a.scene.traverseVisible((o) => {
    if (!o.isMesh || !o.castShadow || excluded.has(o) || !(o.layers.isEnabled(0) || o.layers.isEnabled(30)))
      return;
    const src = o.geometry;
    if (!src.boundingBox) src.computeBoundingBox();
    const bounds = src.boundingBox.clone(),
      mat = o.matrixWorld.clone(),
      instance = mat.clone();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (let index = 0; index < (o.isInstancedMesh ? o.count : 1); index++) {
      mat.copy(o.matrixWorld);
      if (o.isInstancedMesh) {
        o.getMatrixAt(index, instance);
        mat.multiply(instance);
      }
      bounds.copy(src.boundingBox).applyMatrix4(mat);
      highestCaster = Math.max(highestCaster, bounds.max.y);
      bounds.expandByScalar(margin);
      if (
        !bounds.containsPoint(center) &&
        (!test.ray.intersectBox(bounds, temp) || temp.distanceTo(center) > maxDistance)
      )
        continue;
      const pos = src.getAttribute('position'),
        bend = src.getAttribute('bend');
      if (mats.every((m) => !m.visible || m.transmission > 0)) continue;
      if (!bend && mats.some((m) => m.positionNode)) unsupported.add(o.name);
      const world = new Float32Array(pos.count * 3);
      for (let k = 0; k < pos.count; k++) {
        if (o.isSkinnedMesh) o.getVertexPosition(k, temp);
        else temp.fromBufferAttribute(pos, k);
        temp.applyMatrix4(mat);
        if (bend) {
          const along = -0.92 * temp.x + 0.38 * temp.z,
            across = 0.38 * temp.x + 0.92 * temp.z;
          const gust =
            0.36 * Math.sin(along * 0.16 - t * 0.91) +
            0.22 * Math.sin(along * 0.053 + across * 0.073 - t * 0.36) +
            0.48;
          const b = bend.getX(k),
            grass = /grass|verge|ground|turf|pennywort/i.test(o.name);
          const d =
            (gust * b * b * (grass ? 0.085 : 0.245) +
              Math.sin(along * 1.35 + temp.y * 0.7 - t * 3.4) * b * (grass ? 0.009 : 0.026)) *
            strength;
          temp.x -= 0.92 * d;
          temp.z += 0.38 * d;
        }
        temp.toArray(world, k * 3);
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(world, 3));
      g.setIndex(src.index);
      if (src.attributes.uv) g.setAttribute('uv', src.attributes.uv);
      g.groups = src.groups.map((k) => ({ ...k }));
      g.drawRange = { ...src.drawRange };
      g.boundsTree = new MeshBVH(g, { strategy: CENTER, indirect: true, verbose: false });
      const proxies = mats.map((m) => {
        if (m.alphaTest > 0) {
          alphaImage(m.map);
          alphaImage(m.alphaMap);
        }
        return new MeshBasicMaterial({ side: DoubleSide, visible: m.visible });
      });
      const mesh = new Mesh(g, Array.isArray(o.material) ? proxies : proxies[0]);
      mesh.raycast = acceleratedRaycast;
      obstacles.push(mesh);
      sources.set(mesh, { name: o.name, mats, index });
    }
  });
  const clearance =
    Math.min(...origins.map((p) => p.y)) +
    maxDistance * Math.min(...directions.map((d) => d.y)) -
    highestCaster;
  if (clearance <= 1) throw Error('Exterior sun rays end below scene ' + clearance);
  function firstExterior() {
    return query.intersectObjects(obstacles, false).find((h) => {
      const source = sources.get(h.object),
        m = source.mats[h.face.materialIndex];
      if (!m.visible || m.transmission > 0) return false;
      const opacity =
        m.alphaTest > 0 ? m.opacity * coverage(m.map, h.uv, 3) * coverage(m.alphaMap, h.uv, 1) : 1;
      return opacity >= m.alphaTest;
    });
  }
  const local = new Raycaster();
  local.firstHitOnly = true;
  local.near = 0.0005;
  local.far = 7;
  const counts = {};
  for (const [view, points] of Object.entries(witness)) {
    const captured = [];
    for (const row of points) {
      if (row.cabinSunMask === undefined) continue;
      let visible = 0;
      for (const [k, d] of directions.entries()) {
        query.ray.origin.fromArray(row.world).addScaledVector(d, 0.0005);
        query.ray.direction.copy(d);
        const hit = firstExterior();
        if (hit) {
          const tag = sources.get(hit.object).name;
          found.set(tag, (found.get(tag) ?? 0) + 1);
          if (!distances.has(tag)) distances.set(tag, []);
          distances.get(tag).push(hit.distance);
        } else visible |= 1 << k;
      }
      let independentOpen;
      if (confidence && row.grid && window.__cabinControls.eligible[view].has(row.x + ',' + row.y)) {
        independentOpen = 0;
        for (const d of independent) {
          query.ray.origin.fromArray(row.world).addScaledVector(d, 0.0005);
          query.ray.direction.copy(d);
          local.ray.copy(query.ray);
          if (
            !local.intersectObjects(window.__cabinControls.cabinSolarObstacles, false).length &&
            !firstExterior()
          )
            independentOpen++;
        }
      }
      captured.push({
        independentOpen,
        x: row.x,
        y: row.y,
        line: row.line,
        grid: row.grid,
        cabinMask: row.cabinSunMask,
        exteriorMask: visible,
      });
    }
    counts[view] = captured;
  }
  return {
    independentDirections: confidence ? independent.length : 0,
    maxDistance,
    highestCaster,
    clearance,
    margin,
    time: t,
    wind: strength,
    sun: sun.toArray(),
    leafCoverage: 'bilinear LOD0 alpha cutout',
    candidateInstances: obstacles.length,
    candidates: [...new Set([...sources.values()].map((o) => o.name))],
    unsupported: [...unsupported],
    blockedDirectionsByFirstSurface: Object.fromEntries(found),
    firstBlockerDistanceMeters: Object.fromEntries(
      [...distances].map(([name, values]) => {
        values.sort((a, b) => a - b);
        return [
          name,
          {
            samples: values.length,
            min: values[0],
            median: values[Math.floor(values.length / 2)],
            p95: values[Math.floor(values.length * 0.95)],
            max: values.at(-1),
          },
        ];
      }),
    ),
    views: counts,
  };
}
