/** Save the actual close shadow source for numerical replay of a frozen receiver test. */
export function installCabinDepthCapture() {
  const { a } = window.__cabinControls;
  const device = a.renderer.backend.device;
  const module = device.createShaderModule({
    code: `
    @group(0) @binding(0) var depthSource: texture_depth_2d;
    @group(0) @binding(1) var<storage,read_write> output: array<f32>;
    @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id:vec3<u32>) {
      let size = textureDimensions(depthSource);
      if(id.x<size.x && id.y<size.y) {
        output[id.y*size.x+id.x] = textureLoad(depthSource,vec2<i32>(id.xy),0);
      }
    }`,
  });
  const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module, entryPoint: 'main' } });
  window.__cabinControls.snapshotDepth = async (name) => {
    const shadow = a.atmosphere.csm.cabinSun.light.shadow;
    const texture = a.renderer.backend.get(shadow.map.depthTexture).texture;
    const { width, height } = texture,
      size = width * height * 4;
    const data = device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const read = device.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    try {
      const bind = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: texture.createView({ aspect: 'depth-only' }) },
          { binding: 1, resource: { buffer: data } },
        ],
      });
      const encoder = device.createCommandEncoder(),
        pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bind);
      pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
      pass.end();
      encoder.copyBufferToBuffer(data, 0, read, 0, size);
      device.queue.submit([encoder.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const buffer = read.getMappedRange().slice(0);
      read.unmap();
      const values = new Float32Array(buffer);
      let min = Infinity,
        max = -Infinity;
      for (let i = 0; i < values.length; i += 31) {
        min = Math.min(min, values[i]);
        max = Math.max(max, values[i]);
      }
      if (!(min >= 0 && max > min && max <= 1))
        throw Error('Invalid close depth interval ' + min + '..' + max);
      const zipped = await new Response(
        new Blob([buffer]).stream().pipeThrough(new CompressionStream('gzip')),
      ).blob();
      const encoded = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.readAsDataURL(zipped);
      });
      await window.__receiveCabinDepth(
        name,
        {
          width,
          height,
          min,
          max,
          projection: shadow.camera.projectionMatrix.toArray(),
          view: shadow.camera.matrixWorldInverse.toArray(),
          transform: shadow.matrix.toArray(),
          near: shadow.camera.near,
          far: shadow.camera.far,
          texelMetres: (shadow.camera.right - shadow.camera.left) / width,
          depthBias: shadow.bias,
          normalBias: shadow.normalBias,
        },
        encoded,
      );
    } catch (e) {
      await window.__receiveCabinDepth(name, { error: String(e) }, null);
    } finally {
      read.destroy();
      data.destroy();
    }
  };
}
