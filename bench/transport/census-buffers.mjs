import { writeFile } from 'node:fs/promises';
import path from 'node:path';

// Used only after draw enumeration, outside every timing measurement.
export async function installBufferCapture(page, output) {
  await page.exposeBinding('writeCensusBuffer', async (_, name, data) => {
    await writeFile(path.join(output, name), Buffer.from(data, 'base64'));
  });
  await page.addInitScript(() => {
    window.captureCensusBuffers = async (seconds, closeWeather = null) => {
      const { renderer, atmosphere, pipeline } = window.__BIOTA_TRANSPORT__;
      const device = renderer.backend.device;
      const send = async (label, data) => {
        const compressed = await new Response(
          new Blob([data]).stream().pipeThrough(new CompressionStream('gzip')),
        ).arrayBuffer();
        const bytes = new Uint8Array(compressed),
          pieces = [];
        for (let i = 0; i < bytes.length; i += 24576)
          pieces.push(String.fromCharCode(...bytes.subarray(i, i + 24576)));
        await window.writeCensusBuffer(seconds + '-' + label + '.gz', btoa(pieces.join('')));
      };
      const capture = async (label, threeTexture, depth) => {
        const tex = renderer.backend.get(threeTexture).texture,
          size = tex.width * tex.height * 4;
        const module = device.createShaderModule({
          code:
            '@group(0) @binding(0) var t: ' +
            (depth ? 'texture_depth_2d' : 'texture_2d<f32>') +
            '; ' +
            '@group(0) @binding(1) var<storage,read_write> out: array<u32>; ' +
            '@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id:vec3u){ let dims=textureDimensions(t); ' +
            'if(any(id.xy>=dims)){return;} let v=textureLoad(t,vec2i(id.xy),0); out[id.y*dims.x+id.x] = ' +
            (depth ? 'bitcast<u32>(v)' : 'pack4x8unorm(v)') +
            '; }',
        });
        const job = await device.createComputePipelineAsync({
          layout: 'auto',
          compute: { module, entryPoint: 'main' },
        });
        const storage = device.createBuffer({
          size,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
        });
        const mapped = device.createBuffer({
          size,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        });
        try {
          const group = device.createBindGroup({
            layout: job.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: tex.createView(depth ? { aspect: 'depth-only' } : {}) },
              { binding: 1, resource: { buffer: storage } },
            ],
          });
          const enc = device.createCommandEncoder(),
            pass = enc.beginComputePass();
          pass.setPipeline(job);
          pass.setBindGroup(0, group);
          pass.dispatchWorkgroups(Math.ceil(tex.width / 8), Math.ceil(tex.height / 8));
          pass.end();
          enc.copyBufferToBuffer(storage, 0, mapped, 0, size);
          device.queue.submit([enc.finish()]);
          await mapped.mapAsync(GPUMapMode.READ);
          await send(label + '-' + tex.width + 'x' + tex.height, mapped.getMappedRange().slice(0));
        } finally {
          mapped.destroy();
          storage.destroy();
        }
      };
      pipeline.resetHistory();
      for (let i = 0; i < 32; i++) {
        await new Promise(requestAnimationFrame);
        pipeline.render();
      }
      const img = document.getElementById('world').toDataURL('image/png');
      await window.writeCensusBuffer(seconds + '-beauty.png', img.split(',')[1]);
      const camera = window.__BIOTA_TRANSPORT__.camera;
      const cameraState = (c) => ({
        near: c.near,
        far: c.far,
        world: c.matrixWorld.toArray(),
        projection: c.projectionMatrix.toArray(),
      });
      const pose = {
        url: location.href,
        width: renderer.domElement.width,
        height: renderer.domElement.height,
        weather: closeWeather ?? 'wet',
        preset: closeWeather ? 'V2' : 'V6',
        worldSeconds: closeWeather ? 42 : 42 + seconds,
        sceneCamera: cameraState(camera),
        cascades: atmosphere.csm.lights.map((l) => cameraState(l.shadow.camera)),
      };
      await window.writeCensusBuffer(seconds + '-pose.json', btoa(JSON.stringify(pose)));
      await capture('camera-depth', pipeline.scenePass.renderTarget.depthTexture, true);
      for (const [idx, light] of atmosphere.csm.lights.entries()) {
        if (closeWeather && idx > 0) continue;
        const map = light.shadow.map;
        await capture('cascade-' + idx + '-depth', map.depthTexture, true);
        await capture('cascade-' + idx + '-rgba8', map.texture, false);
      }
    };
  });
}
