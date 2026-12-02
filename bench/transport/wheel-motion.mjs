/** Moving-camera specular sampling check on the frozen matched pickup.
 * The finer sensor samples the same optics at sixteen times the pixel count.
 */
import {createHash} from 'node:crypto';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright';

const [url, fixture, out] = process.argv.slice(2);
if (!out || !['localhost','127.0.0.1'].includes(new URL(url).hostname)) {
  throw Error('Use LOOPBACK_URL NOON_FIXTURE OUTPUT');
}
const signature = JSON.parse(await readFile(path.join(fixture,'fixture-signature.json'),'utf8'));
await mkdir(out,{recursive:true});
const browser = await chromium.launch({channel:'chrome',headless:true});
try {
  const page = await browser.newPage({viewport:{width:320,height:180},deviceScaleFactor:1});
  const errors = [];
  page.on('pageerror', error=>errors.push(String(error)));
  page.on('console', event=>{if (event.type()==='error') errors.push(event.text());});
  const camera = new URL(url);
  camera.search = new URLSearchParams({preset:'V2',weather:'noon',freeze:'1',time:'42',quality:'high',hideUI:'1',transportFixture:'1'});
  await page.goto(camera.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__BIOTA_TRANSPORT__ && window.__BIOTA__?.ready,null,{timeout:180000});
  await page.exposeFunction('saveWheelFrame',async(name,encoded)=>{
    await writeFile(path.join(out,name),Buffer.from(encoded,'base64'));
  });
  const script = await page.locator('script[src]').first().getAttribute('src');
  const js = await (await page.request.get(new URL(script,url).href)).body();
  const metadata = await page.evaluate(async(expected)=>{
    const api = window.__BIOTA_TRANSPORT__;
    api.stopLoop();
    await api.setWeather('noon');
    window.__BIOTA__.setTime(42);
    const {group,sourceRoots} = window.__BIOTA_FIXTURE_TOOLS__.buildTransportFixture(api.scene,api.camera,'noon',{authoredTangents:true});
    const parts = [];
    for (const mesh of group.children) {
      for (const key of ['position','normal','uv','color','bend','tangent']) {
        const attribute = mesh.geometry.attributes[key];
        if (attribute) parts.push(attribute.array.buffer);
      }
    }
    const digest = await crypto.subtle.digest('SHA-256',await new Blob(parts).arrayBuffer());
    const geometry = Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
    if (geometry!==expected) throw Error('Unexpected fixture geometry '+geometry);
    for (const root of sourceRoots) root.visible=false;
    api.scene.add(group);
    api.field.bind(group);
    api.trafficReflections?.setDonorSubset(group);
    const {camera,renderer} = api;
    const origin = camera.position.clone();
    const poses = [];
    const frames = 16;
    const speed = 1.2;
    for (const scale of [1,4]) {
      renderer.setSize(320*scale,180*scale,false);
      await new Promise(requestAnimationFrame);
      await api.captureLinear('beauty-opaque');
      for (let frame=0;frame<frames;frame++) {
        camera.position.copy(origin);
        camera.translateX(speed * frame / 60);
        camera.updateMatrixWorld(true);
        if (scale===1) poses.push(camera.matrixWorld.toArray());
        await new Promise(requestAnimationFrame);
        const result = await api.captureLinear('beauty-opaque');
        if (result.width!==320*scale || result.height!==180*scale) throw Error('Invalid capture dimensions');
        const linear = new Float32Array(320*180*3);
        for (let y=0;y<180;y++) for (let x=0;x<320;x++) {
          const output=(y*320+x)*3;
          for (let v=0;v<scale;v++) for (let u=0;u<scale;u++) {
            const input=((y*scale+v)*result.width+x*scale+u)*4;
            for (let c=0;c<3;c++) linear[output+c]+=result.data[input+c]/(scale*scale);
          }
        }
        if (!linear.every(Number.isFinite)) throw Error('Nonfinite radiance');
        const reader=new FileReader();
        const encoded=new Promise(resolve=>{reader.onload=()=>resolve(reader.result.split(',')[1]);});
        reader.readAsDataURL(new Blob([linear.buffer]));
        await window.saveWheelFrame(scale+'x-'+frame+'.f32',await encoded);
      }
    }
    return {geometry,poses,projection:camera.projectionMatrix.toArray(),speed,
      width:320,height:180,frames,weather:'noon',time:42,diagnostics:window.__BIOTA__.getDiagnostics(false)};
  },signature.geometrySHA256);
  if (errors.length || metadata.diagnostics.errors.length || metadata.diagnostics.backend!=='webgpu') throw Error(JSON.stringify({errors,diagnostics:metadata.diagnostics}));
  await writeFile(path.join(out,'capture.json'),JSON.stringify({...metadata,script,sha256:createHash('sha256').update(js).digest('hex')},null,2));
} finally {
  await browser.close();
}
