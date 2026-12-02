/** Read the two native PMREMs and fingerprint their actual rendered geometry, placements and tints. */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [base, out] = process.argv.slice(2);
const url = new URL(base);
if (!['127.0.0.1', 'localhost'].includes(url.hostname) || !out) throw Error('Supply a local production preview and an output directory');
url.search = new URLSearchParams({ transportFixture:'1', freeze:'1', time:'42', preset:'V2', weather:'wet', quality:'high', hideUI:'1' });
const browser = await chromium.launch({ channel:'chrome' });
try {
  const page = await browser.newPage({ viewport:{width:1920,height:1080}, deviceScaleFactor:1 });
  await page.goto(url.href, {waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => window.__BIOTA__?.ready, null, {timeout:180000});
  const receipt = await page.evaluate(async () => {
    const t = window.__BIOTA_TRANSPORT__, probe = t.reflections;
    t.stopLoop();
    const hash = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)), v => v.toString(16).padStart(2,'0')).join('');
    const textHash = text => hash(new TextEncoder().encode(text));
    const geometries = new Map();
    async function geometryKey(g) {
      if (!geometries.has(g)) {
        const keys = [];
        for (const [name, attr] of Object.entries({...g.attributes,index:g.index}).sort(([a],[b])=>a.localeCompare(b))) {
          if (!attr) continue;
          const arr = attr.isInterleavedBufferAttribute ? attr.data.array : attr.array;
          const bytes = new Uint8Array(arr.buffer,arr.byteOffset,arr.byteLength);
          keys.push([name,arr.constructor.name,attr.itemSize,attr.normalized,attr.offset??0,attr.data?.stride??0,await hash(bytes)]);
        }
        geometries.set(g,await textHash(JSON.stringify(keys)));
      }
      return geometries.get(g);
    }
    const local = t.camera.matrix.clone(), world = local.clone();
    async function inventory(scene) {
      scene.updateMatrixWorld(true);
      const ids=[], families = new Map();
      for (const mesh of scene.children.filter(o=>o.isMesh)) {
        const geometry = await geometryKey(mesh.geometry);
        const mat=mesh.material;
        const sourcePath = tex => {
          const url = tex?.source?.data?.currentSrc || tex?.source?.data?.src;
          return typeof url === 'string' && /^https?:/.test(url) ? new URL(url).pathname : null;
        };
        const surface = JSON.stringify([mat.type,mat.color?.toArray(),mat.alphaTest,mat.side,mat.vertexColors,sourcePath(mat.map),sourcePath(mat.alphaMap)]);
        const family = mesh.name || '(unlabelled)';
        for(let i=0;i<(mesh.isInstancedMesh?mesh.count:1);i++){
          world.copy(mesh.matrixWorld);
          if(mesh.isInstancedMesh){mesh.getMatrixAt(i,local);world.multiply(local)}
          const data=[...new Float32Array(world.elements)];
          if(mesh.instanceColor) data.push(mesh.instanceColor.getX(i),mesh.instanceColor.getY(i),mesh.instanceColor.getZ(i));
          // Keep repeated records for separate surfaces that share the same geometry and transform.
          ids.push(geometry+':'+surface+':'+data.join(','));
          families.set(family,(families.get(family)??0)+1);
        }
      }
      return { placements:ids.length,drawGroups:scene.children.filter(o=>o.isMesh).length,
        sha256:await textHash(ids.sort().join('\n')),families:Object.fromEntries([...families].sort()) };
    }
    async function target(rt){
      const view=await t.renderer.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height);
      const pixels=new Uint8Array(view.buffer,view.byteOffset,view.byteLength);
      const chunks=[];
      for(let i=0;i<pixels.length;i+=0x6000) chunks.push(String.fromCharCode(...pixels.subarray(i,i+0x6000)));
      return {width:rt.width,height:rt.height,bytes:view.byteLength,format:t.renderer.backend.get(rt.texture).textureDescriptorGPU.format,
        sha256:await hash(pixels),raw:btoa(chunks.join(''))};
    }
    return {lit:await inventory(probe.capture),silhouettes:await inventory(probe.silhouettes),
      radiance:await target(probe.target),coverage:await target(probe.coverageTarget),
      adapter:window.__BIOTA__.getDiagnostics(false).adapter, url:location.href};
  });
  await mkdir(out,{recursive:true});
  for (const key of ['coverage','radiance']) {
    await writeFile(path.join(out,key+'.raw'), Buffer.from(receipt[key].raw,'base64'));
    delete receipt[key].raw;
  }
  await writeFile(path.join(out,'probe.json'),JSON.stringify(receipt,null,2)+'\n');
  console.log(receipt.lit.placements,receipt.radiance.sha256);
} finally { await browser.close(); }
