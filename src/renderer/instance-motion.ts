import { InstancedInterleavedBuffer, type InstancedBufferAttribute, type InstancedMesh } from 'three';
import type { Node, NodeBuilder } from 'three/webgpu';
import { buffer, Fn, instanceIndex, instancedBufferAttribute, mat4, vec4 } from 'three/tsl';

const matrices = new WeakMap<InstancedBufferAttribute, Node>();

function staticInstanceMatrix(object: InstancedMesh): Node {
  const source = object.instanceMatrix;
  let matrix = matrices.get(source);
  if (!matrix) {
    // Match Three's 64 KiB uniform-buffer limit. Large grass batches use four
    // interleaved vertex attributes instead of an oversized uniform buffer.
    if (source.count <= 1000) {
      matrix = buffer(source.array, 'mat4', Math.max(source.count, 1)).element(instanceIndex);
    } else {
      const data = new InstancedInterleavedBuffer(source.array, 16, 1);
      const column = (offset: number) => instancedBufferAttribute(data, 'vec4', 16, offset);
      matrix = mat4(column(0), column(4), column(8), column(12));
    }
    matrices.set(source, matrix);
  }
  return matrix;
}

/** Draw-specific transform for a node graph shared by several planted batches. */
export function plantedInstanceMatrix(): Node {
  return Fn((builder: NodeBuilder) => staticInstanceMatrix(builder.object as InstancedMesh))();
}

/**
 * Convert a previous, deformed geometry-local point to the instanced mesh's
 * local frame exactly once. The pinned r181.2 POSITION sub-build runs before
 * its generated instance transform, despite setupPosition()'s JavaScript order.
 * Stock velocity transforms positionLocal but leaves positionPrevious raw.
 *
 * BIOTA's vegetation and rock instance matrices are fixed after construction.
 * Whole-mesh motion still uses Three's previous model matrix. Animated instance
 * matrices would require a separate previous-instance buffer and are unsupported
 * by this helper; using the current matrix for those would conceal their motion.
 */
export function staticInstancePreviousPosition(previousLocal: Node): Node {
  return Fn((builder: NodeBuilder) => {
    const object = builder.object as InstancedMesh;
    return object.isInstancedMesh ? staticInstanceMatrix(object).mul(vec4(previousLocal, 1)).xyz : previousLocal;
  })();
}
