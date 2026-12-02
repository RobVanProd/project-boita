import {
  Float32BufferAttribute,
  BufferGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { batchStatic, quad, rod } from './geometry';
import { scannedDriverHead } from './driver-scan';

type Point = [number, number, number];
interface Fit {
  seat: Point;
  grips: [Point, Point];
  shirt: number;
  hair: number;
}

// Model-space metres, nose +Z. The origin is on the cushion beside the
// front backrest. Both grips are measured surface vertices on the original
// steering wheel, at either side of its upper half.
const cab: Record<string, Fit> = {
  'city-09': {
    seat: [0.576, 1.221, 1.464],
    grips: [[0.418, 1.619, 2.048], [0.736, 1.587, 2.040]],
    shirt: 0x5b7065,
    hair: 0x39322c,
  },
  'city-01': {
    seat: [0.393, 0.806, 0.358],
    grips: [[0.237, 1.221, 0.841], [0.559, 1.188, 0.849]],
    shirt: 0x887b6c,
    hair: 0x3c332e,
  },
  'city-02': {
    seat: [0.406, 0.72, -0.171],
    grips: [
      [0.268, 1.197, 0.473],
      [0.535, 1.204, 0.483],
    ],
    shirt: 0x668495,
    hair: 0x51483d,
  },
  'city-04': {
    seat: [0.417, 0.87, 0.153],
    grips: [
      [0.256, 1.309, 0.79],
      [0.572, 1.338, 0.817],
    ],
    shirt: 0x9b7157,
    hair: 0x44392e,
  },
  'city-03': {
    seat: [0.415, 0.54, -0.125],
    grips: [
      [0.273, 0.978, 0.495],
      [0.562, 0.979, 0.501],
    ],
    shirt: 0x657464,
    hair: 0x302e2c,
  },
};
const prototypes = new Map<string, Group>();

function build(id: string, fit: Fit) {
  const body = new Group();
  const cloth = new MeshStandardMaterial({ color: fit.shirt, roughness: 0.96 });
  const hair = new MeshStandardMaterial({ color: fit.hair, roughness: 0.97 });
  const leather = new MeshStandardMaterial({ color: 0x373a35, roughness: 0.85 });
  const skin = new MeshStandardMaterial({ color: 0xbd8e72, roughness: 0.79 });
  const belt = new MeshStandardMaterial({ color: 0x353a39, roughness: 0.96 });
  const cap = new MeshStandardMaterial({ color: 0x677463, roughness: 0.96 });
  const p = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const ellipsoid = (at: Vector3, scale: Point, m: MeshStandardMaterial) => {
    const mesh = new Mesh(new SphereGeometry(1, 14, 10), m);
    mesh.position.copy(at);
    mesh.scale.set(...scale);
    body.add(mesh);
    return mesh;
  };
  const section = [
    [0.078, 0.147, 0.1, 0.077],
    [0.19, 0.167, 0.115, 0.067],
    [0.34, 0.178, 0.121, 0.042],
    [0.455, 0.204, 0.101, 0.019],
    [0.5, 0.174, 0.085, 0.012],
    [0.542, 0.056, 0.056, 0.004],
  ];
  const pos: number[] = [],
    indices: number[] = [];
  for (let j = 0; j < section.length; j++) {
    const [y, rx, rz, z] = section[j];
    for (let i = 0; i <= 16; i++) {
      const a = (i * Math.PI) / 8;
      pos.push(Math.sin(a) * rx, y, z + Math.cos(a) * rz);
      if (j && i) {
        const d = j * 17 + i;
        indices.push(d - 18, d - 17, d - 1, d - 17, d, d - 1);
      }
    }
  }
  const blouse = new BufferGeometry();
  blouse.setAttribute('position', new Float32BufferAttribute(pos, 3));
  blouse.setIndex(indices);
  blouse.computeVertexNormals();
  body.add(new Mesh(blouse, cloth));
  const faceAt = p(0, 0.665, -0.005);
  rod(body, p(0, 0.512, 0.006), p(0, 0.605, 0), 0.051, skin, 0.048, 12);
  const face = scannedDriverHead();
  if (face) {
    face.position.copy(faceAt);
    face.castShadow = true;
    face.receiveShadow = true;
  } else {
    ellipsoid(faceAt, [0.089, 0.114, 0.093], skin);
    ellipsoid(faceAt.clone().add(p(0, -0.008, 0.089)), [0.017, 0.023, 0.02], skin);
  }
  const cropped = new SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, 1.65),
    v = cropped.getAttribute('position');
  for (let i = 0; i < v.count; i++) {
    const y = v.getY(i);
    v.setY(i, y + Math.min(0, v.getZ(i)) * 0.62 * (1 - Math.max(0, y)));
  }
  cropped.computeVertexNormals();
  const scalp = new Mesh(cropped, id === 'city-04' ? cap : hair);
  scalp.position.copy(faceAt).add(p(0, 0.03, -0.011));
  scalp.scale.set(0.094, 0.097, 0.105);
  body.add(scalp);
  if (id === 'city-04' || id === 'city-09') {
    const brim = ellipsoid(faceAt.clone().add(p(0, 0.041, 0.104)), [0.095, 0.008, 0.077], cap);
    brim.rotation.x = -0.08;
  } else if (id === 'city-03') {
    ellipsoid(faceAt.clone().add(p(0, 0.025, -0.109)), [0.048, 0.043, 0.041], hair);
  }
  const origin = new Vector3(...fit.seat);
  for (const sign of [-1, 1]) {
    const hand = new Vector3(...fit.grips[sign > 0 ? 1 : 0]).sub(origin);
    const shoulder = p(sign * 0.174, 0.446, 0.025);
    const elbow = shoulder.clone().lerp(hand, 0.49);
    elbow.y -= 0.154;
    elbow.x += sign * 0.047;
    const cuff = shoulder.clone().lerp(elbow, 0.68);
    ellipsoid(shoulder, [0.063, 0.066, 0.067], cloth);
    rod(body, shoulder, cuff, 0.065, cloth, 0.054, 12);
    rod(body, cuff, elbow, 0.046, skin, 0.041, 12);
    ellipsoid(elbow, [0.042, 0.043, 0.044], skin);
    const wrist = hand.clone().add(p(-sign * 0.011, -0.028, -0.038));
    rod(body, elbow, wrist, 0.042, skin, 0.026, 12);
    ellipsoid(hand.clone().add(p(0, 0, -0.012)), [0.032, 0.032, 0.025], skin);
    // Four separate knuckles contact the front of the rim; fingertips curl
    // over its far side. The thumb crosses back toward the centre.
    for (let finger = 0; finger < 4; finger++) {
      const offset = (finger - 1.5) * 0.012;
      const knuckle = hand.clone().add(p(sign * offset, 0.008, -0.002));
      const hook = knuckle.clone().add(p(sign * 0.006, 0.013, 0.02));
      rod(body, knuckle, hook, 0.0072, skin, 0.006, 7);
      rod(body, hook, hook.clone().add(p(-sign * 0.007, -0.013, 0.009)), 0.006, skin, 0.0048, 7);
    }
    rod(
      body,
      hand.clone().add(p(-sign * 0.026, -0.012, -0.012)),
      hand.clone().add(p(-sign * 0.033, 0.01, 0.009)),
      0.01,
      skin,
      0.007,
      8,
    );
    const hip = p(sign * 0.105, 0.095, 0.07),
      knee = p(sign * 0.152, 0.025, 0.43),
      ankle = p(sign * 0.145, -0.15, 0.64);
    rod(body, hip, knee, 0.092, leather, 0.07, 12);
    rod(body, knee, ankle, 0.068, leather, 0.043, 10);
  }
  quad(
    body,
    [
      [0.167, 0.47, 0.095],
      [0.132, 0.49, 0.108],
      [-0.125, 0.145, 0.17],
      [-0.094, 0.135, 0.18],
    ],
    belt,
  );
  body.traverse((o) => {
    if (o instanceof Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  const result = batchStatic(body);
  result.position.copy(origin);
  if (face) result.add(face);
  result.name = 'Seated traffic driver · ' + id;
  result.userData.seatCentre = fit.seat;
  result.userData.steeringGrips = fit.grips;
  return result;
}

/** Add a fitted occupant to a moving, normalized imported car. */
export function addCityOccupant(car: Group, assetId: string): void {
  const fit = cab[assetId];
  if (!fit) return;
  let prototype = prototypes.get(assetId);
  if (!prototype) {
    prototype = build(assetId, fit);
    prototypes.set(assetId, prototype);
  }
  car.add(prototype.clone(true));
}
