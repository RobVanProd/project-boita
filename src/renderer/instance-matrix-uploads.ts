import { InstancedMesh, type Object3D, type BufferAttribute } from 'three';
import type { WebGPURenderer } from 'three/webgpu';

type MatrixBinding = {nodeUniform?: {value?: ArrayBufferView}};
type MatrixBackend = {
  updateBinding(binding: MatrixBinding): void;
  get(binding: MatrixBinding): {buffer?: GPUBuffer};
};

/** The pinned r181 WebGPU backend uploads the matrix UBO of each small instanced mesh on
 * each render. A native allocation already holding this exact attribute/version
 * needs no copy. Other uniforms and newly allocated buffers follow the normal path. */
export function retainInstanceMatrixUploads(renderer: WebGPURenderer, vegetation: Object3D): void {
  const attributes = new WeakMap<ArrayBufferView, BufferAttribute>();
  vegetation.traverse(object => {
    if (object instanceof InstancedMesh) attributes.set(object.instanceMatrix.array, object.instanceMatrix);
  });
  const backend = renderer.backend as unknown as MatrixBackend;
  const upload = backend.updateBinding;
  const known = new WeakMap<MatrixBinding, {buffer: GPUBuffer; attribute: BufferAttribute; version: number}>();
  backend.updateBinding = function (binding) {
    const source = binding.nodeUniform?.value;
    const attribute = source && attributes.get(source);
    if (attribute) {
      const buffer = this.get(binding).buffer;
      if (buffer) {
        const previous = known.get(binding);
        if (previous?.buffer === buffer && previous.attribute === attribute && previous.version === attribute.version) return;
        upload.call(this, binding);
        known.set(binding, {buffer, attribute, version: attribute.version});
        return;
      }
    }
    known.delete(binding);
    upload.call(this, binding);
  };
}
