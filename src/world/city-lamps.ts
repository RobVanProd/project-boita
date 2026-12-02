import {
  type BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial,
  NoColorSpace, type Object3D, Texture, Vector3,
} from 'three';
import { attribute, float, mix, texture, uniform, vec3 } from 'three/tsl';

export function hasCityLampMask(material: MeshStandardMaterial) {
  return !!material.emissiveMap && /_m_veh_(?:light|bulb)$/i.test(material.name);
}

/** Mark each emitter as front or rear in the prepared vehicle's +Z-forward coordinates. */
export function prepareCityLampGeometry(body: Object3D) {
  body.updateMatrixWorld(true);
  const point = new Vector3();
  const seen = new Set<BufferGeometry>();
  let hasRunningMask = false;
  body.traverse(part => {
    if (!(part instanceof Mesh)) return;
    const materials = Array.isArray(part.material) ? part.material : [part.material];
    if (!materials.some(m => m instanceof MeshStandardMaterial && hasCityLampMask(m))) return;
    hasRunningMask ||= materials.some(m => m.userData.biotaLampMask?.runningAlpha === true);
    if (seen.has(part.geometry)) part.geometry = part.geometry.clone();
    seen.add(part.geometry);
    const position = part.geometry.getAttribute('position');
    const front = new Float32Array(position.count);
    for (let i = 0; i < front.length; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld);
      front[i] = point.z > 0 ? 1 : 0;
    }
    part.geometry.setAttribute('cityLampFront', new Float32BufferAttribute(front, 1));
  });
  return hasRunningMask;
}

const linearMasks = new WeakMap<Texture, Texture>();

export function createCityLampState() {
  const drive = uniform(new Vector3());
  const materials = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  return {
    material(source: MeshStandardMaterial) {
      const existing = materials.get(source);
      if (existing) return existing;
      const map = source.emissiveMap!;
      let linear = linearMasks.get(map);
      if (!linear) {
        linear = map.clone();
        linear.colorSpace = NoColorSpace;
        linear.needsUpdate = true;
        linearMasks.set(map, linear);
      }
      const channels = texture(linear);
      const data = source.userData.biotaLampMask;
      // Earlier RGB-only imports retain their headlamp and brake controls.
      const running = data?.runningAlpha === true ? channels.a : float(0);
      const front = attribute('cityLampFront', 'float');
      const headTint = new Color().fromArray(data?.headColor ?? [1, .75, .4]);
      const rearTint = new Color().fromArray(data?.rearColor ?? [1, 0, 0]);
      // Preserve full-mask photopic output while replacing the old green emitter.
      const luminance = .2126 * headTint.r + .7152 * headTint.g + .0722 * headTint.b;
      const gain = .7152 * source.emissive.g / (luminance || 1);
      const head = vec3(headTint.r, headTint.g, headTint.b);
      const rear = vec3(rearTint.r, rearTint.g, rearTint.b);
      const headlight = head.mul(channels.g.mul(front).mul(drive.x).mul(gain));
      const marker = mix(rear, head, front).mul(running).mul(drive.y);
      const brake = rear.mul(channels.r).mul(front.oneMinus()).mul(drive.z);
      const material = source.clone();
      Object.assign(material, {emissiveNode: headlight.add(marker).add(brake)});
      materials.set(source, material);
      return material;
    },
    update(headlamps: boolean, running: number, brake: number) {
      drive.value.set(headlamps ? 5.4 : 0, running, brake);
    },
  };
}
