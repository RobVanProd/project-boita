import type { Node } from 'three/webgpu';
import { attribute, Fn, int, modelWorldMatrix, modelWorldMatrixInverse, positionLocal, positionPrevious, sin, vec3, vec4 } from 'three/tsl';
import { plantedInstanceMatrix } from '../renderer/instance-motion';

/** The fixed planting transform is shared by current deformation, velocity and shadows. */
export function coastalWindPosition(clock: Node, wind: Node, previousClock: Node, previousWind: Node, grass = false) {
  return Fn(() => {
    const base = positionLocal.toVar(), bend = attribute('bend', 'float');
    const instance = plantedInstanceMatrix();
    const planted = instance.mul(vec4(base, 1)).toVar();
    const rest = modelWorldMatrix.mul(planted).xyz.toVar();
    const along = rest.x.mul(-.92).add(rest.z.mul(.38));
    const across = rest.x.mul(.38).add(rest.z.mul(.92));
    const deformation = (time: Node, strength: Node) => {
      // A slower front modulates the wind load across neighbouring crowns.
      const gust = sin(along.mul(.16).sub(time.mul(.91))).mul(.36)
        .add(sin(along.mul(.053).add(across.mul(.073)).sub(time.mul(.36))).mul(.22)).add(.48);
      const flutter = sin(along.mul(1.35).add(rest.y.mul(.7)).sub(time.mul(3.4)));
      return gust.mul(bend.mul(bend)).mul(grass ? .085 : .245)
        .add(flutter.mul(bend).mul(grass ? .009 : .026)).mul(strength);
    };
    // Project a metre of horizontal wind back into each plant's own frame.
    // Orthogonal basis columns include its rotation, optional tilt and scale.
    const direction = modelWorldMatrixInverse.mul(vec4(-.92, 0, .38, 0)).xyz.toVar();
    const component = (i: number) => {
      const axis = instance.element(int(i)).xyz;
      return direction.dot(axis).div(axis.dot(axis).max(.000001));
    };
    const localDirection = vec3(component(0), component(1), component(2)).toVar();
    // Reuse the planted coordinate. The velocity pass needs the old bend in
    // mesh space, so neither a fresh instance product nor a per-vertex matrix
    // multiplication between the draw and planting matrices is required.
    positionPrevious.assign(planted.xyz.add(direction.mul(deformation(previousClock, previousWind))));
    return base.add(localDirection.mul(deformation(clock, wind)));
  })();
}
