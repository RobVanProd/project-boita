import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {runInNewContext} from 'node:vm';
import {registerInstanceAliases,aliasSpec,instanceBufferProof,installInstanceAliases} from './station-instance-alias.mjs';
const read=name=>JSON.parse(gunzipSync(readFileSync(new URL('../../docs/media/coastal-d1c0706/station-casters/source-'+name+'.json.gz',import.meta.url))));
const registered=registerInstanceAliases(read('caster-findings').rows,read('caster-programs'));

test('all eleven source pairs agree byte for byte except one declared matrix buffer identity',()=>{
  assert.equal(registered.flatMap(r=>r.controls).length,11);
  const [first]=registered;
  const before=first.controls[0].recipe.v.source,after=first.late.v.source;
  assert.equal(instanceBufferProof(before,after).renamedOccurrences,25);
  assert.throws(()=>instanceBufferProof(before,after.replace('instanceIndex ]','0u ]')));
  assert.throws(()=>instanceBufferProof(before,after.replace('@binding( 6 )','@binding( 12 )')));
});

test('same-device reuse requires the exact shader, layout, pipeline state and previously created native handles',()=>{
  const spec=aliasSpec(registered);
  for(const active of [false,true]) {
    const window={};
    class Device {
      createShaderModule(){return {};} createBindGroupLayout(){return {};} createPipelineLayout(){return {};} createRenderPipeline(){return {};}
    }
    runInNewContext('('+installInstanceAliases.toString()+')(spec,active)',{window,GPUDevice:Device,spec,active});
    const device=new Device();
    for(const r of registered) {
      const pipeline=(recipe)=>{
        const {bindGroupLayouts,...rest}=recipe.layout;
        const layout=device.createPipelineLayout({...rest,bindGroupLayouts:bindGroupLayouts.map(g=>g&&device.createBindGroupLayout(g))});
        const stage=s=>s && {...s.options,module:device.createShaderModule({code:s.source})};
        const vertex=stage(recipe.v),fragment=stage(recipe.f);
        const desc={...recipe.fixed,label:recipe.label,layout,vertex,...(fragment?{fragment}:{})};
        return {handle:device.createRenderPipeline(desc),module:vertex.module,desc};
      };
      const a=pipeline(r.controls[0].recipe),b=pipeline(r.late);
      assert.equal(a.module===b.module,active);assert.equal(a.handle===b.handle,active);
      const mismatched={...b.desc,primitive:{...b.desc.primitive,frontFace:'test-other-winding'}};
      assert.notEqual(device.createRenderPipeline(mismatched),a.handle);
    }
    assert.equal(window.__stationAliasReceipt.pipelines.length,4);
  }
});
