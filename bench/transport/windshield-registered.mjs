/** Independent CPU visibility at the preregistered centers, using original source
 * textures and transformed triangle geometry (the GPU tables are never read). */
import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  Color,
  Frustum,
  Matrix3,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Group,
  PlaneGeometry,
  DataTexture,
  Raycaster,
  Vector2,
  Vector3,
} from 'three';
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';
import { vec3 } from 'three/tsl';
import { windshieldFrame } from '../../src/atmosphere/windshield-reflections';
import { readLinearTarget } from '../../src/renderer/transport-inspection';
import registration from './windshield-registration.json';

const uv = new Vector2(),
  pixels = new WeakMap(),
  trees = new WeakMap(),
  temp = new Matrix4();
function texel(map, raw, channel) {
  if (!map?.image) return 1;
  let image = pixels.get(map);
  if (!image) {
    const src = map.image;
    if (src.data) image = { data: src.data, width: src.width, height: src.height };
    else {
      const c = new OffscreenCanvas(src.width, src.height),
        ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(src, 0, 0);
      image = ctx.getImageData(0, 0, src.width, src.height);
    }
    pixels.set(map, image);
  }
  map.updateMatrix();
  map.transformUv(uv.copy(raw));
  const fx = uv.x * image.width - 0.5,
    fy = uv.y * image.height - 0.5;
  let value = 0;
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 2; i++) {
      const x = Math.min(image.width - 1, Math.max(0, Math.floor(fx) + i)),
        y = Math.min(image.height - 1, Math.max(0, Math.floor(fy) + j));
      value +=
        (image.data[(x + image.width * y) * 4 + channel] / 255) *
        (i ? fx - Math.floor(fx) : 1 - fx + Math.floor(fx)) *
        (j ? fy - Math.floor(fy) : 1 - fy + Math.floor(fy));
    }
  return value;
}
function sourceSet(root, domain, kind, skinned = 'both') {
  const parts = [];
  function add(o, matrix) {
    if ((skinned === 'exclude' && o.isSkinnedMesh) || (skinned === 'only' && !o.isSkinnedMesh)) return;
    let geometry = o.geometry;
    if (o.isSkinnedMesh) {
      const count = geometry.attributes.position.count,
        pos = new Float32Array(count * 3),
        vector = new Vector3();
      for (let i = 0; i < count; i++) o.getVertexPosition(i, vector).toArray(pos, i * 3);
      const posed = new BufferGeometry();
      posed.setAttribute('position', new Float32BufferAttribute(pos, 3));
      if (geometry.attributes.uv) posed.setAttribute('uv', geometry.attributes.uv);
      posed.setIndex(geometry.index);
      posed.drawRange = { ...geometry.drawRange };
      posed.computeBoundingBox();
      geometry = posed;
    }
    const b = geometry.boundingBox.clone().applyMatrix4(matrix);
    if (!domain.intersectsBox(b)) return;
    const mesh = new Mesh(geometry, o.material);
    mesh.matrixWorld.copy(matrix);
    mesh.matrixAutoUpdate = false;
    mesh.name = o.name;
    let tree = trees.get(mesh.geometry);
    if (!tree) {
      tree = new MeshBVH(mesh.geometry, { indirect: true, verbose: false });
      trees.set(mesh.geometry, tree);
    }
    mesh.geometry.boundsTree = tree;
    mesh.raycast = acceleratedRaycast;
    parts.push({ mesh, kind, b });
  }
  root?.updateWorldMatrix(true, true);
  root?.traverseVisible((o) => {
    if (
      !o.isMesh ||
      Array.isArray(o.material) ||
      o.material.transparent ||
      !o.material.visible ||
      !o.material.colorWrite ||
      !o.layers.isEnabled(0)
    )
      return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    if (o.isInstancedMesh) {
      if (!o.boundingBox) o.computeBoundingBox();
      if (!o.boundingBox.clone().applyMatrix4(o.matrixWorld).intersectsBox(domain)) return;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, temp);
        add(o, temp.premultiply(o.matrixWorld));
      }
    } else add(o, o.matrixWorld);
  });
  return parts;
}
function referenceTree(parts) {
  if (!parts.length) return null;
  const bounds = new Box3();
  for (const p of parts) bounds.union(p.b);
  if (parts.length <= 12) return { bounds, parts };
  const size = bounds.getSize(new Vector3()),
    axis = size.y > size.x && size.y > size.z ? 'y' : size.x > size.z ? 'x' : 'z';
  parts.sort((a, b) => a.b.min[axis] + a.b.max[axis] - (b.b.min[axis] + b.b.max[axis]));
  const mid = parts.length >>> 1;
  return { bounds, children: [referenceTree(parts.slice(0, mid)), referenceTree(parts.slice(mid))] };
}
function nearest(roots, ray, far, omit) {
  let winner = null;
  const scratch = new Vector3();
  const stack = roots.filter(Boolean);
  while (stack.length) {
    const node = stack.pop();
    if (!ray.ray.intersectsBox(node.bounds)) continue;
    if (node.children) {
      stack.push(...node.children);
      continue;
    }
    for (const s of node.parts) {
      if (s.kind===omit || !ray.ray.intersectsBox(s.b)) continue;
      const m = s.mesh.material;
      ray.firstHitOnly = m.alphaTest <= 0;
      ray.far = winner?.distance ?? far;
      const hits = ray.intersectObject(s.mesh, false);
      for (const h of hits) {
        const pass =
          !m.alphaTest ||
          !h.uv ||
          m.opacity * texel(m.map, h.uv, 3) * texel(m.alphaMap, h.uv, 1) >= m.alphaTest;
        if (pass && (!winner || h.distance < winner.distance)) {
          winner = {
            kind: s.kind,
            name: s.mesh.name,
            distance: h.distance,
            point: scratch.copy(h.point).toArray(),
          };
          break;
        }
      }
    }
  }
  return winner;
}
export function registeredWindshield() {
  const a = window.__BIOTA_TRANSPORT__,
    { scene, camera, renderer, windshieldReflections: system } = a;
  if (!system) throw Error('Missing near windshield system');
  a.stopLoop();
  scene.updateWorldMatrix(true, true);
  const pane = scene.getObjectByName('BodyWindshield'),
    hero = scene.getObjectByName('CarConcept-unbranded-licensed-hero'),
    fleet = hero.parent;
  const cars = fleet.children.filter((c) => c.isGroup && c !== hero),
    roadYs = new Map(cars.map((c) => [c, c.position.y]));
  const { center, normal } = windshieldFrame(pane.geometry);
  center.applyMatrix4(pane.matrixWorld);
  normal.applyNormalMatrix(new Matrix3().getNormalMatrix(pane.matrixWorld));
  const horiz = normal.clone().setY(0).normalize(),
    across = new Vector3(0, 1, 0).cross(horiz);
  const cameraRay = new Raycaster(),
    secondRay = new Raycaster(),
    normalMatrix = new Matrix3().getNormalMatrix(pane.matrixWorld);
  const domain = new Box3(center.clone().addScalar(-16), center.clone().addScalar(16));
  const coherent = sourceSet(hero, domain, 'hero', 'exclude');
  const movingArms = [];
  hero.traverseVisible((o) => {
    if (o.isSkinnedMesh) movingArms.push(o);
  });
  const movingArm = movingArms[0];
  const bones = movingArm?.skeleton.bones.map((b) => ({ bone: b, position: b.position.clone() })) ?? [];
  const surroundings = ['coastal-terrain', 'Palmetto Bay — built environment', 'Coastal vegetation'].flatMap(
    (name) => {
      const group = scene.getObjectByName(name);
      if (!group) throw Error('Missing reference scenery ' + name);
      return sourceSet(group, domain, 'scenery');
    },
  );
  const environmentRoots = [referenceTree(coherent), referenceTree(surroundings)];
  const controls = new WeakMap();
  const parts = new Map(),
    originals = new Map();
  for (const car of cars) {
    const f = system.fleets.find((f) => f.root === car);
    if (!f) continue;
    parts.set(car, f.parts);
    for (const p of f.parts) originals.set(p.proxy, p.proxy.material);
  }
  const setMask = (car, mode) => {
    for (const part of parts.get(car)) {
      const original = originals.get(part.proxy);
      if (mode === null) {
        part.proxy.material = original;
        continue;
      }
      let pair = controls.get(original);
      if (!pair) {
        pair = [0, 1].map(
          (v) =>
            new MeshBasicMaterial({
              color: new Color(v, v, v),
              toneMapped: false,
              side: original.side,
              alphaTest: original.alphaTest,
              opacity: original.opacity,
              map: original.alphaTest ? original.map : null,
              alphaMap: original.alphaTest ? original.alphaMap : null,
            }),
        );
        controls.set(original, pair);
      }
      part.proxy.material = pair[mode];
    }
  };
  const [w, h] = renderer.getDrawingBufferSize(new Vector2()).toArray();
  const specs = registration.pairs.map((p) => ({
    ...p,
    ...registration.cameraRigs.find((r) => r.id === p.rig),
  }));
  for (const angle of registration.incidenceControls.anglesDegrees)
    for (const offset of registration.incidenceControls.places)
      specs.push({
        rig: 'incidence-' + angle,
        donor: registration.incidenceControls.donor,
        distance: registration.incidenceControls.distance,
        fov: registration.incidenceControls.fov,
        angle,
        donorOffset: offset,
        cameraTravel: 0,
        blocker: false,
      });
  for (const [i, offset] of registration.firstRenderSweep.donorOffsets.entries())
    specs.push({
      ...registration.cameraRigs[0],
      rig: 'sweep',
      donor: 'city-04',
      cameraTravel: registration.firstRenderSweep.cameraTravel[i],
      donorOffset: offset,
      blocker: false,
    });
  let blocker, remove;
  function pose(s) {
    for (const { bone, position } of bones) bone.position.copy(position);
    hero.updateWorldMatrix(true, true);
    remove?.();
    if (blocker) scene.remove(blocker);
    remove = null;
    blocker = null;
    const car = cars.find((c) => c.userData.cityVehicleId === s.donor);
    if (!car) throw Error('Missing actual vehicle ' + s.donor);
    for (const c of cars) c.visible = c === car;
    let eye, dir;
    if (s.angle) {
      const angle = (s.angle * Math.PI) / 180;
      eye = normal.clone().multiplyScalar(Math.cos(angle)).addScaledVector(across, Math.sin(angle));
      dir = eye.clone().negate().reflect(normal);
    } else {
      dir = horiz.clone().addScaledVector(across, s.side).setY(s.rise).normalize();
      eye = dir.clone().reflect(normal).negate();
    }
    camera.position.copy(center).addScaledVector(eye, s.distance).addScaledVector(across, s.cameraTravel);
    camera.lookAt(center);
    camera.fov = s.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    car.rotation.y = Math.atan2(across.x, across.z);
    car.position.copy(center).addScaledVector(dir, 4);
    if (s.angle) {
      const bounds = new Box3().setFromObject(car),
        offset = bounds.getCenter(new Vector3()).sub(car.position);
      car.position.sub(offset).addScaledVector(new Vector3(0, 1, 0).cross(dir).normalize(), s.donorOffset);
    } else {
      car.position.addScaledVector(across, s.donorOffset);
      car.position.y = roadYs.get(car) + s.lift;
    }
    car.updateWorldMatrix(true, true);
    if (s.blocker) {
      blocker = new Mesh(
        new BoxGeometry(...registration.blocker.dimensions),
        new MeshBasicMaterial({ color: 0x676466 }),
      );
      blocker.position.copy(center).addScaledVector(dir, registration.blocker.distance);
      blocker.rotation.y = Math.atan2(dir.x, dir.z);
      scene.add(blocker);
      remove = system.trackBlockers(blocker);
    }
    if (s.armAcross !== undefined) {
      if (!movingArm) throw Error('Missing actual articulated arm');
      const from = new Box3().setFromObject(movingArm, true).getCenter(new Vector3());
      const target = center.clone().addScaledVector(dir, 1.45).addScaledVector(across, s.armAcross);
      const delta = target.sub(from);
      // Move the bones, leaving the mesh transform and bind pose fixed. The distal joint
      // gets its own offset so a rigid-mesh transform cannot reproduce the control.
      for (const [j, { bone }] of bones.entries()) {
        const point = bone
          .getWorldPosition(new Vector3())
          .add(delta)
          .addScaledVector(across, (j - 1) * s.bend);
        bone.position.copy(bone.parent.worldToLocal(point));
      }
      hero.updateWorldMatrix(true, true);
    }
    return car;
  }
  function primary(reference) {
    const pos = pane.geometry.attributes.position,
      p = new Vector3(),
      xs = [],
      ys = [];
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(pane.matrixWorld).project(camera);
      xs.push((p.x * 0.5 + 0.5) * w);
      ys.push((0.5 - p.y * 0.5) * h);
    }
    const lo = [Math.min(...xs), Math.min(...ys)],
      hi = [Math.max(...xs), Math.max(...ys)],
      seen = new Set(),
      out = [];
    const [nx, ny] = registration.bandGrid;
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const u = (x + 0.5) / nx,
          v = (y + 0.5) / ny,
          px = Math.floor(lo[0] + (hi[0] - lo[0]) * u),
          py = Math.floor(lo[1] + (hi[1] - lo[1]) * v);
        const index = px + py * w;
        if (px < 0 || py < 0 || px >= w || py >= h || seen.has(index)) continue;
        seen.add(index);
        cameraRay.setFromCamera(new Vector2((2 * (px + 0.5)) / w - 1, 1 - (2 * (py + 0.5)) / h), camera);
        cameraRay.near = 0;
        cameraRay.far = 24;
        const hit = cameraRay.intersectObject(pane, false)[0];
        if (!hit) continue;
        if (nearest(reference, cameraRay, hit.distance - 0.003)) continue;
        const n = (hit.normal ?? hit.face.normal).clone().applyNormalMatrix(normalMatrix);
        out.push({
          px,
          py,
          index,
          edge: Math.min(u, v, 1 - u, 1 - v) < 0.2,
          origin: hit.point,
          ray: cameraRay.ray.direction.clone().reflect(n),
        });
      }
    return out;
  }
  function referencePose(index) {
    const spec = specs[index],
      car = pose(spec);
    const sources = [
      ...environmentRoots,
      referenceTree(sourceSet(hero, domain, 'posed-driver', 'only')),
      referenceTree(sourceSet(car, domain, 'donor')),
      referenceTree(sourceSet(blocker, domain, 'blocker')),
    ];
    const grid = primary(sources);
    return { spec, car, sources, grid };
  }
  async function read(grid) {
    const beauty = (await a.captureLinear('beauty-linear')).data;
    const raw = system.rayPass ? (await readLinearTarget(renderer, system.rayPass.target)).data : null;
    const samples = grid.map((p) => {
      const i = p.index * 4;
      return (beauty[i] + beauty[i + 1] + beauty[i + 2]) / 3;
    });
    const covered = raw ? grid.map((p) => raw[p.index * 4 + 3]) : null;
    return { samples, covered };
  }
  async function one(index, saveImages = false, firstUpdate = null) {
    const { spec, car, sources, grid } = referencePose(index);
    let pair = firstUpdate;
    let blackControl;
    if (!pair) {
      setMask(car, 0);
      const first = await read(grid);
      const second = await read(grid);
      blackControl = first.samples.map((v, i) => second.samples[i] - v);
      setMask(car, 1);
      const white = await read(grid);
      pair = [second, white];
    }
    const observations = pair.map((r) => r.samples);
    setMask(car, null);
    const groups = { center: [0, 0, 0, 0], edge: [0, 0, 0, 0] },
      pixels = [];
    for (const [i, p] of grid.entries()) {
      secondRay.set(p.origin.clone().addScaledVector(p.ray, 0.006), p.ray);
      secondRay.near = 0;
      secondRay.far = registration.distanceMetres;
      const witness = nearest(sources, secondRay, registration.distanceMetres);
      const actual = observations[1][i] - observations[0][i],
        found = actual > registration.detectionLinearRgbDifference,
        truth = witness?.kind === 'donor';
      groups[p.edge ? 'edge' : 'center'][(truth ? 0 : 2) + (found ? 0 : 1)]++;
      pixels.push([
        p.px,
        p.py,
        p.edge ? 1 : 0,
        truth ? 1 : 0,
        found ? 1 : 0,
        Math.round(actual * 1e5) / 1e5,
        witness?.kind ?? 'sky',
        pair[1].covered?.[i] ?? null,
        blackControl?.[i] ?? null,
        spec.armAcross!==undefined && witness?.kind==='posed-driver' ? nearest(sources,secondRay,registration.distanceMetres,'posed-driver')?.kind==='donor' : null,
      ]);
    }
    const frustum = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
    );
    let photos;
    if (saveImages) {
      photos = {};
      for (const flag of [false, true]) {
        system.enabled = flag;
        a.pipeline.resetHistory();
        for (let i = 0; i < 12; i++) {
          await new Promise(requestAnimationFrame);
          a.pipeline.render();
        }
        photos[flag ? 'near' : 'static'] = renderer.domElement.toDataURL('image/jpeg', 0.95).split(',')[1];
      }
    }
    return {
      spec,
      groups,
      measurement: firstUpdate
        ? 'first render, independently replayed black and white trajectories'
        : 'settled fixed camera, black-repeat background control',
      offscreen: !frustum.intersectsBox(new Box3().setFromObject(car)),
      eye: camera.position.toArray(),
      donor: car.position.toArray(),
      stats: system.rays?.stats,
      pixels,
      photos,
    };
  }
  async function firstUpdates() {
    const ids = specs.flatMap((s, i) => (s.rig === 'sweep' ? [i] : [])),
      pairs = ids.map(() => []),
      keys = [];
    for (const mask of [0, 1]) {
      // Re-enter each sweep from the same registered starting position and camera.
      const start = referencePose(ids[0]);
      setMask(start.car, mask);
      await read(start.grid);
      await read(start.grid);
      for (const [k, id] of ids.entries()) {
        const { car, grid } = referencePose(id);
        setMask(car, mask);
        const key = grid.map((p) => p.index).join(',');
        if (mask === 0) keys[k] = key;
        else if (keys[k] !== key) throw Error('Moving-camera sample registration changed');
        pairs[k][mask] = await read(grid);
      }
    }
    const rows = [];
    for (const [k, id] of ids.entries()) rows.push({ id, row: await one(id, false, pairs[k]) });
    return rows;
  }
  async function firstExposure() {
    // Prepare the same optical pose without submitting a frame or changing donor materials.
    const { car } = referencePose(1);
    setMask(car, null);
    system.enabled = true;
    const frames = [],
      prepare = system.prepare;
    let prepareCpu = 0;
    system.prepare = function (...args) {
      const start = performance.now();
      try {
        return prepare.apply(this, args);
      } finally {
        prepareCpu = performance.now() - start;
      }
    };
    try {
      for (let i = 0; i < 8; i++) {
        await new Promise(requestAnimationFrame);
        const start = performance.now();
        a.pipeline.render();
        const submitted = performance.now();
        await renderer.backend.device.queue.onSubmittedWorkDone();
        frames.push({
          reflectionCpu: prepareCpu,
          totalCpu: submitted - start,
          drained: performance.now() - start,
        });
      }
    } finally {
      system.prepare = prepare;
    }
    return { frames, stats: { ...system.rays.stats } };
  }
  async function timing(animateArm = false) {
    const { car } = referencePose(1);
    setMask(car, null);
    system.enabled = true;
    for (let i = 0; i < 12; i++) {
      await new Promise(requestAnimationFrame);
      system.prepare(camera);
    }
    const cpu = [],
      uploads = [];
    const distal = movingArm?.skeleton.bones.at(-1);
    const originalRotation = distal?.rotation.z;
    window.__worldTimes.arm();
    for (let i = 0; i < 32; i++) {
      await new Promise(requestAnimationFrame);
      car.position.addScaledVector(across, 0.015 * Math.sin(i * 0.4));
      if (animateArm && distal) {
        distal.rotation.z = originalRotation + 0.08 * Math.sin(i * 0.25);
        hero.updateWorldMatrix(true, true);
      }
      car.updateWorldMatrix(true, true);
      const t = performance.now();
      system.prepare(camera);
      cpu.push(performance.now() - t);
      uploads.push(system.rays?.stats.posedUploadBytes ?? 0);
    }
    if (animateArm && distal) {
      distal.rotation.z = originalRotation;
      hero.updateWorldMatrix(true, true);
    }
    const gpu = await window.__worldTimes.collect(32);
    return { cpu, gpu, posedUploadBytes: uploads, stats: system.rays?.stats };
  }
  async function armUpdates() {
    const n = specs.length;
    const offsets = [-0.55, -0.17, 0.11, 0.46];
    for (const [j, armAcross] of offsets.entries())
      specs.push({ ...specs[1], rig: 'posed-driver', armAcross, bend: (j % 2 ? 1 : -1) * 0.12 });
    const rowsByMode = [];
    for (const mask of [0, 1]) {
      const start = referencePose(1);
      setMask(start.car, mask);
      await read(start.grid);
      const frames = [];
      for (let j = 0; j < offsets.length; j++) {
        const { grid } = referencePose(n + j);
        frames.push(await read(grid));
      }
      rowsByMode.push(frames);
    }
    const results = [];
    for (let j = 0; j < offsets.length; j++)
      results.push(await one(n + j, false, [rowsByMode[0][j], rowsByMode[1][j]]));
    specs.length = n;
    setMask(referencePose(1).car, null);
    return results;
  }
  async function diffuseCard() {
    // Fixed camera, opaque glass geometry and real street field. Remove direct
    // light from the receiving card while retaining the baked surroundings.
    pose(specs[1]);
    for (const car of cars) car.visible = false;
    const toward = center.clone().sub(camera.position).normalize().reflect(normal);
    const cardNormal = toward.clone().negate();
    const group = new Group();
    const card = new Mesh(new PlaneGeometry(3, 2),
      new MeshPhysicalMaterial({color: new Color(.18, .18, .18), roughness: 1, specularIntensity: 0}));
    group.add(card);
    group.position.copy(center).addScaledVector(toward, 3);
    group.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), cardNormal);
    scene.add(group);
    a.field.bind(group);
    system.addVehicle(group, true);
    a.atmosphere.sun.intensity = 0;
    a.atmosphere.sun.colorNode = vec3(0);
    const grid = primary(environmentRoots);
    system.prepare(camera);
    const projected = await readLinearTarget(renderer, system.target);
    const depth = await readLinearTarget(renderer, system.target, 1);
    // Preserve the BVH and all transforms. Empty only the raster capture so
    // every visible donor in the following readback takes the fallback branch.
    const render = renderer.render;
    let fallback, metal, packedMetal;
    const readRayTarget = async () => {
      system.prepare(camera);
      return readLinearTarget(renderer, system.rayPass.target);
    };
    try {
      renderer.render = function(s, cam) {
        return s === system.capture ? this.clear() : render.call(this, s, cam);
      };
      fallback = await readRayTarget();
      card.material.metalness = 1;
      metal = await readRayTarget();
      card.material.metalnessMap = new DataTexture(new Uint8Array([255,255,128,255]),1,1);
      card.material.metalnessMap.needsUpdate = true;
      packedMetal = await readRayTarget();
    } finally {
      renderer.render = render;
    }
    const luma = (buf, i) => .2126*buf[i] + .7152*buf[i+1] + .0722*buf[i+2];
    const samples = [];
    for (const p of grid) {
      secondRay.set(p.origin, p.ray);
      secondRay.near = .006;
      secondRay.far = 14;
      const hit = secondRay.intersectObject(card, false)[0];
      if (!hit || Math.min(hit.uv.x, hit.uv.y, 1-hit.uv.x, 1-hit.uv.y) < .03) continue;
      const ndc = hit.point.clone().applyMatrix4(system.vp.value);
      const x = Math.floor((ndc.x*.5+.5)*projected.width), y = Math.floor((.5-ndc.y*.5)*projected.height);
      if (x<0 || x>=projected.width || y<0 || y>=projected.height) continue;
      const i = 4*(y*projected.width+x), j = 4*p.index;
      const expectedDepth = system.forward.value.dot(hit.point.clone().sub(system.origin.value));
      if (depth.data[i+1]<.5 || Math.abs(expectedDepth-depth.data[i])>.04 || fallback.data[j+3]<.99) continue;
      samples.push({x:p.px,y:p.py,projected:luma(projected.data,i),fallback:luma(fallback.data,j),
        metal:luma(metal.data,j),packedMetal:luma(packedMetal.data,j)});
    }
    if (samples.length < 12) throw Error('Too few independently matched gray-card samples: '+samples.length);
    return {samples,center:group.position.toArray(),normal:cardNormal.toArray(),linearAlbedo:.18};
  }
  return {
    diffuseCard,
    one,
    armUpdates,
    firstUpdates,
    firstExposure,
    timing,
    specs,
    info: {
      resolution: [w, h],
      sourceBranches: surroundings.length,
      heroBranches: coherent.length,
      registration: registration.version,
    },
  };
}
