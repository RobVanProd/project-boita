/** Instrument native writes and draw encoding inside the active renderer and shadow callbacks. */
export function installSubmissionAudit() {
  const app = window.__BIOTA_TRANSPORT__;
  const renderer = app.renderer, pipeline = app.pipeline;
  const groups = new WeakMap();
  let records, pass = 'world update', family = 'pass setup', label = '', object, frame = -1;
  const fresh = () => ({draws:0, uniformWrites:0, uniformBytes:0, bufferWrites:0, bufferBytes:0,
    buffers:0, allocatedBytes:0, mappedBuffers:0, mappedBytes:0, textureUploads:0,
    textures:0, pipelines:0, asyncPipelines:0, queueSubmits:0});
  let currentRow;
  function row() {
    if (!records) return;
    const key = pass + '/' + family;
    return currentRow ??= records[key] ??= fresh();
  }
  function scope(change, fn) {
    const previous = [pass, family, label, object, currentRow];
    if (change.pass) {pass = change.pass; family = 'pass setup';label = '';object = undefined;}
    if (change.family) {family = change.family;label = change.label;object = change.object;}
    currentRow = null;
    try {return fn();} finally {[pass, family, label, object, currentRow] = previous;}
  }
  function wrap(object, name, callback) {
    const native=object?.[name];
    if (typeof native !== 'function') return;
    object[name]=function(...args){return callback.call(this, native, args);};
  }
  function stage(object, method, name) {
    wrap(object, method, function(native,args) {return scope({pass:name},()=>native.apply(this,args));});
  }
  for (const [object, method, name] of [
    [pipeline, 'render', 'presentation'], [app.trafficReflections, 'prepare','traffic reflections'],
    [pipeline.scenePass,'updateBefore','main scene'],[pipeline.screenLight,'updateBefore','SSGI'],
    [pipeline.litTarget,'updateBefore','GI composition'],[pipeline.donorTarget,'updateBefore','GI input'],
    [pipeline.temporal,'updateBefore','temporal resolve'],
  ]) stage(object,method,name);
  app.atmosphere.csm._shadowNodes.forEach((node,i)=>stage(node,'updateBefore','shadow '+i));
  function assign(object) {
    if (groups.has(object)) return groups.get(object);
    let hierarchy = '', family;
    for(let p=object;p;p=p.parent) {
      hierarchy += ' '+p.name;
      if(p.userData.cityVehicleId) {family='City fleet';break;}
      if(p.name.includes('CarConcept-unbranded')) {family='hero coupe';break;}
    }
    if (!family) {
      if (/traffic|road work pickup|vehicle/i.test(hierarchy)) family='other vehicles';
      else if (/vegetation|palm|oak|pennywort|grass|rosettes|groundcover|foliage/i.test(hierarchy)) family='vegetation';
      else if (/settlement|building|shoreline forecourt|yard|marina|road|utility/i.test(hierarchy)) family='built environment';
      else if (/terrain|shore|water/i.test(hierarchy)) family='terrain and water';
      else family=object.parent?.name || object.name || 'other';
      if (family.length>65) family=family.slice(0,65);
    }
    groups.set(object,family);
    return family;
  }
  for (const [source,{shell}] of app.trafficReflections.actual) groups.set(shell,assign(source));
  let totalsByMaterial = {}, eventLog = [];
  // These are the already-installed production render callbacks. Wrapping _handleObjectFunction
  // covers the uniform uploads as well as draw(), including a double-sided material's back pass.
  wrap(renderer,'_handleObjectFunction',function(native,args) {
    const object=args[0], mat=object.material;
    const material=Array.isArray(mat)?'material array':mat?.name || args[1]?.name || '(unnamed)';
    return scope({family:assign(object),label:material,object},()=>native.apply(this,args));
  });
  function counted(object,name,extra) {
    wrap(object,name,function(native,args) {
      const r=row();if(r)extra(r,args);
      return native.apply(this,args);
    });
  }
  for(const proto of [GPURenderPassEncoder.prototype,GPURenderBundleEncoder.prototype]){
    for(const method of ['draw','drawIndexed','drawIndirect','drawIndexedIndirect'])
      counted(proto,method,r=>{
        r.draws++;
        const key=pass+'/'+family+'/'+label;
        totalsByMaterial[key]=(totalsByMaterial[key]??0)+1;
      });
  }
  counted(GPUQueue.prototype,'writeBuffer',(r,[buffer,,data,offset=0,length])=>{
    const unit=data.BYTES_PER_ELEMENT||1;
    const bytes=length===undefined?data.byteLength-offset*unit:length*unit;
    r.bufferWrites++;r.bufferBytes+=bytes;
    if(buffer.usage&GPUBufferUsage.UNIFORM){r.uniformWrites++;r.uniformBytes+=bytes;}
  });
  for(const method of ['writeTexture','copyExternalImageToTexture'])
    counted(GPUQueue.prototype,method,r=>r.textureUploads++);
  counted(GPUQueue.prototype,'submit',r=>r.queueSubmits++);
  counted(GPUDevice.prototype,'createBuffer',(r,[d])=>{
    r.buffers++;r.allocatedBytes+=d.size;
    if(d.mappedAtCreation){r.mappedBuffers++;r.mappedBytes+=d.size;}
  });
  counted(GPUDevice.prototype,'createTexture',r=>r.textures++);
  for(const method of ['createRenderPipeline','createRenderPipelineAsync','createComputePipeline','createComputePipelineAsync']){
    counted(GPUDevice.prototype,method,(r,args)=>{
      r.pipelines++;if(method.endsWith('Async'))r.asyncPipelines++;
      const ancestry=[];
      for(let p=object;p;p=p.parent)if(p.name)ancestry.push(p.name);
      eventLog.push({frame,pass,family,ancestry,material:label,method,label:args[0].label});
    });
  }
  window.__submissionAudit={
    begin(i){frame=i;records={};currentRow=null;},
    end(){const output=records;records=null;currentRow=null;return output;},
    finish(){return {byMaterial:totalsByMaterial,pipelines:eventLog};}
  };
}
