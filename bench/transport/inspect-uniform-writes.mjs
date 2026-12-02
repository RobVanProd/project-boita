/** A separate fixed-route diagnostic. All hooks are removed before it returns. */
export async function inspectUniformWrites(page) {
  return page.evaluate(async () => {
    const app = window.__BIOTA_TRANSPORT__;
    const backend = app.renderer.backend;
    const originalBinding = backend.updateBinding;
    const originalWrite = GPUQueue.prototype.writeBuffer;
    let currentBinding;
    const byType = {}, byGroup = {};
    const previousBytes = new WeakMap();
    let groupPrototype, originalUpdate, collecting = false;

    function installTypeCounter(binding) {
      let proto = Object.getPrototypeOf(binding);
      while (proto && !Object.hasOwn(proto, 'updateByType')) proto = Object.getPrototypeOf(proto);
      if (!proto) throw Error('Cannot find Three uniform group update');
      groupPrototype = proto;
      originalUpdate = proto.updateByType;
      proto.updateByType = function (uniform) {
        const changed = originalUpdate.call(this, uniform);
        if (collecting) {
          const node = uniform.nodeUniform?.node;
          const group = this.groupNode?.name || this.name || 'unnamed';
          const name = node?.name || node?.property || node?.constructor?.type || 'uniform';
          const key = [group, name, uniform.getType()].join('/');
          const cell = byType[key] ??= {visits: 0, changes: 0};
          cell.visits++;
          if (changed) cell.changes++;
        }
        return changed;
      };
    }
    backend.updateBinding = function (binding) {
      if (!groupPrototype && binding.isNodeUniformsGroup) installTypeCounter(binding);
      const previous = currentBinding;
      currentBinding = binding;
      try { return originalBinding.call(this, binding); }
      finally { currentBinding = previous; }
    };
    GPUQueue.prototype.writeBuffer = function (target, destination, data, offset = 0, size) {
      if (target.usage & GPUBufferUsage.UNIFORM) {
        const typed = ArrayBuffer.isView(data);
        const unit = typed ? data.BYTES_PER_ELEMENT || 1 : 1;
        const byteOffset = (typed ? data.byteOffset : 0) + offset * unit;
        const byteLength = size === undefined ? data.byteLength - offset * unit : size * unit;
        const buffer = typed ? data.buffer : data;
        const words = byteOffset % 4 === 0
          ? new Uint32Array(buffer, byteOffset, byteLength / 4)
          : new Uint32Array(new Uint8Array(buffer, byteOffset, byteLength).slice().buffer);
        const previous = previousBytes.get(target);
        let equal = previous?.destination === destination && previous.words.length === words.length;
        for (let i = 0; equal && i < words.length; i++) equal = previous.words[i] === words[i];
        if (!equal) previousBytes.set(target, {destination, words: words.slice()});
        if (collecting) {
          const key = currentBinding?.groupNode?.name || currentBinding?.name || 'other uniform write';
          const cell = byGroup[key] ??= {writes: 0, bytes: 0, identicalWrites: 0, identicalBytes: 0};
          cell.writes++;
          cell.bytes += words.byteLength;
          if (equal) {
            cell.identicalWrites++;
            cell.identicalBytes += words.byteLength;
          }
        }
      }
      return originalWrite.apply(this, arguments);
    };
    const {renderer, camera} = app;
    const initial = window.__heavyOptics;
    camera.fov = initial.fov;
    camera.near = initial.near;
    camera.far = initial.far;
    camera.updateProjectionMatrix();
    try {
      window.__heavyReset();
      for (let i = 122; i < 146; i++) {
        await new Promise(requestAnimationFrame);
        collecting = i >= 130;
        window.__heavyStep(i);
      }
    } finally {
      backend.updateBinding = originalBinding;
      GPUQueue.prototype.writeBuffer = originalWrite;
      if (groupPrototype) groupPrototype.updateByType = originalUpdate;
    }
    if (!Object.keys(byGroup).length || !Object.keys(byType).length) {
      throw Error('No uniform writes observed');
    }
    return {firstFrame: 130, frames: 16, drawsAfterLastFrame: renderer.info.render.drawCalls, byType, byGroup};
  });
}
