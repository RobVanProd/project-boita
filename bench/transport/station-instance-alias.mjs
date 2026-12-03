import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(v).digest('hex');

/** One complete identifier and its struct at the same uniform binding. No other byte may change. */
export function instanceBufferProof(a,b) {
  const parse=text=>new Map([...text.matchAll(/@binding\(\s*(\d+)\s*\)\s*@group\(\s*(\d+)\s*\)\s*var<uniform>\s+(NodeBuffer_\d+)\s*:\s*\3Struct\s*;/g)]
    .map(m=>[m[2]+':'+m[1],m[3]]));
  const old=parse(a),fresh=parse(b);
  const changed=[...old].filter(([k,n])=>fresh.has(k) && fresh.get(k)!==n);
  if (old.size!==fresh.size || changed.length!==1) throw Error('Expected precisely one changed uniform-buffer name');
  const [slot,oldName]=changed[0],newName=fresh.get(slot);
  const symbol=new RegExp('\\b'+oldName+'(Struct)?\\b','g');
  if ([...old.values()].includes(newName) || [...fresh.values()].includes(oldName) ||
      a.replace(symbol,(_,suffix)=>newName+(suffix??''))!==b)
    throw Error('WGSL differs beyond a bijective generated buffer rename');
  const type=b.match(new RegExp('struct '+newName+'Struct\\s*\\{\\s*value\\s*:\\s*(array<\\s*mat4x4<f32>,\\s*\\d+\\s*>)\\s*\\}'))?.[1];
  if (!type || !b.includes(newName+'.value[ instanceIndex ]')) throw Error('Expected a single current matrix array');
  return {slot,oldName,newName,type,offset:0,vertexBefore:hash(a),vertexAfter:hash(b),
    renamedOccurrences:[...a.matchAll(symbol)].length};
}

export function registerInstanceAliases(rows,raw) {
  const byHash=new Map(raw.recipes.map(r=>[r.descriptor,r]));
  return rows.map(row=>{
    const r=row.request,late=byHash.get(r.descriptor);
    const controls=row.settledStatesOfCaster.map(s=>{
      const early=raw.requests[s.requestId],recipe=byHash.get(early.descriptor);
      if (s.different.length!==1 || s.different[0]!=='vertex' ||
          ['fragment','layout','stageOptions','fixedFunction'].some(k=>early[k]!==r[k]))
        throw Error('Unmatched pipeline state');
      const proof=instanceBufferProof(recipe.v.source,late.v.source);
      if (proof.vertexBefore!==early.vertex || proof.vertexAfter!==r.vertex) throw Error('WGSL hashes differ from capture');
      return {pass:s.pass,early,recipe,proof};
    });
    return {name:r.caster.name,pass:r.caster.pass,pose:r.pose,late,controls};
  });
}

/** Compare native dictionaries and substitute only a recorded earlier module and pipeline on the same device. */
export function installInstanceAliases(spec,active) {
  let receipt={active,modules:[],pipelines:[],depth:[]};
  const perDevice=new WeakMap();
  function state(d) {
    if (!perDevice.has(d)) perDevice.set(d,{sources:new WeakMap(),canonical:new Map(),handles:new Map(),
      bindLayouts:new WeakMap(),layouts:new WeakMap()});
    return perDevice.get(d);
  }
  function wrap(name,make) {
    const native=GPUDevice.prototype[name];
    GPUDevice.prototype[name]=make(native);
  }
  function sort(v) {
    return Array.isArray(v)?v.map(sort):v && typeof v==='object'
      ?Object.fromEntries(Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>[k,sort(v[k])])):v;
  }
  const key=v=>JSON.stringify(sort(v));
  const early=new Set(spec.map(x=>x.before)), late=new Map(spec.map(x=>[x.after,x]));
  wrap('createShaderModule',native=>function(d) {
    const s=state(this),target=late.get(d.code);
    if (target && d.compilationHints?.length) throw Error('Unsupported shader compilation hints');
    if (target && !s.canonical.has(target.before)) throw Error('Prior native vertex module unavailable');
    const module=active && target ? s.canonical.get(target.before) : native.call(this,d);
    s.sources.set(module,active && target ? target.before : d.code);
    if (target) receipt.modules.push({name:target.name,reused:module===s.canonical.get(target.before)});
    return module;
  });
  wrap('createBindGroupLayout',native=>function(d) {
    const layout=native.call(this,d),{label,...properties}=d;
    state(this).bindLayouts.set(layout,{...properties,entries:Array.from(d.entries).sort((a,b)=>a.binding-b.binding)});
    return layout;
  });
  wrap('createPipelineLayout',native=>function(d) {
    const s=state(this),layout=native.call(this,d),{label,bindGroupLayouts,...rest}=d;
    s.layouts.set(layout,{...rest,bindGroupLayouts:Array.from(bindGroupLayouts,g=>g===null?null:s.bindLayouts.get(g))});
    return layout;
  });
  function dictionary(s,d,source) {
    const {label,layout,vertex,fragment,...fixed}=d;
    const stage=(v,code)=>{if(!v)return null;const {module,...options}=v;return {source:code,options};};
    const declared=s.layouts.get(layout);
    if (!declared || declared.bindGroupLayouts.includes(undefined)) throw Error('Unknown explicit pipeline layout');
    return key({fixed,layout:declared,v:stage(vertex,source),f:stage(fragment,fragment && s.sources.get(fragment.module))});
  }
  wrap('createRenderPipeline',native=>function(d) {
    const s=state(this),v=s.sources.get(d.vertex.module);
    const target=spec.find(x=>x.label===d.label && v===(active?x.before:x.after));
    const isEarly=early.has(v);
    if (!target && !isEarly) return native.call(this,d);
    // Same light override can request several variants. Confirm every field against the registered dictionary.
    const exact=dictionary(s,d,target?target.before:v);
    if (target && exact===target.key && s.handles.has(exact)) {
      const prior=s.handles.get(exact),result=active?prior:native.call(this,d);
      receipt.pipelines.push({name:target.name,pass:target.pass,pose:target.pose,handleReused:prior===result});
      return result;
    }
    const result=native.call(this,d);
    if (isEarly && spec.some(x=>x.before===v && x.key===exact && d.label===x.earlyLabel)) {
      s.handles.set(exact,result);
      s.canonical.set(v,d.vertex.module);
    }
    return result;
  });
  window.__stationAliasReceipt=receipt;
}

/** Canonical dictionary including every non-label WebGPU property and both shader texts. */
export function aliasSpec(registered) {
  const ordered=v=>Array.isArray(v)?v.map(ordered):v && typeof v==='object'
    ?Object.fromEntries(Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>[k,ordered(v[k])])):v;
  return registered.map(({name,pass,pose,late,controls})=>{
    const earlier=controls[0].recipe;
    const normalized={fixed:late.fixed,layout:late.layout,v:{...late.v,source:earlier.v.source},f:late.f};
    const original={fixed:earlier.fixed,layout:earlier.layout,v:earlier.v,f:earlier.f};
    if (JSON.stringify(ordered(normalized))!==JSON.stringify(ordered(original)))
      throw Error('Normalized full pipeline descriptors differ');
    return {name,pass,pose,label:late.label,earlyLabel:earlier.label,before:earlier.v.source,after:late.v.source,
      key:JSON.stringify(ordered(original))};
  });
}
