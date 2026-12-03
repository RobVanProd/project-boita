import { chromium } from "playwright";
import { mkdir, mkdtemp, writeFile, readFile, readdir } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import path from "node:path";
import {
  installPipelineIdentities,
  snapshotGpuCache,
} from "./cache-identity.mjs";
import { installBeautyProbe } from "./probe.mjs";
import { summarizeBeauty } from "./summary.mjs";
import { installTerrainPrewarm } from "./terrain-prewarm.mjs";
import { installWindshieldYield, resolveWindshieldYield } from "./windshield-yield.mjs";

import {
  installDawnMarkers,
  startDawnCapture,
  saveDawnCapture,
} from "./dawn.mjs";

const [
  base,
  out,
  sha,
  commit,
  order = "plain-first",
  traceMode = "trace",
  priorDirectory,
] = process.argv.slice(2);
const budgetTest = ["budget-default", "budget-64m"].includes(traceMode);
const terrainTrial = traceMode === "terrain-prewarm";
const skinTrial = traceMode === "skin-prewarm";
const familyTrial = terrainTrial || skinTrial;
const fingerprintStudy = budgetTest || familyTrial || traceMode === "cache-pair";
const familyLabel = skinTrial ? "renderPipeline_Lee Perry-Smith photographic skin_" : "renderPipeline_photographic-turf-soil-and-shore_";
let verifiedRecipes;
const url = new URL(base);
if (
  !["127.0.0.1", "localhost"].includes(url.hostname) ||
  !out ||
  !/^[0-9a-f]{64}$/.test(sha) ||
  !/^[0-9a-f]{40}$/.test(commit) ||
  !["plain-first", "trace-first"].includes(order) ||
  !["trace", "dawn", "cache-pair", "budget-default", "budget-64m", "terrain-prewarm", "skin-prewarm"].includes(
    traceMode,
  ) ||
  (fingerprintStudy && (priorDirectory || order !== "plain-first"))
)
  throw Error(
    "Supply an immutable local baseline URL, unused output directory, module SHA-256, source SHA and optional order",
  );
url.search = new URLSearchParams({ quality: "high" }); // same navigation as the unmodified gate recorder
const windshieldYield = skinTrial ? await resolveWindshieldYield(url, sha) : null;
await mkdir(out, { recursive: false });
let profile;
if (priorDirectory) {
  const prior = JSON.parse(
    await readFile(path.join(priorDirectory, "navigation.json"), "utf8"),
  );
  if (
    traceMode !== "dawn" ||
    prior.url !== url.href ||
    prior.commit !== commit ||
    !["fill", "plain"].every((mode) =>
      prior.receipts.some((r) => r.mode === mode && r.sha256 === sha),
    )
  )
    throw Error(
      "Same verified cold and warm controls are required to reuse a profile",
    );
  const profiles = (
    await readdir(priorDirectory, { withFileTypes: true })
  ).filter((d) => d.isDirectory() && d.name.startsWith("profile-"));
  if (profiles.length !== 1) throw Error("No unique verified Chrome profile");
  profile = path.resolve(priorDirectory, profiles[0].name);
} else {
  profile = await mkdtemp(path.resolve(out, "profile-"));
}
const save = async (name, obj) =>
  writeFile(
    path.join(out, name),
    name.endsWith(".gz")
      ? gzipSync(Buffer.from(JSON.stringify(obj)))
      : JSON.stringify(obj, null, 2) + "\n",
  );
