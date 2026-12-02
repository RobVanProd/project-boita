/** Instrument native writes and draw encoding inside the active renderer and shadow callbacks. */
export function installSubmissionAudit() {
  const app = window.__BIOTA_TRANSPORT__;
  const renderer = app.renderer, pipeline = app.pipeline;
  const groups = new WeakMap();
  let records, pass = 'world update', family = 'pass setup', label = '', object, frame = -1;
  const fresh = () => ({draws:0, uniformWrites:0, uniformBytes:0, bufferWrites:0, bufferBytes:0,
    objectCallbacks:0, objectCpuMs:0, buffers:0, allocatedBytes:0, mappedBuffers:0, mappedBytes:0, textureUploads:0,
    textures:0, pipelines:0, asyncPipelines:0, queueSubmits:0,stageCpuMs:0});
  let currentRow;
  function row() {
    if (!records) return;
    const key = pass + '/' + family;
    return currentRow ??= records[key] ??= fresh();
  }
  let activeTimer;
  function scope(change, fn) {
    const parentTimer=activeTimer;
    const timer=records && {start:performance.now(), children:0};
    activeTimer=timer;
    const previous = [pass, family, label, object, currentRow];
    if (change.pass) {pass = change.pass; family = 'pass setup';label = '';object = undefined;}
    if (change.family) {family = change.family;label = change.label;object = change.object;}
    currentRow = null;
    try {return fn();} finally {
      if (timer) {
        const elapsed=performance.now()-timer.start;
        if (parentTimer) parentTimer.children+=elapsed;
        if (change.family) {
          const group=row();
          group.objectCallbacks++;
          group.objectCpuMs+=elapsed-timer.children;
        } else if (change.pass) {
          row().stageCpuMs+=elapsed-timer.children;
        }
      }
      activeTimer=parentTimer;
      [pass, family, label, object, currentRow] = previous;
    }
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
    [app.windshieldReflections,'prepare','windshield reflections'],
    [app.windshieldReflections?.rays,'update','windshield ray update'],
    [app.windshieldReflections?.rays,'collectStatic','windshield scenery'],
    [pipeline.scenePass,'updateBefore','main scene'],[pipeline.screenLight,'updateBefore','SSGI'],
    [pipeline.litTarget,'updateBefore','GI composition'],[pipeline.donorTarget,'updateBefore','GI input'],
    [pipeline.temporal,'updateBefore','temporal resolve'],
  ]) stage(object,method,name);
  app.atmosphere.csm._shadowNodes.forEach((node,i)=>stage(node,'updateBefore','shadow '+i));
  const cabin=app.atmosphere.csm.cabinSun;
  const cabinNodes=cabin?.node?._shadowNodes??[];
  cabinNodes.forEach(node=>stage(node,'updateBefore','cabin shadow'));
  const cabinFrames=[];
  const rays=app.windshieldReflections?.rays;
  wrap(rays,'liveGeometry',function(native,args){
    return args[0].source.isSkinnedMesh?scope({pass:'windshield skinning'},()=>native.apply(this,args)):native.apply(this,args);
  });
  wrap(rays,'triangleRange',function(native,args){
    return rays.sourcePoses.has(args[0])?scope({pass:'windshield posed packing'},()=>native.apply(this,args)):native.apply(this,args);
  });
  stage(rays?.geometry,'upload','windshield geometry upload');
  stage(rays?.frames,'upload','windshield placement upload');
  const rayFrames=[];
  function assign(object) {
    if (groups.has(object)) return groups.get(object);
    let hierarchy = '', family;
    for(let p=object;p;p=p.parent) {
      hierarchy += ' '+p.name;
      if(p.userData.cityVehicleId) {family='City fleet';break;}
      if(p.name.includes('CarConcept-unbranded')) {family='hero coupe';break;}
    }
    if (!family) {
      if (hierarchy.includes('Coastal vegetation')) family='vegetation';
      else if (hierarchy.includes('built environment')) family='built environment';
      else if (hierarchy.includes('coastal-terrain') || hierarchy.includes('Coastal water and launch')) family='terrain and water';
      else if (/traffic|road work pickup|vehicle/i.test(hierarchy)) family='other vehicles';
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
  // Record exact registered geometry submissions independently of object creation IDs.
  const geometryPaths=new WeakMap(), namedPaths=new WeakMap(), groundSources=new WeakMap();
  const groundFrames=[], groundNames=[], groundIds=new Map();
  const sourceGroundName=/^(Meadow grass cell |Dune grass cell |Photographic verge |Station margin grass |Bank grass runners |Pennywort on the mown verge )/;

  const shadowNames=[], namedShadowSources=[], shadowKeys=new Map(), shadowFrames=[];
  function nameMeshes(parent, path, parentName) {
    const siblings=new Map();
    parent.children.forEach((child, i) => {
      const label=child.type+':'+child.name;
      const occurrence=siblings.get(label)??0;
      siblings.set(label,occurrence+1);
      const authored=parentName+'/'+label+'#'+occurrence;
      if (child.isMesh) namedPaths.set(child,authored);
      const key=path+'/'+i+':'+child.name;
      if (child.isMesh) geometryPaths.set(child,key);
      const ground = child.userData.groundSourceCells ?? (child.isInstancedMesh && sourceGroundName.test(child.name) ? [{name:child.name,start:0}] : []);
      if (ground.length) {
        const ranges=new Map();
        for (const {name,start} of ground) {
          if (!groundIds.has(name)) {groundIds.set(name,groundNames.length);groundNames.push(name);}
          ranges.set(start,groundIds.get(name));
        }
        groundSources.set(child,ranges);
      }
      nameMeshes(child,key,authored);
    });
  }
  nameMeshes(app.scene,'world','world');
  function recordGroundDraw(method, args) {
    if (pass!=='main scene') return;
    const cells=groundSources.get(object);
    if (!cells) return;
    const first=method==='drawIndexed' ? args[4]??0 : args[3]??0;
    groundFrames[groundFrames.length-1].push([cells.get(first)??-1,method,args[0],args[1],args[2]??0,method==='drawIndexed'?args[3]??0:0]);
  }
  function recordShadowDraw(method, args) {
    if (!pass.startsWith('shadow ')) return;
    let variants=shadowKeys.get(object);
    if (!variants) {variants=new Map();shadowKeys.set(object,variants);}
    const signature=method+'/'+args.join(',');
    let id=variants.get(signature);
    if (id===undefined) {
      id=shadowNames.length;
      shadowNames.push([geometryPaths.get(object)??null,signature]);
      namedShadowSources.push([namedPaths.get(object)??null,signature]);
      variants.set(signature,id);
    }
    (shadowFrames[shadowFrames.length-1][pass]??=[]).push(id);
  }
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
      counted(proto,method,(r,args)=>{
        r.draws++;
        recordShadowDraw(method,args);
        recordGroundDraw(method,args);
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
    begin(i){frame=i;records={};currentRow=null;shadowFrames.push({});groundFrames.push([]);},
    end(){
      const output=records;records=null;currentRow=null;
      if (cabin) {
        const light=cabin.light, shadow=light?.shadow, map=shadow?.map;
        cabinFrames.push({frame,weight:cabin.weight.value,lightId:light?.id,camera:shadow?.camera.uuid,
          target:map?.uuid,texture:map?.texture.name,autoUpdate:shadow?.autoUpdate});
      }
      if(rays)rayFrames.push({frame,active:app.windshieldReflections.active.value,...rays.stats});
      return output;
    },
    finish(){return {byMaterial:totalsByMaterial,pipelines:eventLog,shadowNames,namedShadowSources,shadowFrames,groundNames,groundFrames,cabinFrames,rayFrames};}
  };
}
