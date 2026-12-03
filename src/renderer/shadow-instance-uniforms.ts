import { InstancedMesh } from 'three';
import type { Node, NodeBuilder, WebGPURenderer } from 'three/webgpu';

type ShadowMaterial = NodeBuilder['material'] & { isShadowPassMaterial?: boolean };
type MatrixBuffer = Node & { bufferType?: string; value?: unknown };

/** Give each unnamed vertex-stage instance buffer a name local to its shadow program. */
export function stabilizeShadowInstanceUniforms(renderer: WebGPURenderer): () => void {
  // In r181.2 the WGSL builder uses the uniform's allocation ID as the unnamed
  // buffer symbol. The same vertex program on another shadow map can then miss
  // Three's source-keyed program cache. Binding order and values stay with Three.
  const backend = renderer.backend as typeof renderer.backend & {
    createNodeBuilder(object: unknown, renderer: WebGPURenderer): NodeBuilder;
  };
  const createNodeBuilder = backend.createNodeBuilder;
  function createWithStableNames(this: typeof backend, object: unknown, owner: WebGPURenderer) {
    const builder = createNodeBuilder.call(this, object, owner);
    if (!(object instanceof InstancedMesh)) return builder;

    const getUniformFromNode = builder.getUniformFromNode;
    const names = new WeakMap<Node, string>();
    let next = 0;
    builder.getUniformFromNode = function(node, type, stage, name) {
      const matrix = node as MatrixBuffer;
      // Nodes assigns the actual override material after creating this builder.
      if (!name && (stage ?? this.shaderStage) === 'vertex' && type === 'buffer'
          && (this.material as ShadowMaterial)?.isShadowPassMaterial === true
          && matrix.bufferType === 'mat4' && matrix.value === object.instanceMatrix.array) {
        name = names.get(node);
        if (name === undefined) {
          name = `BiotaShadowInstanceMatrices${next++}`;
          names.set(node, name);
        }
      }
      return getUniformFromNode.call(this, node, type, stage, name);
    };
    return builder;
  }
  backend.createNodeBuilder = createWithStableNames;
  return () => {
    if (backend.createNodeBuilder === createWithStableNames) backend.createNodeBuilder = createNodeBuilder;
  };
}
