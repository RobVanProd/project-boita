import { float, uniform, vec3, property } from 'three/tsl';
import type { Material } from 'three';
import type { Node } from 'three/webgpu';
// Paint has no rain term and the road has no ponded-water mesh. Both are
// repeated controls in the study, with their ordinary material response intact.
export const gates = { asphalt: uniform(1), soil: uniform(1), vegetation: uniform(1) };
export const masks = property('vec3', 'WetSurfaceStudy');
const registered = new WeakMap<Material, Node>();
export function mark(material: Material, id: number, film: Node, soil: Node = float(0)) {
    registered.set(material, vec3(id, film, soil));
}
export function maskFor(material: Material) {
    const tag = registered.get(material);
    if (tag)
        return tag;
    if (['worn-edge-line', 'worn-centre-line'].includes(material.name))
        return vec3(2, 0, 0);
    if (material.name === 'graded-gravel-pavement-transition')
        return vec3(7, 0, 1);
    if (/grass|blade/i.test(material.name))
        return vec3(4, 0, 0);
    if (material.name.startsWith('deposited-leaf'))
        return vec3(8, 0, 0);
    return vec3(0);
}
