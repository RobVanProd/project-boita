import { BufferGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { anatomicalArm } from '../world/driver-arms';
import { fitRimPads, steeringRimProfile } from '../world/driver-rim';
import grip from '../world/driver-grip.json';
import { addBeardShadow } from '../world/driver-hair';
import { skipperGlasses } from './skipper-glasses';
import { scannedDriverHead } from '../world/driver-scan';
import { driverArmTexture, skipperSkinTexture } from '../materials/textures';
import { helmWheel } from './helm-wheel';
import { workingClothes } from './skipper-workwear';

function armsAtHelm(skin: MeshStandardMaterial) {
  const wheel = helmWheel(skin);
  const points = wheel.geometry.getAttribute('position'),
    ix = wheel.geometry.index!;
  const vertices = Array.from({ length: points.count }, (_, i) => new Vector3().fromBufferAttribute(points, i));
  const edges: [Vector3, Vector3][] = [];
  for (let i = 0; i < ix.count; i += 3)
    for (let j = 0; j < 3; j++) {
      edges.push([vertices[ix.getX(i + j)], vertices[ix.getX(i + ((j + 1) % 3))]]);
    }
  const profile = steeringRimProfile(edges);
  const surfaces: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    // A higher right-hand grip and lower left elbow accommodate the off-centre helm.
    const phi = side > 0 ? 0.47 : Math.PI - 0.19;
    const local = profile.centreAt(phi);
    const tangent = profile.centreAt(phi + 0.002).sub(profile.centreAt(phi - 0.002));
    const twist = Math.atan2(tangent.y, tangent.x) - Math.PI / 2 + (side < 0 ? Math.PI : 0);
    const q = wheel.quaternion.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), twist));
    const centre = local.clone().applyQuaternion(wheel.quaternion).add(wheel.position);
    const wrist = new Vector3(grip.wrist[0] * side, grip.wrist[1], grip.wrist[2]).applyQuaternion(q).add(centre);
    const shoulder = new Vector3(0.09 + side * 0.167, 1.498, -0.867);
    const elbow = new Vector3(0.09 + side * 0.232, 1.291 + (side > 0 ? 0.022 : 0), -0.658);
    const { geometry, positions, indices } = anatomicalArm(shoulder, elbow, wrist, centre, q, side);
    // The launch is narrower than the car cockpit. Ease the last section of
    // forearm into the palm's resting orientation instead of twisting the
    // entire change across the anatomical wrist ring.
    const fitted = geometry.getAttribute('position'),
      atRest = new Vector3(),
      blended = new Vector3();
    for (let i = 0; i < grip.blend.length; i++) {
      if (grip.lower[i] === 0 || grip.blend[i] === 255) continue;
      const fraction = grip.forearm[3 * i] * grip.unitMetres;
      const t = Math.max(0, Math.min(1, (fraction - 0.62) / 0.36));
      if (t === 0) continue;
      atRest.fromArray(grip.positions, 3 * i).multiplyScalar(grip.unitMetres);
      atRest.x *= side;
      atRest.applyQuaternion(q).add(centre);
      blended.fromArray(positions, 3 * i).lerp(atRest, t * t * (3 - 2 * t));
      blended.toArray(positions, 3 * i);
      fitted.setXYZ(i, blended.x, blended.y, blended.z);
    }
    // The launch has a 28 mm rim. Close the relaxed car grip around the smaller
    // tube, tapering the correction out at the palm. The final pad fit samples
    // all triangles of this particular 24-sided helm to respect its flats.
    const wheelInverse = wheel.quaternion.clone().invert();
    const vertex = new Vector3(),
      radial = new Vector3();
    for (let i = 0; i < grip.blend.length; i++) {
      if (grip.blend[i] !== 255) continue;
      vertex
        .fromArray(positions, 3 * i)
        .sub(wheel.position)
        .applyQuaternion(wheelInverse);
      const spine = profile.centreAt(Math.atan2(vertex.y, vertex.x));
      radial.subVectors(vertex, spine);
      const distance = radial.length(),
        fade = Math.max(0, Math.min(1, (0.064 - distance) / 0.035));
      if (distance < 0.001 || fade === 0) continue;
      vertex
        .addScaledVector(radial, (-0.0085 * fade) / distance)
        .applyQuaternion(wheel.quaternion)
        .add(wheel.position);
      vertex.toArray(positions, 3 * i);
    }
    fitRimPads(geometry, positions, wheel.position, wheel.quaternion, local, profile, indices)(local, 0, 0);
    geometry.deleteAttribute('skinIndex');
    geometry.deleteAttribute('skinWeight');
    surfaces.push(geometry);
  }
  const arms = new Mesh(mergeGeometries(surfaces), skin);
  wheel.geometry.dispose();
  surfaces.forEach((g) => g.dispose());
  arms.castShadow = arms.receiveShadow = true;
  arms.name = 'Skipper forearms and hands on the helm';
  return arms;
}

/** One seated operator in launch coordinates. The neck pivot follows roll and heading
 * independently of the scan origin, preserving wheel and seat contact in a turn. */
export function createSkipper() {
  const group = new Group();
  group.name = 'Launch skipper';
  group.userData.assetId = 'biota-launch-skipper';
  const { body, cap } = workingClothes();
  const skin = new MeshStandardMaterial({ color: '#af856f', roughness: 0.63 });
  if (typeof document !== 'undefined' && typeof document.createElementNS === 'function') {
    skin.map = driverArmTexture();
    skin.color.setRGB(1, 1, 1);
  }
  const head = new Group();
  head.name = 'Skipper neck pivot';
  head.position.set(0.09, 1.565, -0.849);
  const skull = new Group();
  skull.position.set(0.003, 0.142, 0.014);
  const face = scannedDriverHead();
  if (face) {
    face.name = 'Skipper photographic head';
    addBeardShadow(face);
    face.material.map = skipperSkinTexture();
    // The scan was recorded with eyes closed. Sun glasses fitted to its temples
    // provide ordinary glare protection for a day working on open water.
    skull.add(skipperGlasses());
    face.castShadow = face.receiveShadow = true;
    skull.add(face);
  } else {
    // Geometry-only tools can inspect seat and hand placement before the browser decodes the scan.
    const oval = new SphereGeometry(1, 18, 16);
    oval.scale(0.086, 0.112, 0.089);
    skull.add(new Mesh(oval, skin));
  }

  skull.add(cap);
  head.add(skull);
  group.add(body, armsAtHelm(skin), head);
  return { group, head };
}