async function run(mode) {
  const fingerprint = mode === "warm-a" || mode === "warm-b";
  const nativeMode = mode === "dawn" || fingerprint;
  const nativeOutput = fingerprint ? path.join(out, mode) : out;
  if (fingerprint) await mkdir(nativeOutput);
  const browser = await chromium.launchPersistentContext(profile, {
    channel: "chrome",
    headless: false,
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
    args:
      traceMode === "budget-64m"
        ? ["--start-maximized", "--gpu-disk-cache-size-kb=65536"]
        : ["--start-maximized"],
  });
  try {
    const page = browser.pages()[0] ?? (await browser.newPage());
    await page.bringToFront();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const cdp = await browser.newCDPSession(page);
    await cdp.send("Network.enable");
    let networkBytes = 0;
    cdp.on("Network.loadingFinished", (r) => {
      networkBytes += r.encodedDataLength;
    });
    let rendererEnvironment;
    if (fingerprint) {
      const { arguments: argv } = await cdp.send(
        "Browser.getBrowserCommandLine",
      );
      // Retain graphics/cache flags. Never include profile directories or unrelated command-line data.
      const graphicsFlags = argv.flatMap((value) => {
        if (/^--(?:enable|disable)-features=/.test(value)) {
          const [name, items] = value.split("=", 2);
          const selected = items
            .split(",")
            .filter((f) =>
              /dawn|webgpu|cache|shader|angle|d3d|vulkan|gpu/i.test(f),
            );
          return selected.length ? [name + "=" + selected.join(",")] : [];
        }
        return /^--(?:(?:enable|disable)-(?:gpu|shader|webgpu|dawn|disk-cache)|use-(?:angle|gl|vulkan)|gpu-disk-cache-size-kb=\d+$|enable-automation$|incognito$)/.test(
          value,
        )
          ? [value]
          : [];
      });
      if (budgetTest) {
        const observed = graphicsFlags.filter((s) =>
          s.startsWith("--gpu-disk-cache-size-kb="),
        );
        const expected =
          traceMode === "budget-64m" ? ["--gpu-disk-cache-size-kb=65536"] : [];
        if (JSON.stringify(observed) !== JSON.stringify(expected))
          throw Error(
            "Chrome did not report the intended experimental cache switch",
          );
      }
      rendererEnvironment = {
        browser: await cdp.send("Browser.getVersion"),
        graphicsFlags,
      };
    }
    let nativeCategories, initialHistograms;
    if (nativeMode) {
      nativeCategories = await startDawnCapture(cdp);
      initialHistograms = await cdp.send("Browser.getHistograms", {
        query: fingerprint
          ? "D3D12.CompileShader"
          : "D3D12.CreateGraphicsPipelineState",
      });
      if (fingerprint) {
        // Explicit order ensures the outer dictionary recorder restores before the ordinary marker hooks.
        await page.addInitScript({
          content:
            "(" +
            installDawnMarkers.toString() +
            ")();(" +
            installPipelineIdentities.toString() +
            ")(" + JSON.stringify(familyTrial ? familyLabel : "") + ")" +
            (familyTrial && mode === "warm-b"
              ? ";(" + installTerrainPrewarm.toString() + ")(" + JSON.stringify(verifiedRecipes) + "," + skinTrial + ")"
              : "") +
            (skinTrial ? ";(" + installWindshieldYield.toString() + ")(" + JSON.stringify(windshieldYield) + ")" : ""),
        });
      } else await page.addInitScript(installDawnMarkers);
    }
    if (mode === "trace") await page.addInitScript(installBeautyProbe);
    await page.addInitScript(() => {
      window.__openingSeen = null;
      const o = new MutationObserver(() => {
        if (
          window.__BIOTA__?.ready &&
          document.querySelector("#loading")?.hidden
        ) {
          window.__openingSeen = performance.now();
          o.disconnect();
        }
      });
      o.observe(document, {
        subtree: true,
        attributes: true,
        childList: true,
        attributeFilter: ["hidden"],
      });
    });
    const moduleResponses = [];
    page.on("response", (res) => {
      const address = new URL(res.url());
      if (
        address.origin === url.origin &&
        /^\/assets\/index-[^/]+\.js$/.test(address.pathname)
      )
        moduleResponses.push(res);
    });
    await page.goto(url.href, {
      waitUntil: "domcontentloaded",
      timeout: 120000,
    });
    await page.waitForFunction(
      () =>
        window.__openingSeen !== null ||
        document.querySelector("#unsupported")?.hidden === false,
      null,
      { timeout: 300000 },
    );
    const record = await page.evaluate(async (mode) => {
      for (let i = 0; i < 32; i++) await new Promise(requestAnimationFrame);
      const d = window.__BIOTA__?.getDiagnostics(true);
      if (
        !d?.ready ||
        !Number.isFinite(window.__openingSeen) ||
        !document.hasFocus() ||
        document.visibilityState !== "visible" ||
        d.backend !== "webgpu" ||
        d.adapter?.vendor !== "amd" ||
        d.adapter?.architecture !== "rdna-3" ||
        d.quality !== "high" ||
        d.preset !== "V3" ||
        d.weather !== "sunset" ||
        d.sourceDirty !== false ||
        d.internalResolution.width !== 1920 ||
        d.internalResolution.height !== 1080 ||
        d.outputResolution.width !== 1920 ||
        d.outputResolution.height !== 1080 ||
        d.telemetry.invalidSamples ||
        d.telemetry.frames.length < 24 ||
        d.errors.length ||
        d.assetErrors.length ||
        d.geometryErrors.length
      )
        throw Error("Native default opening could not be verified.");
      const fleet = d.assets.filter((x) =>
        x.id.startsWith("city-sample-city-"),
      );
      if (fleet.length !== 5 || fleet.reduce((s, x) => s + x.count, 0) !== 10)
        throw Error("Installed City fleet differs");
      let identities, nativeAnchors;
      const fingerprint = mode === "warm-a" || mode === "warm-b";
      if (fingerprint) {
        // Finish the nested recorder by restoring its hooks first. Mark before hashing.
        const first = performance.getEntriesByName("biota-first-draw")[0];
        const stop = performance.getEntriesByName("biota-dawn-fence-1")[0];
        if (!first || !stop) throw Error("Missing source beauty boundary");
        const pending = window.__finishPipelineIdentities(
          first.startTime,
          stop.startTime,
        );
        nativeAnchors = window.__dawnEnd();
        identities = await pending;
      } else if (mode === "dawn") nativeAnchors = window.__dawnEnd();
      return {
        terrainPrewarm: window.__terrainPrewarmReceipt ? await window.__terrainPrewarmReceipt() : undefined,
        windshieldGeometryYield: window.__windshieldGeometryYield,
        identities,
        nativeAnchors,
        release: d.commit,
        adapter: d.adapter,
        internalResolution: d.internalResolution,
        features: d.features,
        sourceDirty: d.sourceDirty,
        backend: d.backend,
        preset: d.preset,
        weather: d.weather,
        browser: navigator.userAgent,
        fleet: fleet.map(({ id, count, version }) => ({ id, count, version })),
        ready: window.__openingSeen,
        first24: d.telemetry.frames.slice(0, 24),
        stages: performance
          .getEntriesByType("measure")
          .filter((e) => e.name.startsWith("biota-"))
          .map((e) => ({
            name: e.name,
            start: e.startTime,
            end: e.startTime + e.duration,
            detail: e.detail,
          })),
        trace:
          mode === "trace" ? await window.__beautyProbe.finish() : undefined,
      };
    }, mode);
    if (moduleResponses.length !== 1 || !moduleResponses[0].ok())
      throw Error("Opening did not load exactly one ordinary entry module");
    const digest = createHash("sha256")
      .update(await moduleResponses[0].body())
      .digest("hex");
    if (digest !== sha) throw Error("Wrong served module " + digest);
    if (record.release !== commit || errors.length)
      throw Error(
        "Runtime mismatch " +
          JSON.stringify({ release: record.release, errors }),
      );
    let registrationError;
    if (familyTrial && fingerprint) {
      const recipes = record.identities.recipes;
      if (!recipes?.length || recipes.length > 4 ||
          recipes.some(r => !r.layout?.bindGroupLayouts || !r.label.startsWith(familyLabel)))
        throw Error("Expected bounded first-beauty family recipes with explicit layouts");
      if (skinTrial) {
        const marker = record.windshieldGeometryYield?.time;
        const stage = record.stages.find(s => s.name === "biota-windshield-preparation");
        if (!stage || !Number.isFinite(marker) || marker < stage.start || marker >= record.nativeAnchors.fences[0].start)
          registrationError = "Existing geometry yield not registered inside windshield preparation before its upload fence";
        const center = JSON.stringify(["output","normal","velocity","transport"]);
        if (recipes.length !== 3 || recipes.some(r => !(record.identities.directDraws[r.descriptor]?.[center] > 0)))
          registrationError ??= "Expected three directly drawn photographic-skin descriptors on the ordinary scene targets";
      }
      if (mode === "warm-a") verifiedRecipes = recipes;
      else if (JSON.stringify(verifiedRecipes.map(r => r.descriptor).sort()) !==
               JSON.stringify(recipes.map(r => r.descriptor).sort()))
        throw Error("Selected descriptor hashes changed between native arms");
      // Avoid persisting generated shader source; only hashes and native results are published.
      delete record.identities.recipes;
    }
    const full = {
      mode,
      origin: url.href,
      sha256: digest,
      networkBytes,
      errors,
      ...(registrationError ? {registrationError} : {}),
      ...record,
    };
    if (nativeMode) {
      if (rendererEnvironment) full.rendererEnvironment = rendererEnvironment;
      full.nativeCategories = nativeCategories;
      full.initialHistograms = initialHistograms;
      full.finalHistograms = await cdp.send("Browser.getHistograms", {
        query: fingerprint
          ? "D3D12.CompileShader"
          : "D3D12.CreateGraphicsPipelineState",
      });
      await saveDawnCapture(
        cdp,
        path.join(nativeOutput, "dawn-events.json.gz"),
      );
    }
    await save(
      fingerprint ? path.join(mode, "dawn.json.gz") : mode + ".json.gz",
      full,
    );
    if (mode === "trace")
      await save("breakdown.json", summarizeBeauty(record.trace));
    if (registrationError) throw Error(registrationError);
    console.log(mode, "readiness ms", record.ready);
    return {
      mode,
      ready: record.ready,
      sha256: digest,
      networkBytes,
      first24MaxMs: Math.max(...record.first24.map((r) => r.intervalMs)),
      featureList: record.features,
    };
  } finally {
    await browser.close();
  }
}
const sequence = budgetTest
    ? ["fill", "warm-a"]
    : traceMode === "cache-pair" || familyTrial
      ? ["fill", "warm-a", "warm-b"]
      : priorDirectory
        ? ["dawn"]
        : [
            "fill",
            ...(order === "plain-first"
              ? ["plain", traceMode]
              : [traceMode, "plain"]),
          ],
  receipts = [];
for (const mode of sequence) {
  const receipt = await run(mode);
  if (fingerprintStudy)
    receipt.cacheAfterExit = await snapshotGpuCache(profile);
  receipts.push(receipt);
}
await save("navigation.json", {
  commit,
  study: traceMode,
  order,
  url: url.href,
  receipts,
  reusedControls: priorDirectory
    ? path.relative(out, priorDirectory)
    : undefined,
  scope: budgetTest
    ? "Fresh ordinary cache fill then one fingerprinted warm relaunch at fixed process budget. Diagnostic timing only."
    : skinTrial
      ? "First warm verifies three drawn skin variants; the next requests only those at the existing ray geometry packing yield. Both openings verify their exact marker against the real optics stage. Diagnostic timing only."
    : terrainTrial
      ? "First warm records exact terrain dictionaries; the next warm submits them early on the same native device. Ordinary first and settled draws remain mandatory. Diagnostic timing only."
    : traceMode === "cache-pair"
      ? "One plain cache fill followed by two fingerprinted warm relaunches in the same profile. Diagnostic timings only."
      : "Warm trace attribution. Fresh Chrome process per navigation and one shared private profile. The standing-gate recorder and its three cold/warm pairs are separate.",
});
