import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { gzipSync, gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import path from "node:path";
const [base, out, expected, source, fixture] = process.argv.slice(2);
if (
  !["127.0.0.1", "localhost"].includes(new URL(base).hostname) ||
  !/^[0-9a-f]{64}$/.test(expected)
)
  throw Error(
    "Provide a local immutable study URL, output directory, module hash, source commit and compressed input fixture",
  );
await mkdir(out, { recursive: true });
const old = JSON.parse(gunzipSync(await readFile(fixture)).toString("utf8"));
const rects = {
  target: [780, 475, 310, 180, 2],
  rear: [866, 697, 160, 42, 2],
  nearRoad: [736, 875, 288, 110, 4],
};
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(
    base +
      "/?preset=V0&time=42&freeze=1&quality=high&hideUI=1&transportFixture=1&weather=night",
  );
  await page.waitForFunction(
    () =>
      window.__BIOTA__?.ready ||
      document.querySelector("#unsupported")?.hidden === false,
    null,
    { timeout: 150000 },
  );
  const url = await page.locator("script[src]").first().getAttribute("src");
  const bundle = createHash("sha256")
    .update(await (await page.request.get(new URL(url, base).href)).body())
    .digest("hex");
  if (bundle !== expected) throw Error("Unexpected module " + bundle);
  const init = await page.evaluate(
    async ({ camera, lens, original, rects }) => {
      const a = window.__BIOTA__,
        t = window.__BIOTA_TRANSPORT__;
      await t.stopLoop();
      a.freeze(true);
      a.setTime(42);
      a.setPreset("V0");
      const c = t.camera;
      c.matrix.fromArray(camera);
      c.matrix.decompose(c.position, c.quaternion, c.scale);
      c.updateMatrixWorld(true);
      c.projectionMatrix.fromArray(lens);
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
      const spots = [];
      t.scene.traverseVisible((o) => {
        if (o.isSpotLight) spots.push(o);
      });
      if (spots.length !== original.length)
        throw Error("Practical light count changed");
      const indices = [4, 6].map((idx) =>
        spots.findIndex(
          (s) =>
            s.name === original[idx].name &&
            s.position.distanceTo(
              c.position.clone().fromArray(original[idx].p),
            ) < 1e-6 &&
            s.target.position.distanceTo(
              c.position.clone().fromArray(original[idx].target),
            ) < 1e-6 &&
            Math.abs(s.intensity - original[idx].cd) < 1e-5,
        ),
      );
      if (indices.some((i) => i < 0) || indices[0] === indices[1])
        throw Error("The real chase or following lamp is absent.");
      const hero = indices[0],
        follower = indices[1];
      const settings = spots.map((s) => ({
        p: s.position.toArray(),
        target: s.target.position.toArray(),
        cd: s.intensity,
        name: s.name,
      }));
      const samples = [];
      for (const [name, [x, y, w, h, step]] of Object.entries(rects))
        for (let j = y; j < y + h; j += step)
          for (let i = x; i < x + w; i += step) samples.push([i, j]);
      if (
        Math.max(
          ...c.matrixWorld.toArray().map((v, i) => Math.abs(v - camera[i])),
        ) > 1e-10
      )
        throw Error("Camera mismatch");
      window.__roadReceiver = {
        t,
        a,
        spots,
        settings,
        async settle(n) {
          t.pipeline.resetHistory();
          for (let i = 0; i < n; i++) {
            await new Promise(requestAnimationFrame);
            t.pipeline.render();
          }
        },
        async read(view) {
          const { width, data } = await t.captureLinear(view);
          const sampled = new Float32Array(samples.length * 4);
          samples.forEach(([x, y], i) => {
            const j = 4 * (y * width + x);
            sampled.set(data.subarray(j, j + 4), 4 * i);
          });
          const bytes = new Uint8Array(sampled.buffer);
          let s = "";
          for (let i = 0; i < bytes.length; i += 8192)
            s += String.fromCharCode(...bytes.subarray(i, i + 8192));
          return btoa(s);
        },
      };
      const d = a.getDiagnostics(false);
      return {
        commit: d.commit,
        sourceDirty: d.sourceDirty,
        adapter: d.adapter,
        backend: d.backend,
        quality: d.quality,
        dims: d.internalResolution,
        time: d.time,
        preset: d.preset,
        weather: d.weather,
        frozen: d.frozen,
        fleet: d.assets.filter((x) => x.id.startsWith("city-sample-city-")),
        errors: [...d.errors, ...d.geometryErrors, ...d.assetErrors],
        lights: settings,
        hero,
        follower,
        pose: c.matrixWorld.toArray(),
        lens: c.projectionMatrix.toArray(),
        exposure: t.renderer.toneMappingExposure,
        rects,
      };
    },
    { camera: old.camera, lens: old.lens, original: old.scene.original, rects },
  );
  if (
    init.commit !== source ||
    init.sourceDirty !== false ||
    init.adapter.architecture !== "rdna-3" ||
    init.backend !== "webgpu" ||
    init.quality !== "high" ||
    init.dims.width !== 1920 ||
    init.dims.height !== 1080 ||
    init.errors.length ||
    !init.frozen ||
    init.time !== 42 ||
    init.fleet.reduce((n, x) => n + x.count, 0) !== 10
  )
    throw Error("Invalid native hardware/source/scene");
  const save = async (key, view) => {
    const text = await page.evaluate(
      (v) => window.__roadReceiver.read(v),
      view,
    );
    await writeFile(
      path.join(out, key + ".f32.gz"),
      gzipSync(Buffer.from(text, "base64")),
    );
  };
  for (const [key, off] of [
    ["all", []],
    ["no-follower", [init.follower]],
    ["no-hero", [init.hero]],
    ["neither", [init.hero, init.follower]],
    ["restored", []],
  ]) {
    await page.evaluate(async (ids) => {
      const s = window.__roadReceiver;
      s.spots.forEach(
        (l, i) => (l.intensity = ids.includes(i) ? 0 : s.settings[i].cd),
      );
      await s.settle(32);
    }, off);
    if (key === "all" || key === "no-follower")
      await page
        .locator("#world")
        .screenshot({ path: path.join(out, key + ".png") });
    await save(key, "direct");
    if (key === "all")
      for (const view of ["position", "normals", "albedo", "roughness"])
        await save(view, view);
    console.log(key, "recorded");
  }
  if (errors.length) throw Error(errors.join("\n"));
  await writeFile(
    path.join(out, "capture.json"),
    JSON.stringify({ bundle, source, initial: init, errors }, null, 2),
  );
} finally {
  await browser.close();
}
