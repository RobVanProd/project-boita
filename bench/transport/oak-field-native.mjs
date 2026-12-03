/** Read the applied diffuse terms by disabling only the weather-scaled bounce coefficient. */
import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import path from "node:path";
const [base, frozen, out, ...requested] = process.argv.slice(2);
const cases = requested.length ? requested : ["back", "front", "overcast"];
if (cases.some(c => !["back", "front", "overcast", "quarter"].includes(c))) throw Error("Unknown oak camera");
if (!out || !["127.0.0.1", "localhost"].includes(new URL(base).hostname))
  throw Error(
    "Usage: oak-field-native.mjs LOCAL_OAK_STUDY FROZEN_CASES FIELD_OUTPUT",
  );
const streetField=process.env.BIOTA_OAK_STREET_FIELD;
if(streetField && !/^[a-f0-9]{64}$/.test(streetField))
  throw Error('The ordinary street requires the SHA-256 of the deployed field');
const sha = (b) => createHash("sha256").update(b).digest("hex");
const json = async (file) =>
  JSON.parse((await readFile(file, "utf8")).replace(/^\uFEFF/, ""));
for (const lighting of cases) {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const dir = path.join(out, lighting),
      volumeDir = path.join(out, lighting === "front" || lighting === "quarter" ? "back" : lighting);
    await mkdir(dir, { recursive: true });
    const page = await browser.newPage({
      viewport: { width: 320, height: 180 },
      deviceScaleFactor: 1,
    });
    const errs = [],
      sources = [], fieldReads=[];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errs.push(m.text()+" "+m.location().url);
    });
    const field = await readFile(path.join(volumeDir, "field.bin.gz")),
      receipt = await json(path.join(volumeDir, "field.json"));
    if (sha(field) !== receipt.bakeSha256) throw Error("Field digest mismatch");
    const studyAtlas=process.env.BIOTA_OAK_ATLAS_DIR;
    if(studyAtlas){
      if(!streetField || process.env.BIOTA_OAK_ATLAS!=="1")throw Error("Local receiver override requires the registered street atlas");
      const assets=new Set(["manifest.json","uv.f32.gz","sky.rgb9e5.gz","bounce.rgb9e5.gz","solar.rgb9e5.gz","solar-energy.r16f.gz"]);
      await page.route("**/street-atlas/**",async route=>{
        const url=new URL(route.request().url());
        const asset=path.posix.basename(url.pathname);
        if(url.origin!==new URL(base).origin || !assets.has(asset))throw Error("Unexpected receiver resource "+url);
        const body=await readFile(path.join(studyAtlas,asset));
        await route.fulfill({body,contentType:asset==="manifest.json"?"application/json":"application/octet-stream"});
      });
    }
    if(streetField){
      page.on("response",response=>{
        if(new URL(response.url()).pathname!=="/assets/lighting/coastal-irradiance.bin.gz")return;
        fieldReads.push(response.body().then(decoded=>{
          const fieldData=decoded[0]===31 && decoded[1]===139 ? gunzipSync(decoded) : decoded;
          if(sha(fieldData)!==streetField)throw Error("Street field readback differs");
          sources.push(response.url());
        }).catch(error=>errs.push(error.message)));
      });
    }else await page.route(
      "**/assets/lighting/coastal-irradiance.bin.gz",
      async (route) => {
        sources.push(route.request().url());
        await route.fulfill({
          body: field,
          contentType: "application/octet-stream",
        });
      },
    );
    await page.exposeFunction("saveBuffer", (n, b) =>
      writeFile(path.join(dir, n), Buffer.from(b, "base64")),
    );
    const u = new URL(base);
    u.search = new URLSearchParams({
      transportFixture: "1",
      quality: "high",
      weather: lighting === "overcast" ? "overcast" : "noon",
      preset: "V2",
      time: "42",
      freeze: "1",
      hideUI: "1",
      ...(streetField ? {oakStreet:"1"} : {}),
      ...(process.env.BIOTA_OAK_SHEET !== undefined ? {oakSheet:process.env.BIOTA_OAK_SHEET} : {}),
      ...(process.env.BIOTA_OAK_SHADOW ? {oakShadow:process.env.BIOTA_OAK_SHADOW} : {}),
      ...(process.env.BIOTA_OAK_FOOTPRINT === "1" ? {oakFootprint:"1"} : {}),
    });
    await page.goto(u.href, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__BIOTA__?.ready ||
      document.querySelector("#unsupported")?.hidden === false, null, {timeout: 160000})
      .catch(async e => { throw Error(JSON.stringify({readyTimeout:e.message, errs,
        text:(await page.locator("body").innerText()).slice(-1200)})); });
    if (!(await page.evaluate(() => window.__BIOTA__?.ready)))
      throw Error(JSON.stringify({errs,text:await page.locator("#unsupported").innerText()}));
    const code = await page.locator("script[src]").first().getAttribute("src"),
      bundle = sha(
        await (await page.request.get(new URL(code, u).href)).body(),
      );
    const phasePath=process.env.BIOTA_OAK_PHASE_REFERENCE;
    const phaseReference=phasePath?await json(phasePath):null;
    if(phaseReference && (phaseReference.bundle!==bundle || phaseReference.field!==streetField ||
        !phaseReference.settings.every(v=>v.clearAirPair && v.atmospherePhase.ssgiFrames===64)))
      throw Error("Different release or incomplete original temporal registration");
    const mid = await json(path.join(frozen, lighting, "scene.json")),
      leaf =
        lighting === "back" && process.env.BIOTA_OAK_ATLAS !== "1"
          ? await json(path.join(out, "back", "leaves.json"))
          : [];
    const run = await page.evaluate(
      async ({ lighting, leaf, mid, useReceiver, useAtlas, compareMips, diffuseSheet, matte, pairedShadows, clearAir, phaseReference, receiverOnly, liveSolar, solarDiagnostics, jitterMean }) => {
        const a = window.__BIOTA_TRANSPORT__,
          s = await window.__OAK_OPEN__(),
          d = window.__BIOTA__.getDiagnostics(false);
        if (
          d.backend !== "webgpu" ||
          !d.adapter.vendor ||
          /swiftshader|llvmpipe|software/i.test(JSON.stringify(d.adapter))
        )
          throw Error("Hardware WebGPU required");
        const clock = (n) =>
          new Promise((resolve) => {
            function next() {
              a.pipeline.render();
              if (--n > 0) requestAnimationFrame(next);
              else resolve();
            }
            requestAnimationFrame(next);
          });
        const save = async (name, data) => {
          const blob = data instanceof Blob ? data : new Blob([data]);
          const b = await new Promise((r) => {
            const f = new FileReader();
            f.onload = () => r(f.result.split(",")[1]);
            f.readAsDataURL(blob);
          });
          await window.saveBuffer(name, b);
        };
        const hashes = {};
        const hash = async (name, data) => {
          const bytes = data instanceof Blob ? await data.arrayBuffer() : data;
          if(name==="scene.json"){
            const registered=JSON.parse(new TextDecoder().decode(bytes));
            if(JSON.stringify(registered.lighting)!==JSON.stringify(mid.lighting))
              throw Error("Registered sky, sun or display exposure differs from the independent reference");
          }
          hashes[name] = Array.from(
            new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
          )
            .map((x) => x.toString(16).padStart(2, "0"))
            .join("");
        };
        s.materials("authored");
        s.setCamera(lighting, "mid");
        await s.export(hash);
        const scale = a.field.scale.value,
          original = scale.clone(),
          settings = [];
        if (original.lengthSq() < 0.0001)
          throw Error("Cannot access applied field energy");
        const control=useReceiver ? await s.receiverControl() : null;
        const atlas=useAtlas ? await s.atlasControl(hashes['geometry.bin']) : null;
        if(liveSolar){
          if(!atlas?.solarTransfer)throw Error("This build does not expose independent direct sunlight");
          atlas.solarTransfer.value=0;
        }
        const views=[{name:"mid",camera:mid.camera},...(matte||useAtlas ? [] : leaf)];
        if(compareMips) views.unshift({name:"base-mip",camera:mid.camera});
        if(control) views.push({name:"vertex",camera:mid.camera},{name:"vertex-local-specular",camera:mid.camera});
        if(atlas) views.push({name:"atlas",camera:mid.camera},{name:"atlas-complete",camera:mid.camera});
        const selected=receiverOnly?views.filter(v=>v.name==="atlas-complete"):views;
        if(!selected.length)throw Error("No registered receiver selected");
        const captures=pairedShadows?selected.flatMap(view=>[{...view,shadow:false},{...view,shadow:true}]):selected;
        for (const v of captures) {
          const prefix=v.name+(v.shadow?"-near":"");
          if(pairedShadows) s.setNearShadow(v.shadow);
          if(atlas){
            atlas.weight.value=v.name.startsWith("atlas")?1:0;
            atlas.screenReplacement.value=v.name==="atlas-complete"?0:1;
          }
          if(compareMips && (v.name==="mid" || v.name==="base-mip"))s.setSprigMipMode(v.name==="mid");
          if(control){
            control.weight.value=v.name.startsWith("vertex")?1:0;
            control.localSpecular.value=v.name==="vertex-local-specular"?1:0;
          }
          const c = a.camera;
          c.matrixWorld.fromArray(v.camera.world);
          c.matrixWorld.decompose(c.position, c.quaternion, c.scale);
          c.updateMatrixWorld(true);
          if (
            Math.max(
              ...c.projectionMatrix
                .toArray()
                .map((p, i) => Math.abs(p - v.camera.projection[i])),
            ) > 1e-6
          )
            throw Error("Projection mismatch");
          a.pipeline.resetHistory();
          if(matte) {
            const restore=s.beginFoliageMatte();
            try {
              await clock(72);
              const target=a.pipeline.temporal._resolveRenderTarget;
              const half=await a.renderer.readRenderTargetPixelsAsync(target,0,0,320,180);
              const values=new Float32Array(new Float16Array(half.buffer,half.byteOffset,half.length));
              if(!values.every(Number.isFinite))throw Error("Nonfinite foliage matte");
              await save(prefix+"-coverage-resolved.f32",values);
            } finally {restore();}
          }
          const temporal=a.pipeline.temporal, gi=a.pipeline.screenLight;
          const registeredPhase=phaseReference?.settings.find(old=>old.name===prefix);
          if(phaseReference && (!registeredPhase || JSON.stringify(registeredPhase.camera)!==JSON.stringify(c.matrixWorld.toArray())))
            throw Error("Different camera in temporal phase control");
          if(registeredPhase)temporal._jitterIndex=registeredPhase.atmospherePhase.initialJitter;
          const jitter=clearAir?temporal._jitterIndex:null, phases=[];
          const originalGI=clearAir&&gi?gi.updateBefore:null;
          if(originalGI)gi.updateBefore=function(frame){
            let input=frame;
            if(registeredPhase) {
              const value=registeredPhase.atmospherePhase.ssgiPhase[phases.length];
              if(value===undefined)throw Error("Extra SSGI phase in the receiver test");
              input=Object.create(frame);input.frameId=value;
            }
            phases.push(input.frameId);
            return originalGI.call(this,input);
          };
          try{await clock(useReceiver || useAtlas ? 64 : 18);}
          finally{if(originalGI)gi.updateBefore=originalGI;}
          if (useReceiver || useAtlas) {
            const target=a.pipeline.temporal._resolveRenderTarget;
            if(target.width!==320 || target.height!==180 || target.texture.name!=="TRAANode.resolve")
                throw Error("Unexpected native temporal target");
            const half=await a.renderer.readRenderTargetPixelsAsync(target,0,0,320,180);
            const linear=new Float32Array(new Float16Array(half.buffer,half.byteOffset,half.length));
            if(!linear.every(Number.isFinite))throw Error("Nonfinite temporal readback");
            await save(prefix+"-resolved.f32",linear);
            if(clearAir) {
              const fog=a.scene.fog, node=a.scene.fogNode;
              if(!fog || !node)throw Error("The original street no longer has its registered atmosphere");
              try{
                let phase=0;
                a.scene.fog=null;a.scene.fogNode=null;
                temporal._jitterIndex=jitter;a.pipeline.resetHistory();
                if(originalGI)gi.updateBefore=function(frame){
                  if(phase>=phases.length)throw Error("Unexpected extra GI input for the clear-air pair");
                  const fixed=Object.create(frame);fixed.frameId=phases[phase++];
                  return originalGI.call(this,fixed);
                };
                await clock(64);
                if(phase!==phases.length)throw Error("The sky-lit pair used different SSGI samples");
                const pixels=await a.renderer.readRenderTargetPixelsAsync(target,0,0,320,180);
                const clear=new Float32Array(new Float16Array(pixels.buffer,pixels.byteOffset,pixels.length));
                if(!clear.every(Number.isFinite))throw Error("Nonfinite clear-air resolve");
                await save(prefix+"-resolved-clear.f32",clear);
              }finally{
                if(originalGI)gi.updateBefore=originalGI;
                a.scene.fog=fog;a.scene.fogNode=node;a.pipeline.resetHistory();
              }
            }
          }
          const footprintPhases=[];
          if(jitterMean && clearAir && prefix==="atlas-complete"){
            const prev=temporal._jitterIndex;
            const projection=c.projectionMatrix.clone(),inverse=c.projectionMatrixInverse.clone();
            let mean;
            try{
              temporal._jitterIndex=jitter;
              for(let i=0;i<64;i++){
                temporal.setViewOffset(320,180);
                footprintPhases.push([temporal._jitterIndex,c.view.offsetX,c.view.offsetY]);
                const sample=await a.captureLinear("beauty-opaque");
                if(!mean)mean=new Float64Array(sample.data.length);
                for(let k=0;k<mean.length;k++)mean[k]+=sample.data[k];
                temporal.clearViewOffset();
              }
              const averaged=Float32Array.from(mean,x=>x/64);
              if(!averaged.every(Number.isFinite))throw Error("Invalid jitter footprint integral");
              await save(prefix+"-opaque-footprint-mean.f32",averaged);
            }finally{
              c.clearViewOffset();temporal._jitterIndex=prev;
              c.projectionMatrix.copy(projection);c.projectionMatrixInverse.copy(inverse);
            }
          }
          const snap = async (view, name) => {
            await a.captureLinear(view);
            const r = await a.captureLinear(view);
            if (!r.data.every(Number.isFinite))
              throw Error("Non-finite " + name);
            await save(prefix + "-" + name + ".f32", r.data);
          };
          if(pairedShadows || solarDiagnostics)await snap("direct","direct");
          if(solarDiagnostics) {
            await snap("reflections","environment-specular");
            await snap("normals","normals");
            await snap("roughness","roughness");
          }
          await snap("indirect", "diffuse");
          await snap("beauty-opaque", "opaque");
          await snap("albedo", "albedo");
          if(useReceiver && v.name === "mid"){
            await snap("direct","direct");await snap("reflections","glossy");
            await snap("normals","normals");await snap("roughness","roughness");
          }
          await save(
            prefix + "-composite.f32",
            (await a.captureCompositeLinear()).data,
          );
          scale.set(0, 0, 0);
          if(control)control.bounce.value=0;
          if(atlas)atlas.bounce.value=0;
          await snap("indirect", "sky");
          scale.copy(original);
          if(control)control.bounce.value=1;
          if(atlas)atlas.bounce.value=1;
          if (v.name === "mid" || v.name.startsWith("atlas") || v.name.startsWith("vertex") || v.name === "base-mip") {
            s.wood.visible = false;
            await snap("albedo", "without-wood");
            s.wood.visible = true;
            if (mid.audit.specimen === "released-station-oak") {
              s.leaves.visible = false;
              try { await snap("albedo", "without-leaves"); }
              finally { s.leaves.visible = true; }
            }
          } else {
            // Keep the selected indexed blade, all wood and neutral ground. All sky and bounce data above were
            // captured on the complete specimen. This pass only identifies its visible coverage for scoring.
            const g = s.leaves.geometry,
              range = { ...g.drawRange };
            g.setDrawRange(v.firstIndex ?? v.blade * 6, v.indexCount ?? 6);
            try {
              await snap("albedo", "selected");
            } finally {
              g.setDrawRange(range.start, range.count);
            }
          }
          settings.push({
            name: prefix,footprintPhases,
            clearAirPair: clearAir,
            atmospherePhase:clearAir?{initialJitter:jitter,ssgiFrames:phases.length,ssgiPhase:phases.map(f=>f%12)}:undefined,
            atmosphere:clearAir ? {
              extinction:a.atmosphere.skyTransport.extinction.value,
              horizonRGB:a.atmosphere.skyTransport.horizon.map(sector=>sector.value.toArray()),
            } : undefined,
            cascades:s.shadowReceipt(),
            fittedSprigMips: Boolean(s.leaves.material.map.mipmaps?.length),
            diffuseSheet: Boolean(s.leaves.material.diffuseSheet),
            surfaceTransfer: atlas ? {enabled:atlas.weight.value,solarTransfer:atlas.solarTransfer?.value??1,screenReplacement:atlas.screenReplacement.value,
              weather:atlas.manifest.weather,encoding:atlas.manifest.encoding??'rgb9e5',size:atlas.manifest.size,sourceSize:atlas.manifest.sourceSize,mipLevel:atlas.manifest.mipLevel,
              sourceManifestSHA256:atlas.manifest.worldDonors?.sourceManifestSHA256 ?? null,uv:atlas.manifest.uvSHA256,channels:atlas.manifest.channels} : null,
            receiverTransfer: Boolean(control && v.name.startsWith("vertex")),
            camera: c.matrixWorld.toArray(),
            projection: c.projectionMatrix.toArray(),
            scale: original.toArray(),
          });
        }
        if (diffuseSheet !== null && Boolean(s.leaves.material.diffuseSheet) !== diffuseSheet)
          throw Error("Optical closure does not match the requested run");
        return {
          settings,
          cascades:s.shadowReceipt(),
          hashes,
          adapter: d.adapter,
          backend: d.backend,
          source: d.commit,
        };
      },
      { lighting, leaf, mid, useReceiver: process.env.BIOTA_OAK_RECEIVER === "1", useAtlas:process.env.BIOTA_OAK_ATLAS==="1",
        compareMips:process.env.BIOTA_OAK_MIP_CONTROL === "1",matte:process.env.BIOTA_OAK_MATTE === "1",
        phaseReference,jitterMean:process.env.BIOTA_OAK_JITTER_MEAN==="1",liveSolar:process.env.BIOTA_OAK_LIVE_SUN==="1",solarDiagnostics:process.env.BIOTA_OAK_SOLAR_DIAG==="1",receiverOnly:Boolean(phaseReference && studyAtlas && process.env.BIOTA_OAK_RECEIVER_ONLY==="1"),clearAir:Boolean(streetField && process.env.BIOTA_OAK_CLEAR_MATCH==="1"),
        pairedShadows:process.env.BIOTA_OAK_PAIRED_SHADOW === "1",
        diffuseSheet:process.env.BIOTA_OAK_SHEET === undefined ? null : process.env.BIOTA_OAK_SHEET === "1" },
    );
    await Promise.all(fieldReads);
    if (
      errs.length ||
      (streetField ? new Set(sources).size !== 1 : sources.length !== 1) ||
      run.hashes["geometry.bin"] !== receipt.geometrySha256
    )
      throw Error(
        JSON.stringify({
          errs,
          sources,
          geo: run.hashes["geometry.bin"],
          wanted: receipt.geometrySha256,
        }),
      );
    for (const [n, h] of receipt.textures)
      if (run.hashes[n] !== h) throw Error("Material bytes differ " + n);
    await writeFile(
      path.join(dir, "native.json"),
      JSON.stringify({ ...run, bundle, field: streetField || receipt.bakeSha256, ordinaryStreet:Boolean(streetField) }, null, 2) +
        "\n",
    );
    console.log(
      lighting,
      run.settings.map((x) => x.name),
      run.hashes["geometry.bin"],
    );
    await page.close();
  } finally {
    await browser.close();
  }
}
