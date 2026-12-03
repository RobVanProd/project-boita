import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {BufferGeometry, Float32BufferAttribute, DynamicDrawUsage, InterleavedBuffer, InterleavedBufferAttribute} from 'three';
import RenderObject from 'three/src/renderers/common/RenderObject.js';
import Attributes from 'three/src/renderers/common/Attributes.js';
import Geometries from 'three/src/renderers/common/Geometries.js';
import {stationGeometryPlugin, streetShadowGeometryChanged} from './station-geometry-pilot.mjs';
import {installStationShadowWork} from './station-shadow-work.mjs';
import {scoreShadowWork} from './station-shadow-work-trial.mjs';

const attribute = () => new Float32BufferAttribute([0,0,0, 0,1,0, 1,0,0], 3);
function scene() {
  // Allocate one prior attribute so version 0 differs from this one's numeric ID.
  attribute();
  const position = attribute(), geometry = new BufferGeometry().setAttribute('position', position);
  const webgpu = {isWebGPUBackend: true}, events = [];
  for (const name of ['createAttribute','createIndexAttribute','updateAttribute','destroyAttribute']) {
    webgpu[name] = attr => events.push([name, attr]);
  }
  const info = {render:{calls:0}, memory:{geometries:0}};
  const geometries = new Geometries(new Attributes(webgpu), info);
  const declarations = [{name:'position', node:null}];
  const ro = Object.assign(Object.create(RenderObject.prototype), {
    object:{geometry}, geometry, material:{isShadowPassMaterial:true}, camera:{userData:{biotaStreetAttributeTrial:true}},
    renderer:{backend:webgpu}, attributes:null, attributesId:null, vertexBuffers:null,
    _nodeBuilderState:{nodeAttributes:declarations}, _geometries:geometries,
  });
  return {position, geometry, info, geometries, ro, events, declarations};
}

function draw(f, pilot=true) {
  // Same geometry-object test that precedes the pilot hook in the upstream getter.
  const ro = f.ro;
  const changed = ro.object.geometry.id !== ro.geometry.id ||
    ((pilot && ro.attributes !== null ? streetShadowGeometryChanged(ro) : null) ?? ro.needsGeometryUpdate);
  if (changed) ro.setGeometry(ro.object.geometry);
  f.info.render.calls++;
  f.geometries.updateForRender(ro);
  return changed;
}

test('stock rebuilds stable ordinary buffers, pilot preserves every upload', () => {
  for (const candidate of [false, true]) {
    const f = scene();
    assert.equal(draw(f, candidate), false);
    const first = f.ro.attributes;
    assert.equal(draw(f, candidate), !candidate);
    assert.equal(f.ro.attributes === first, candidate);
    f.position.needsUpdate = true;
    assert.equal(draw(f, candidate), true);
    f.position.setUsage(DynamicDrawUsage);
    draw(f, candidate); draw(f, candidate);
    assert.deepEqual(f.events.map(e=>e[0]), ['createAttribute','updateAttribute','updateAttribute','updateAttribute']);
  }
});

test('replacement, removal, geometry swap and GPU attribute disposal retain stock inputs', () => {
  for (const candidate of [false, true]) {
    const f = scene(); draw(f, candidate);
    const swapped = attribute();
    f.geometry.setAttribute('position', swapped);
    assert.equal(draw(f, candidate), true);
    assert.equal(f.ro.attributes[0], swapped);
    const replacement = new BufferGeometry().setAttribute('position', attribute());
    f.ro.object.geometry = replacement;
    assert.equal(draw(f, candidate), true);
    assert.equal(f.ro.attributes[0], replacement.getAttribute('position'));
    replacement.dispose();
    assert.equal(f.events.at(-1)[0], 'destroyAttribute');
    draw(f, candidate);
    assert.deepEqual(f.events.at(-1), ['createAttribute', replacement.getAttribute('position')]);
    replacement.deleteAttribute('position');
    assert.throws(() => draw(f, candidate), TypeError);  // The upstream builder dereferences absent geometry inputs.
  }
});

