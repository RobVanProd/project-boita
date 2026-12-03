/** Read every sample of the actual named shadow map at the registered transition poses. */
export function installStationDepthReadback(allStreet = false) {
  const poses=new Set([0,1,112,113,114,119]);
  const rows=[];
  let pipeline;
  window.__readStationShadowDepth=async pose=>{
    if (!poses.has(pose)) return;
    const {renderer,atmosphere}=window.__BIOTA_TRANSPORT__;
    const device=renderer.backend.device,csm=atmosphere.csm;
    if (!pipeline) {
      const module=device.createShaderModule({label:'bench-station-shadow-depth',code:`
        @group(0) @binding(0) var depthMap: texture_depth_2d;
        @group(0) @binding(1) var<storage,read_write> output: array<u32>;
        @compute @workgroup_size(8,8)
        fn main(@builtin(global_invocation_id) id:vec3u) {
          let size=textureDimensions(depthMap);
          if (all(id.xy<size)) {output[id.y*size.x+id.x]=bitcast<u32>(textureLoad(depthMap,vec2i(id.xy),0));}
        }`});
      pipeline=device.createComputePipeline({layout:'auto',compute:{module,entryPoint:'main'}});
    }
    const lights=allStreet?csm.lights.map((light,i)=>['street '+i,light]):[['street 0',csm.lights[0]]];
    for (const [pass,light] of [...lights,['cabin',csm.cabinSun.light]]) {
      if (pass==='cabin' && !light.shadow.autoUpdate) continue;
      const texture=renderer.backend.get(light.shadow.map.depthTexture).texture;
      const size=texture.width*texture.height*4;
      const gpu=device.createBuffer({size,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});
      const read=device.createBuffer({size,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
      try {
        const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
          {binding:0,resource:texture.createView({aspect:'depth-only',dimension:'2d',arrayLayerCount:1})},
          {binding:1,resource:{buffer:gpu}},
        ]});
        const cmd=device.createCommandEncoder(), compute=cmd.beginComputePass();
        compute.setPipeline(pipeline); compute.setBindGroup(0,group);
        compute.dispatchWorkgroups(Math.ceil(texture.width/8),Math.ceil(texture.height/8));
        compute.end(); cmd.copyBufferToBuffer(gpu,0,read,0,size); device.queue.submit([cmd.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        const bits=read.getMappedRange(),values=new Float32Array(bits);
        let min=Infinity,max=-Infinity;
        for(let i=0;i<values.length;i++){if(values[i]<min)min=values[i];if(values[i]>max)max=values[i];}
        if (!Number.isFinite(min) || min===max) throw Error('Empty or constant '+pass+' depth map');
        const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bits)),v=>v.toString(16).padStart(2,'0')).join('');
        rows.push({pose,pass,width:texture.width,height:texture.height,format:texture.format,sha,min,max});
        read.unmap();
      } finally {read.destroy();gpu.destroy();}
    }
  };
  window.__stationDepthRows=rows;
}
