/** Standalone Playwright preloader. Both modes call the original renderer with its original arguments. */
export function installStationShadowWork(mode) {
  const nativeIds=new WeakMap(), signatures=new Map(), passes=new WeakMap(), views=new WeakMap(), restore=[];
  let nextId=1,app,frame,active=null,timer=null;
  const frames=[], meshes={},logicalMeshes={},holdoutObjectTimes={};
  const id=v=>{if(!v)return 0;if(!nativeIds.has(v))nativeIds.set(v,nextId++);return nativeIds.get(v);};
  const intern=list=>{const k=JSON.stringify(list);if(!signatures.has(k))signatures.set(k,signatures.size+1);return signatures.get(k);};
  const wrap=(obj,key,make)=>{
    const original=obj[key];if(typeof original!=='function')throw Error('Missing pinned method '+key);
    obj[key]=make(original);restore.push(()=>{obj[key]=original;});
  };
  function physicalView(view) {return view?(views.get(view) ?? ['unresolved',id(view)]):null;}
  function defaultPass() {return {pipeline:0,index:null,vertices:[],groups:[],viewport:null,scissor:null,blend:null,stencil:0,query:false};}
  function cpu(name,native,self,args) {
    const parent=timer;
    const current={child:0};timer=current;
    const start=performance.now();
    try{return native.apply(self,args);}finally{
      const elapsed=performance.now()-start;
      const row=frame.times[active.light]??={};
      const bucket=row[name]??=[0,0,0];bucket[0]++;bucket[1]+=elapsed;bucket[2]+=elapsed-current.child;
      if(frame.i>=45 && frame.i<112) {
        const light=holdoutObjectTimes[active.light]??={};
        const object=light[active.object.id]??={};
        const entry=object[name]??=[0,0];entry[0]++;entry[1]+=elapsed-current.child;
      }
      if(parent)parent.child+=elapsed;
      timer=parent;
    }
  }
  if(mode==='identity' || mode==='identity-active-slots') {
    const vertexSlots=new WeakMap();
    if(mode==='identity-active-slots') {
      for(const method of ['createRenderPipeline','createRenderPipelineAsync'])wrap(GPUDevice.prototype,method,native=>function(d) {
        const slots=Array.from(d.vertex.buffers??[]).flatMap((layout,i)=>layout==null?[]:[i]);
        const result=native.call(this,d);
        if(method==='createRenderPipeline')vertexSlots.set(result,slots);
        else result.then(p=>vertexSlots.set(p,slots),()=>{});
        return result;
      });
    }
    wrap(GPUTexture.prototype,'createView',native=>function(...args){
      const view=native.apply(this,args),{label,...desc}=args[0]??{};
      views.set(view,[id(this),Object.entries(desc).sort(([a],[b])=>a.localeCompare(b))]);return view;
    });
    wrap(GPUCommandEncoder.prototype,'beginRenderPass',native=>function(d){
      const p=native.call(this,d);
      if(frame) {
        const z=d.depthStencilAttachment,targets=Array.from(d.colorAttachments,a=>a?[physicalView(a.view),physicalView(a.resolveTarget),a.depthSlice??null]:null);
        const attachments=intern([targets,physicalView(z?.view),z?.depthReadOnly??false,z?.stencilReadOnly??false]);
        passes.set(p,{...defaultPass(),attachments});
      }
      return p;
    });
    const proto=GPURenderPassEncoder.prototype;
    const observe=(name,after)=>wrap(proto,name,native=>function(...args){
      const r=native.apply(this,args),p=passes.get(this);if(frame && p)after(p,args);return r;
    });
    observe('setPipeline',(p,[v])=>{p.pipeline=id(v);p.vertexSlots=vertexSlots.get(v);});
    observe('setIndexBuffer',(p,[b,format,offset=0,size])=>{p.index=[id(b),format,offset,size??(b.size-offset)];});
    observe('setVertexBuffer',(p,[slot,b,offset=0,size])=>{p.vertices[slot]=b?[id(b),offset,size??(b.size-offset)]:null;});
    observe('setBindGroup',(p,[slot,b,offsets=[],start=0,length])=>{
      const all=Array.from(offsets);p.groups[slot]=b?[id(b),all.slice(start,length===undefined?undefined:start+length)]:null;
    });
    observe('setViewport',(p,values)=>{p.viewport=values;});
    observe('setScissorRect',(p,values)=>{p.scissor=values;});
    observe('setBlendConstant',(p,[v])=>{p.blend=v[Symbol.iterator]?Array.from(v):[v.r,v.g,v.b,v.a];});
    observe('setStencilReference',(p,[v])=>{p.stencil=v;});
    observe('beginOcclusionQuery',p=>{p.query=true;});observe('endOcclusionQuery',p=>{p.query=false;});
    observe('executeBundles',(p,args)=>{
      if(active && Array.from(args[0]).length) frame.unexaminedBundleExecutions++;
      // WebGPU clears the render pipeline, groups and vertex/index buffers after executeBundles.
      p.pipeline=0;p.vertexSlots=undefined;p.index=null;p.vertices=[];p.groups=[];
    });
    for (const method of ['draw','drawIndexed','drawIndirect','drawIndexedIndirect']) {
      observe(method,(p,args)=>{
        if(!active)return;
        const {object,geometry,material,group,light}=active;
        const indirect=method.endsWith('Indirect');
        const ranges=indirect?[id(args[0]),args[1]]:args;
        // These are cumulative identities. Previously selected unused slots intentionally make matching conservative.
        const logical=intern([light,id(object),id(geometry),group?.start,group?.count,method,ranges]);
        logicalMeshes[logical]=object.id;
        const pipeline=intern([logical,p.pipeline,id(material),material.side]);
        const buffers=intern([pipeline,p.index,p.vertices]);
        const bindings=intern([buffers,p.groups]);
        const full=intern([bindings,p.attachments,p.viewport,p.scissor,p.blend,p.stencil]);
        const eligible=!!p.pipeline && !indirect && !p.query;
        const row=[logical,pipeline,buffers,bindings,full,eligible?1:0];
        if(mode==='identity-active-slots') {
          if(!p.vertexSlots)throw Error('Unrecorded native vertex buffer layout');
          const used=p.vertexSlots.map(slot=>[slot,p.vertices[slot]??null]);
          // Index state and all bind-group state remain conservative in this extra column.
          row.push(intern([pipeline,p.index,used,p.groups,p.attachments,p.viewport,p.scissor,p.blend,p.stencil]));
        }
        frame.draws[light].push(row);
      });
    }
  }
  Object.defineProperty(window,'__BIOTA_TRANSPORT__',{configurable:true,set(value){
    app=value;Object.defineProperty(window,'__BIOTA_TRANSPORT__',{configurable:true,writable:true,value});
    const r=app.renderer,csm=app.atmosphere.csm;
    const lights=csm.lights.map((light,i)=>[String(i),light]);
    if(csm.cabinSun?.light)lights.push(['cabin',csm.cabinSun.light]);
    wrap(r,'renderObject',native=>function(...args){
      if(!frame)return native.apply(this,args);
      const [object,,camera,geometry,material,group]=args;
      const match=lights.find(([,light])=>light.shadow.camera===camera && light.shadow.map===r.getRenderTarget());
      const previous=active;
      active=match?{light:match[0],object,geometry,material,group}:null;
      try {
        if(!active)return native.apply(this,args);
        if(!meshes[object.id])meshes[object.id]={name:object.name,parent:object.parent?.name,geometryId:geometry.id,
          instanced:!!object.isInstancedMesh,skinned:!!object.isSkinnedMesh,hasMorphs:!!object.morphTargetInfluences?.length};
        frame.callbacks[active.light]++;
        return mode==='stages'?cpu('renderObject',native,this,args):native.apply(this,args);
      }finally{active=previous;}
    });
    if(mode==='stages') {
      for(const [name,obj,method] of [
        ['object lookup',r._objects,'get'],['needs refresh',r._nodes,'needsRefresh'],
        ['nodes before',r._nodes,'updateBefore'],['geometry update',r._geometries,'updateForRender'],
        ['node update',r._nodes,'updateForRender'],['binding update',r._bindings,'updateForRender'],
        ['pipeline update',r._pipelines,'updateForRender'],['backend draw',r.backend,'draw'],['nodes after',r._nodes,'updateAfter'],
      ])wrap(obj,method,native=>function(...args){return active && frame?cpu(name,native,this,args):native.apply(this,args);});
    }
    if(mode==='geometry') {
      let observedPrototype;
      const count=key=>{
        if(!active || !frame)return;
        const light=frame.geometry[active.light]??={};
        light[key]=(light[key]??0)+1;
      };
      wrap(r._objects,'get',native=>function(...args){
        const ro=native.apply(this,args);
        const proto=Object.getPrototypeOf(ro);
        if(observedPrototype && observedPrototype!==proto)throw Error('Unexpected RenderObject class');
        if(!observedPrototype){
          observedPrototype=proto;
          wrap(proto,'setGeometry',original=>function(...a){
            count('setGeometry'); return original.apply(this,a);
          });
          wrap(proto,'getAttributes',original=>function(...a){
            const rebuilding=this.attributes===null;
            const result=original.apply(this,a);
            if(rebuilding && active && frame) {
              count('listBuilds');
              const declarations=this.getNodeBuilderState().nodeAttributes;
              if(result.length>0 && result.length===declarations.length && declarations.every((n,i)=>
                n.node===null && result[i].isBufferAttribute && !result[i].isInterleavedBufferAttribute)) count('plainListBuilds');
            }
            return result;
          });
        }
        return ro;
      });
      wrap(r.backend,'draw',native=>function(...a){count('backendDraws');return native.apply(this,a);});
    }
  }});
  window.__stationShadowAudit={
    begin(i) {
      const keys=()=>({'0':0,'1':0,'2':0,cabin:0});
      frame={i,draws:{'0':[],'1':[],'2':[],cabin:[]},callbacks:keys(),times:{},unexaminedBundleExecutions:0};
      if(mode==='geometry')frame.geometry={};
    },
    end() {frames.push(frame);frame=null;return null;},
    finish() {
      for(const undo of restore.reverse())undo();
      return {mode,frames,meshes,logicalMeshes,holdoutObjectTimes,signatures:signatures.size};
    },
  };
}
