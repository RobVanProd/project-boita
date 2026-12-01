import test from 'node:test';
import assert from 'node:assert/strict';
import { error as threeError, getConsoleFunction, setConsoleFunction, warn as threeWarn } from 'three';
import { captureThreeRenderErrors, validateGraphicsStartup } from '../src/renderer/renderer';

type Device=NonNullable<Parameters<typeof validateGraphicsStartup>[0]>;
function fixture(options:{queue?:Promise<void>;failures?:Partial<Record<GPUErrorFilter,string>>;popFailure?:GPUErrorFilter}={}) {
  const calls:string[]=[],stack:GPUErrorFilter[]=[];
  const device:Device={
    pushErrorScope(filter){calls.push(`push:${filter}`);stack.push(filter);},
    async popErrorScope(){
      const filter=stack.pop()!;calls.push(`pop:${filter}`);
      if(options.popFailure===filter)throw new Error(`${filter} scope unavailable`);
      return options.failures?.[filter]?{message:options.failures[filter]} as GPUError:null;
    },
    queue:{async onSubmittedWorkDone(){calls.push('queue');await options.queue;}},
  };
  return {device,calls,stack};
}

test('startup waits for GPU completion before closing scopes and confirming success',async()=>{
  let finishQueue!:()=>void;
  const queue=new Promise<void>(resolve=>{finishQueue=resolve;});
  const {device,calls,stack}=fixture({queue});
  let complete=false;
  const validation=validateGraphicsStartup(device,[],()=>{calls.push('render');}).then(()=>{complete=true;});
  await Promise.resolve();
  assert.deepEqual(calls,['push:validation','push:out-of-memory','push:internal','render','queue']);
  assert.equal(complete,false);
  finishQueue();await validation;
  assert.deepEqual(calls.slice(-3),['pop:internal','pop:out-of-memory','pop:validation']);
  assert.deepEqual(stack,[]);assert.equal(complete,true);
});

test('startup rejects validation, memory and internal GPU failures with exact messages',async()=>{
  const {device,stack}=fixture({failures:{validation:'Invalid RenderPipeline [sky]',
    'out-of-memory':'Cannot allocate rgba16float target',internal:'Driver compilation failed'}});
  const errors:string[]=[];
  await assert.rejects(validateGraphicsStartup(device,errors,()=>{}),error=>{
    assert.ok(error instanceof Error);
    for(const message of ['Invalid RenderPipeline [sky]','Cannot allocate rgba16float target','Driver compilation failed'])assert.ok(error.message.includes(message));
    return true;
  });
  assert.deepEqual(errors,['WebGPU internal: Driver compilation failed',
    'WebGPU out-of-memory: Cannot allocate rgba16float target','WebGPU validation: Invalid RenderPipeline [sky]']);
  assert.deepEqual(stack,[]);
});

test('startup drains queued work and closes all scopes after a thrown render exception',async()=>{
  const {device,calls,stack}=fixture();const failure=new Error('Material setup failed');
  await assert.rejects(validateGraphicsStartup(device,[],()=>{throw failure;}),error=>error===failure);
  assert.deepEqual(calls.slice(-4),['queue','pop:internal','pop:out-of-memory','pop:validation']);
  assert.deepEqual(stack,[]);
});

test('queue or scope failure cannot leave the other scopes open or return success',async()=>{
  const queue=new Promise<void>((_,reject)=>queueMicrotask(()=>reject(new Error('Device was lost'))));
  const {device,calls,stack}=fixture({queue,popFailure:'internal'});const errors:string[]=[];
  await assert.rejects(validateGraphicsStartup(device,errors,()=>{}),/Device was lost/);
  assert.deepEqual(errors,['WebGPU queue: Device was lost','WebGPU internal error scope: internal scope unavailable']);
  assert.deepEqual(calls.slice(-3),['pop:internal','pop:out-of-memory','pop:validation']);
  assert.deepEqual(stack,[]);
});

test('Three errors consumed by its own scopes still prevent ready and preserve existing logging',async()=>{
  const previous=getConsoleFunction();const logged:unknown[][]=[],errors:string[]=[];
  setConsoleFunction((...parameters)=>logged.push(parameters));
  const priorLogger=getConsoleFunction();const release=captureThreeRenderErrors(message=>errors.push(message));
  try {
    const {device}=fixture();
    await assert.rejects(validateGraphicsStartup(device,errors,async()=>{
      // Mirrors r181 WebGPUPipelineUtils: consume its GPU scope, log the error,
      // then resolve compileAsync instead of throwing to the caller.
      await Promise.resolve();threeError('Invalid RenderPipeline [water]');
    }),/THREE\.Invalid RenderPipeline \[water\]/);
    assert.deepEqual(errors,['THREE.Invalid RenderPipeline [water]']);
    assert.deepEqual(logged,[['error','THREE.Invalid RenderPipeline [water]']]);
    release();assert.equal(getConsoleFunction(),priorLogger);
  } finally {release();setConsoleFunction(previous);}
});

test('warnings and a valid WebGL startup succeed while earlier initialization errors block ready',async()=>{
  const previous=getConsoleFunction();setConsoleFunction(()=>{});const errors:string[]=[];
  const release=captureThreeRenderErrors(message=>errors.push(message));
  try {
    let ran=false;
    await validateGraphicsStartup(undefined,errors,()=>{ran=true;threeWarn('Performance advisory');});
    assert.equal(ran,true);assert.equal(errors.length,0);
    errors.push('WebGPU: initialization failed before shader warmup');
    await assert.rejects(validateGraphicsStartup(undefined,errors,()=>{}),/initialization failed before shader warmup/);
  } finally {release();setConsoleFunction(previous);}
});