test('node-provided, interleaved, non-street, cabin, non-WebGPU and beauty inputs delegate', () => {
  const f = scene(); draw(f);
  const nodeAttribute = attribute();
  f.declarations.push({name:'nodeAttribute0', node:{attribute:nodeAttribute}});
  f.ro.setGeometry(f.geometry); draw(f);
  assert.equal(streetShadowGeometryChanged(f.ro), null);
  const replacement = attribute();
  f.declarations[1].node.attribute = replacement;
  draw(f);
  assert.equal(f.ro.attributes[1], replacement);
  f.declarations.pop();
  const interleaved = new InterleavedBufferAttribute(new InterleavedBuffer(new Float32Array(9), 3), 3, 0);
  f.geometry.setAttribute('position', interleaved); f.ro.setGeometry(f.geometry); draw(f);
  assert.equal(streetShadowGeometryChanged(f.ro), null);
  f.geometry.setAttribute('position', f.position); f.ro.setGeometry(f.geometry); draw(f);
  f.ro.material.isShadowPassMaterial = false;
  assert.equal(streetShadowGeometryChanged(f.ro), null);
  f.ro.material.isShadowPassMaterial = true; delete f.ro.camera.userData.biotaStreetAttributeTrial;
  assert.equal(streetShadowGeometryChanged(f.ro), null);
  f.ro.camera.userData.biotaStreetAttributeTrial = true; f.ro.renderer.backend.isWebGPUBackend = false;
  assert.equal(streetShadowGeometryChanged(f.ro), null);
});

test('private transform matches the pinned Three build and marks only three street shadow cameras', async () => {
  const plugin = stationGeometryPlugin();
  const renderer = await readFile(new URL('../../node_modules/three/build/three.webgpu.js',import.meta.url),'utf8');
  assert.throws(() => plugin.transform(renderer+' ', '/r/node_modules/three/build/three.webgpu.js'));
  assert.throws(() => plugin.generateBundle());
  const transformed = plugin.transform(renderer,'/r/node_modules/three/build/three.webgpu.js').code;
  assert.equal(transformed.split('const scopedChange = streetShadowGeometryChanged( this );').length, 2);
  const camera = await readFile(new URL('../../src/renderer/shadow-camera.ts',import.meta.url),'utf8');
  const result = plugin.transform(camera,'/r/src/renderer/shadow-camera.ts').code;
  assert.match(result, /if \(!this\.closeFilter && this\.lights\.length === 3\)/);
  assert.doesNotThrow(()=>plugin.generateBundle());
});

test('geometry recorder counts actual allocation, ordinary submissions, and restores hooks', () => {
  const previousWindow=globalThis.window;
  globalThis.window={};
  const f=scene(), camera=f.ro.camera, target={};
  const mesh={id:1, geometry:f.geometry};
  const original=RenderObject.prototype.getAttributes;
  try {
    const renderer={
      _objects:{get:()=>f.ro}, backend:{draw(){}}, getRenderTarget:()=>target,
      renderObject(){
        const ro=this._objects.get();
        if(ro.needsGeometryUpdate)ro.setGeometry(ro.object.geometry);
        ro.getAttributes();
        this.backend.draw(ro);
      },
    };
    installStationShadowWork('geometry');
    window.__BIOTA_TRANSPORT__={renderer,atmosphere:{csm:{lights:[{shadow:{camera,map:target}}]}}};
    renderer.renderObject(mesh,{},camera,f.geometry,f.ro.material);
    const audit=window.__stationShadowAudit;
    for(let i=0;i<120;i++){
      audit.begin(i);renderer.renderObject(mesh,{},camera,f.geometry,f.ro.material);audit.end();
    }
    const witnesses=Array.from({length:120},(_,i)=>String(i));
    const entry={audit:audit.finish(),witnesses,settings:{commit:'fixture'},bundle:'fixture'};
    const reference={witnesses,frames:witnesses.map(()=>({counts:{'shadow 0/test':{draws:1}}}))};
    const totals=scoreShadowWork(entry,reference).cascades['0'];
    assert.deepEqual(totals,{backendDraws:67,setGeometry:67,listBuilds:67,plainListBuilds:67});
    assert.equal(RenderObject.prototype.getAttributes,original);
    entry.audit.frames[80].geometry['0'].backendDraws=0;
    assert.throws(()=>scoreShadowWork(entry,reference),/draw count/);
  } finally {globalThis.window=previousWindow;}
});
