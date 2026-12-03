/** Browser preloader for the pinned station recorder. Receives no production privileges. */
export function installStationCasterPrograms(exportSources=false) {
  const prefix = 'renderPipeline_ShadowMaterial_';
  const requests = [], handles = new WeakMap(), bound = new WeakMap();
  const phases = new Map(), settledCasters = new Map(), restore = [];
  const sourceMeshes = new WeakMap(), sceneLights=[];
  let app, context, pose = null;
  function wrap(object, name, wrapMethod) {
    const native = object[name];
    object[name] = wrapMethod(native);
    restore.push(() => { object[name] = native; });
  }
  function caster() {
    if (!context) return null;
    const [mesh, override, scene, camera] = context;
    const target = app.renderer.getRenderTarget();
    const csm = app.atmosphere.csm;
    const lights = [...csm.lights.map((light, i) => ['street ' + i, light]),
      ['cabin', csm.cabinSun?.light]];
    for (const light of sceneLights) if (!lights.some(entry=>entry[1] === light))
      lights.push([light.type+' '+(light.name || light.id),light]);
    const matches = lights.filter(([,light]) => light?.shadow?.camera === camera &&
      target != null && light.shadow.map === target);
    const geometry = mesh.geometry, authored = mesh.material;
    return {
      name:mesh.name, objectId:mesh.id, parent:mesh.parent?.name, type:mesh.type,
      scenePass:scene?.name, sourceMaterial:sourceMeshes.get(mesh) ?? null,
      geometryId:geometry?.id, instanced:!!mesh.isInstancedMesh,
      attributes:Object.keys(geometry?.attributes ?? {}).sort(),
      authored:Array.isArray(authored) ? authored.map(m=>m.name) : authored?.name,
      override:override?.type, overrideId:override?.id, frustumCulled:mesh.frustumCulled,
      pass:matches.length === 1 ? matches[0][0] : 'unmatched',
      targetId:target?.uuid, cameraId:camera?.uuid, lightId:matches[0]?.[1]?.id,
    };
  }
  for (const name of ['createRenderPipeline','createRenderPipelineAsync']) {
    wrap(GPUDevice.prototype,name,native=>function(d) {
      const result = native.call(this,d);
      if (!d.label?.startsWith(prefix)) return result;
      const id = requests.length;
      requests.push({id, label:d.label, method:name, requestedAt:performance.now(), pose, caster:caster()});
      function register(h) {
        if (!handles.has(h)) handles.set(h,[id]);
        else handles.get(h).push(id);
      }
      if (name === 'createRenderPipelineAsync') result.then(register,()=>{});
      else register(result);
      return result;
    });
  }
  // The fixture is assigned just after the mandatory first validation draw. Native
  // bindings are visible from navigation; authored render objects from the settled draw.
  Object.defineProperty(window,'__BIOTA_TRANSPORT__',{configurable:true,set(value) {
    app = value;
    app.scene.traverse(o=>{
      if (o.isLight && o.shadow) sceneLights.push(o);
      if (o.isMesh) {
        const materials=Array.isArray(o.material)?o.material:[o.material];
        sourceMeshes.set(o,materials.map(m=>({name:m.name,type:m.type,id:m.id})));
      }
    });
    Object.defineProperty(window,'__BIOTA_TRANSPORT__',{configurable:true,writable:true,value});
    wrap(app.renderer,'_handleObjectFunction',native=>function(...args) {
      const previous = context;
      context = args;
      try { return native.apply(this,args); } finally { context = previous; }
    });
  }});
  for (const proto of [GPURenderPassEncoder.prototype,GPURenderBundleEncoder.prototype]) {
    wrap(proto,'setPipeline',native=>function(handle) {
      const r = native.call(this,handle);
      bound.set(this,handles.get(handle));
      return r;
    });
    for (const method of ['draw','drawIndexed','drawIndirect','drawIndexedIndirect']) {
      wrap(proto,method,native=>function(...args) {
        const r = native.apply(this,args);
        const ids = bound.get(this);
        if (!ids) return r;
        let id=ids[0];
        if (ids.length>1 && context) {
          // A benchmark-only alias can bind one physical handle for two cameras.
          // Resolve the ordinary logical draw using the observed originating object and camera.
          const requested=ids.find(i=>requests[i].pose!==null && requests[i].caster?.objectId===context[0].id &&
            requests[i].caster.cameraId===context[3]?.uuid);
          if (requested!==undefined) id=requested;
        }
        const phase = pose === null ? (app ? 'startup-after-fixture' : 'startup-before-fixture') : 'replay';
        if (phase === 'startup-after-fixture' && context) {
          const key = [id,context[0].id,context[3].id,app.renderer.getRenderTarget()?.uuid].join('/');
          if (!settledCasters.has(key)) settledCasters.set(key,{id,caster:caster(),times:[]});
          settledCasters.get(key).times.push(performance.now());
        }
        const key = id + '/' + phase;
        let row = phases.get(key);
        if (!row) {
          row = {id, phase, draws:0, firstAt:performance.now(), firstPose:pose, firstCaster:caster()};
          phases.set(key,row);
        }
        row.draws++;
        return r;
      });
    }
  }
  window.__stationCasterPrograms = {
    enter(i) {pose=i;},
    async finish() {
      for (const undo of restore.reverse()) undo();
      const selected=new Set(requests.filter(r=>r.pose!==null).map(r=>r.id));
      const lateObjects=new Set(requests.filter(r=>r.pose!==null && r.caster).map(r=>r.caster.objectId));
      for (const row of settledCasters.values()) if (lateObjects.has(row.caster.objectId)) selected.add(row.id);
      const identities = await window.__finishPipelineIdentities(0,performance.now(),
        exportSources ? {prefix,indices:[...selected]} : undefined);
      const shadows = identities.pipelines.filter(r => r.label.startsWith(prefix));
      if (shadows.length !== requests.length) throw Error('Shadow descriptor count mismatch');
      for (const [i,row] of requests.entries()) {
        const fingerprint = shadows[i];
        if (row.label !== fingerprint.label || row.method !== fingerprint.method)
          throw Error('Shadow request order mismatch');
        Object.assign(row,fingerprint);
      }
      const measure=performance.getEntriesByName('biota-settled-draw')[0];
      if (!measure || measure.duration<=0) throw Error('Missing ordinary settled-draw boundaries');
      const settled={start:measure.startTime,end:measure.startTime+measure.duration};
      const observed=[...settledCasters.values()].filter(d=>d.times.some(t=>t>=settled.start && t<=settled.end));
      return {requests,draws:[...phases.values()],settled,settledCasters:observed.map(({id,caster})=>({id,caster})),
        ...(exportSources ? {recipes:identities.recipes} : {})};
    }
  };
}

/** Find exact previous requests and native draws using all five descriptor component hashes. */
export function classifyLateCasters(receipt) {
  return receipt.requests.filter(r=>r.pose !== null).map(request=>{
    const startup = receipt.requests.filter(r=>r.pose === null && r.descriptor === request.descriptor);
    const drawn = receipt.draws.filter(d=>d.phase !== 'replay' && startup.some(r=>r.id === d.id));
    const actual = receipt.draws.find(d=>d.id === request.id && d.phase === 'replay');
    const caster = request.caster ?? actual?.firstCaster;
    const components = ['vertex','fragment','layout','stageOptions','fixedFunction'];
    const settledStatesOfCaster = !caster ? [] : receipt.settledCasters
      .filter(d=>d.caster.objectId===caster.objectId)
      .map(d=>{
        const p=receipt.requests[d.id];
        return {requestId:d.id,pass:d.caster.pass,
          different:components.filter(key=>p[key]!==request[key])};
      });
    return {request, firstDraw:actual ?? null, earlierIdenticalRequests:startup.map(r=>r.id),
      earlierIdenticalDraws:drawn, settledStatesOfCaster, firstReplayDrawVerified:!!actual};
  });
}
