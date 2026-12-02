/** Read the applied diffuse terms by disabling only the weather-scaled bounce coefficient. */
import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
const [base, frozen, out, ...requested] = process.argv.slice(2);
const cases = requested.length ? requested : ["back", "front", "overcast"];
if (cases.some(c => !["back", "front", "overcast", "quarter"].includes(c))) throw Error("Unknown oak camera");
if (!out || !["127.0.0.1", "localhost"].includes(new URL(base).hostname))
  throw Error(
    "Usage: oak-field-native.mjs LOCAL_OAK_STUDY FROZEN_CASES FIELD_OUTPUT",
  );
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
      sources = [];
    page.on("pageerror", (e) => errs.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errs.push(m.text());
    });
    const field = await readFile(path.join(volumeDir, "field.bin.gz")),
      receipt = await json(path.join(volumeDir, "field.json"));
    if (sha(field) !== receipt.bakeSha256) throw Error("Field digest mismatch");
    await page.route(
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
      ...(process.env.BIOTA_OAK_SHEET !== undefined ? {oakSheet:process.env.BIOTA_OAK_SHEET} : {}),
      ...(process.env.BIOTA_OAK_SHADOW ? {oakShadow:process.env.BIOTA_OAK_SHADOW} : {}),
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
    const mid = await json(path.join(frozen, lighting, "scene.json")),
      leaf =
        lighting === "back"
          ? await json(path.join(out, "back", "leaves.json"))
          : [];
    const run = await page.evaluate(
      async ({ lighting, leaf, mid, useReceiver, compareMips, diffuseSheet }) => {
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
        const views=[{name:"mid",camera:mid.camera},...leaf];
        if(compareMips) views.unshift({name:"base-mip",camera:mid.camera});
        if(control) views.push({name:"vertex",camera:mid.camera});
        for (const v of views) {
          if(compareMips && (v.name==="mid" || v.name==="base-mip"))s.setSprigMipMode(v.name==="mid");
          if(control)control.weight.value=v.name==="vertex"?1:0;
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
          await clock(useReceiver ? 64 : 18);
          if (useReceiver) {
            const target=a.pipeline.temporal._resolveRenderTarget;
            if(target.width!==320 || target.height!==180 || target.texture.name!=="TRAANode.resolve")
                throw Error("Unexpected native temporal target");
            const half=await a.renderer.readRenderTargetPixelsAsync(target,0,0,320,180);
            const linear=new Float32Array(new Float16Array(half.buffer,half.byteOffset,half.length));
            if(!linear.every(Number.isFinite))throw Error("Nonfinite temporal readback");
            await save(v.name+"-resolved.f32",linear);
          }
          const snap = async (view, name) => {
            await a.captureLinear(view);
            const r = await a.captureLinear(view);
            if (!r.data.every(Number.isFinite))
              throw Error("Non-finite " + name);
            await save(v.name + "-" + name + ".f32", r.data);
          };
          await snap("indirect", "diffuse");
          await snap("beauty-opaque", "opaque");
          await snap("albedo", "albedo");
          if(useReceiver && v.name === "mid"){
            await snap("direct","direct");await snap("reflections","glossy");
            await snap("normals","normals");await snap("roughness","roughness");
          }
          await save(
            v.name + "-composite.f32",
            (await a.captureCompositeLinear()).data,
          );
          scale.set(0, 0, 0);
          if(control)control.bounce.value=0;
          await snap("indirect", "sky");
          scale.copy(original);
          if(control)control.bounce.value=1;
          if (v.name === "mid" || v.name === "vertex" || v.name === "base-mip") {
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
            name: v.name,
            fittedSprigMips: Boolean(s.leaves.material.map.mipmaps?.length),
            diffuseSheet: Boolean(s.leaves.material.diffuseSheet),
            receiverTransfer: Boolean(control && v.name === "vertex"),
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
      { lighting, leaf, mid, useReceiver: process.env.BIOTA_OAK_RECEIVER === "1",
        compareMips:process.env.BIOTA_OAK_MIP_CONTROL === "1",
        diffuseSheet:process.env.BIOTA_OAK_SHEET === undefined ? null : process.env.BIOTA_OAK_SHEET === "1" },
    );
    if (
      errs.length ||
      sources.length !== 1 ||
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
      JSON.stringify({ ...run, bundle, field: receipt.bakeSha256 }, null, 2) +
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
