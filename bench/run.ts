/**
 * Run on the owner's LOCAL machine against an already-running production preview.
 * Managed-environment QA uses the approved CUA workflow instead of this runner.
 */
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import presets from './presets.json';
import type { PresetId, Weather } from '../src/core/types';
import type { BiotaDiagnostics } from '../src/tools/contracts';
import { evaluatePerformance, hardwareEligibility, sourceProvenanceEligibility } from '../src/tools/validation';
import { parseSettleFrameCount } from './frame-selection';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Map(process.argv.slice(2).map((value) => {
  const [name, ...rest] = value.replace(/^--/, '').split('=');
  return [name, rest.length ? rest.join('=') : 'true'];
}));
if (args.has('help')) {
  console.log(`BIOTA local evidence runner
  npm run bench -- --mode=capture --url=http://localhost:4173
  npm run bench -- --mode=benchmark --preset=V3 --weather=sunset
  npm run bench -- --mode=benchmark --matrix
  npm run bench -- --mode=video --preset=V6 --weather=sunset

Options: --mode=capture|benchmark|video  --preset=V0,V1,...  --weather=sunset,noon,overcast,wet,dusk,night
         --matrix  --runs=3  --seconds=60  --warmup=10  --video-seconds=15
         --out=directory  --headed  --channel=chrome  --allow-software
         --quality=high|inspection|mobile  --diagnostic  --compat  --settle-frames=64
Settling defaults to 64 frozen animation frames for capture, 4 for video/benchmark; this is not a convergence claim.
Install a local Playwright browser once with npx playwright install chromium, or use --channel=chrome.
Capture/video require --allow-software to document software/unverified function. Performance acceptance always requires identified hardware WebGPU.
No browser/software flags are injected. Video and screenshot work is kept outside measured performance runs.`);
  process.exit(0);
}
const mode = args.get('mode') ?? 'capture';
if (!['capture', 'benchmark', 'video'].includes(mode)) throw new Error(`Unknown mode: ${mode}`);
const settleFrames = parseSettleFrameCount(args.get('settle-frames'), mode);
const numberOption = (name: string, fallback: number, minimum: number) => {
  const n = Number(args.get(name) ?? fallback);
  if (!Number.isFinite(n) || n < minimum) throw new Error(`--${name} must be >= ${minimum}`);
  return n;
};
const seconds = numberOption('seconds', 60, 1);
const runs = numberOption('runs', 3, 1);
const warmup = numberOption('warmup', 10, 0);
const videoSeconds = numberOption('video-seconds', 15, 1);
if (!Number.isInteger(runs)) throw new Error('--runs must be an integer');
const protocolConformant = seconds >= 60 && runs >= 3 && warmup >= 10;
let sourceCommit = 'unknown';
let sourceDirty: boolean | null = null;
try {
  sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repository, encoding: 'utf8' }).trim();
  sourceDirty = Boolean(execFileSync('git', ['status', '--porcelain'], { cwd: repository, encoding: 'utf8' }).trim());
} catch { /* New repository without a first commit: preserve unknown provenance. */ }
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const out = path.resolve(args.get('out') ?? path.join(repository, 'bench/results', sourceCommit.slice(0, 12), stamp));
await mkdir(out, { recursive: true });
const url = args.get('url') ?? 'http://localhost:4173';
const presetIds = (args.get('preset')?.split(',') ?? (mode === 'benchmark' ? ['V3'] : presets.presets.map((p) => p.id))) as PresetId[];
const weatherIds = (args.get('weather')?.split(',') ?? ['sunset']) as Weather[];
for (const id of presetIds) if (!presets.presets.some((p) => p.id === id)) throw new Error(`Invalid preset: ${id}`);
for (const weather of weatherIds) if (!['sunset', 'noon', 'overcast', 'wet', 'dusk', 'night'].includes(weather)) throw new Error(`Invalid weather: ${weather}`);
const cases = args.has('matrix')
  ? Object.entries(presets.weatherMatrix).flatMap(([preset, weathers]) => weathers.map((weather) => ({ preset: preset as PresetId, weather: weather as Weather })))
  : presetIds.flatMap((preset) => weatherIds.map((weather) => ({ preset, weather })));
const observedErrors: { kind: string; message: string; timestamp: string }[] = [];
const noteError = (kind: string, message: string) => observedErrors.push({ kind, message, timestamp: new Date().toISOString() });
const results: Record<string, unknown>[] = [];
// Performance measures the foreground interactive browser; functional captures may run headless.
const headed = mode === 'benchmark' || args.has('headed');
const browser = await chromium.launch({ headless: !headed, channel: args.get('channel') });
try {
  for (const testCase of cases) {
    const context = await browser.newContext({
      viewport: { width: presets.output.width, height: presets.output.height }, deviceScaleFactor: 1,
      ...(mode === 'video' ? { recordVideo: { dir: path.join(out, 'video'), size: { width: 1920, height: 1080 } } } : {}),
    });
    const page = await context.newPage();
    page.on('pageerror', (error) => noteError('pageerror', error.message));
    page.on('console', (message) => { if (message.type() === 'error') noteError('console', message.text()); });
    page.on('requestfailed', (request) => noteError('requestfailed', `${request.url()} ${request.failure()?.errorText}`));
    page.on('response', (response) => { if (response.status() >= 400) noteError('http', `${response.status()} ${response.url()}`); });
    const caseName = `${testCase.preset}-${testCase.weather}`;
    const startErrorCount = observedErrors.length;
    const waitForScene = async () => {
      await page.waitForFunction(() => window.__BIOTA__?.ready || document.getElementById('unsupported')?.hidden === false,
        undefined, { timeout: 120000 });
      if (!await page.evaluate(() => window.__BIOTA__?.ready)) {
        throw new Error(await page.locator('#unsupported-message').innerText());
      }
    };
    try {
      const target = new URL(url);
      target.searchParams.set('capture', '1');
      target.searchParams.set('preset', testCase.preset);
      target.searchParams.set('weather', testCase.weather);
      target.searchParams.set('quality', args.get('quality') ?? 'high');
      target.searchParams.set('hideUI', '1');
      target.searchParams.set('time', String(presets.timeSeconds));
      target.searchParams.set('freeze', '1');
      if (args.has('diagnostic')) target.searchParams.set('diagnostic', '1');
      if (args.has('compat')) target.searchParams.set('compat', '1');
      await page.goto(target.href, { waitUntil: 'networkidle', timeout: 120000 });
      await waitForScene();
      // A canvas element screenshot may include an overlapping HTML control.
      await page.addStyleTag({content:'#show-ui { visibility: hidden; }'});
      await page.evaluate(({ preset, weather, time }) => {
        window.__BIOTA__.freeze(true);
        window.__BIOTA__.setTime(time);
        window.__BIOTA__.setPreset(preset);
        window.__BIOTA__.setWeather(weather);
      }, { ...testCase, time: presets.timeSeconds });
      // Weather may rebuild the reflection environment asynchronously.
      await waitForScene();
      await page.evaluate(() => window.__BIOTA__.freeze(false));
      await page.waitForTimeout(warmup * 1000);
      const initial = await page.evaluate(() => window.__BIOTA__.getDiagnostics());
      const eligibility = hardwareEligibility(initial);
      const provenance = sourceProvenanceEligibility(initial, {commit: sourceCommit, sourceDirty});
      const meta = { ...testCase, mode, headed, sourceCommit, sourceDirty, url: target.href, protocolConformant, hardware: eligibility, sourceProvenance: provenance,
        settling: {requestedFrames: settleFrames, method: 'Frozen requestAnimationFrame callbacks after camera/time reset, outside measured intervals', convergenceMeasured: false} };
      if (!eligibility.eligible && (mode === 'benchmark' || !args.has('allow-software'))) {
        const result = { ...meta, status: 'BLOCKED', reason: eligibility.reason, diagnostics: initial };
        results.push(result);
        await writeFile(path.join(out, `${caseName}-blocked.json`), JSON.stringify(result, null, 2));
        console.error(`${caseName}: BLOCKED — ${eligibility.reason}`);
        process.exitCode = 2;
        continue;
      }
      if (mode === 'benchmark' && !provenance.eligible) {
        const result = { ...meta, status: 'BLOCKED', reason: 'Served bundle/source provenance is not eligible.', blockers: provenance.blockers, diagnostics: initial };
        results.push(result);
        await writeFile(path.join(out, `${caseName}-blocked.json`), JSON.stringify(result, null, 2));
        console.error(`${caseName}: BLOCKED — ${provenance.blockers.join(' ')}`);
        process.exitCode = 2;
        continue;
      }
      const resetCase = async () => {
        await page.evaluate(({ preset, time }) => {
          window.__BIOTA__.freeze(true);
          window.__BIOTA__.setTime(time);
          window.__BIOTA__.setPreset(preset);
        }, { preset: testCase.preset, time: presets.timeSeconds });
        // Camera cuts/history allocation occur outside performance intervals.
        // In particular, every V6 repeat begins at route second zero.
        await page.evaluate(async (requestedFrames) => {
          for (let i = 0; i < requestedFrames; i++) {
            await new Promise<number>(resolve => requestAnimationFrame(resolve));
          }
        }, settleFrames);
      };
      const functionalDiagnostics = async () => {
        const diagnostics = await page.evaluate(() => window.__BIOTA__.getDiagnostics());
        const failures = [...diagnostics.errors, ...diagnostics.assetErrors, ...diagnostics.geometryErrors,
          ...observedErrors.slice(startErrorCount).map(error => error.message)];
        if (!diagnostics.ready || failures.length) {
          throw new Error('Scene failed during capture: ' + failures.join(' | '));
        }
        return diagnostics;
      };
      if (mode === 'capture') {
        await resetCase();
        await page.locator('canvas').first().screenshot({ path: path.join(out, `${caseName}.png`) });
        const diagnostics = await functionalDiagnostics();
        const result = { ...meta, status: 'CAPTURED', evidenceClass: eligibility.eligible ? 'hardware-functional' : 'software-or-unverified-functional', diagnostics, errors: observedErrors.slice(startErrorCount) };
        results.push(result);
        await writeFile(path.join(out, `${caseName}.json`), JSON.stringify(result, null, 2));
      } else if (mode === 'video') {
        await resetCase();
        const motionStart = new Date().toISOString();
        await page.evaluate(() => window.__BIOTA__.freeze(false));
        await page.waitForTimeout(videoSeconds * 1000);
        const result = { ...meta, status: 'RECORDED', performanceAccepted: false, clipSeconds: videoSeconds, motionStart,
          recordingIncludesLoadAndWarmup: true, recordingNote: 'Playwright records from page creation; motionStart marks the requested post-warm-up segment.',
          diagnostics: await functionalDiagnostics() };
        results.push(result);
        await writeFile(path.join(out, `${caseName}.json`), JSON.stringify(result, null, 2));
      } else {
        for (let run = 1; run <= runs; run++) {
          await resetCase();
          await page.evaluate(() => {
            if (!window.__BIOTA__.resetTelemetry) throw new Error('Benchmark requires resetTelemetry() to exclude warm-up.');
            window.__BIOTA__.resetTelemetry();
            window.__BIOTA__.freeze(false);
          });
          await page.waitForTimeout(seconds * 1000 + 100);
          const diagnostics: BiotaDiagnostics = await page.evaluate(() => window.__BIOTA__.getDiagnostics());
          const gate = evaluatePerformance(diagnostics, diagnostics.telemetry, seconds);
          const runtimeErrors = [...diagnostics.errors, ...diagnostics.geometryErrors, ...diagnostics.assetErrors, ...observedErrors.slice(startErrorCount).map((e) => e.message)];
          const resolutionValid = diagnostics.outputResolution.width === 1920 && diagnostics.outputResolution.height === 1080 && diagnostics.internalResolution.width === 1920 && diagnostics.internalResolution.height === 1080;
          const runProvenance = sourceProvenanceEligibility(diagnostics, {commit: sourceCommit, sourceDirty});
          const blockers = [
            ...(!protocolConformant ? ['Requires >=3 runs of >=60 s after >=10 s warm-up.'] : []),
            ...(!resolutionValid ? ['Native output AND internal resolution must be 1920 × 1080.'] : []),
            ...(diagnostics.quality !== 'high' ? ['Full quality gate requires quality=high.'] : []),
            ...runProvenance.blockers,
          ];
          const status = runtimeErrors.length ? 'FAIL' : blockers.length ? 'BLOCKED' : gate.status;
          const result = { ...meta, sourceProvenance: runProvenance, run, status, blockers, performanceGate: gate, runtimeErrors, resolutionValid, diagnostics };
          results.push(result);
          await writeFile(path.join(out, `${caseName}-run${run}.json`), JSON.stringify(result, null, 2));
          const rows = ['index,timestampMs,intervalMs,cpuUpdateMs,cpuSubmitMs,gpuMs', ...diagnostics.telemetry.frames.map((f) => [f.index, f.timestampMs, f.intervalMs, f.cpuUpdateMs ?? '', f.cpuSubmitMs ?? '', f.gpuMs ?? ''].join(','))];
          await writeFile(path.join(out, `${caseName}-run${run}.csv`), rows.join('\n') + '\n');
          console.log(`${caseName} run ${run}: ${status}; ${gate.reason}`);
          if (status !== 'PASS') process.exitCode = 2;
        }
      }
    } catch (error) {
      noteError('runner', error instanceof Error ? error.stack ?? error.message : String(error));
      results.push({ ...testCase, status: 'FAIL', reason: String(error) });
      process.exitCode = 1;
    } finally {
      const video = page.video();
      await context.close();
      if (video) await video.saveAs(path.join(out, `${caseName}.webm`));
    }
  }
} finally {
  await browser.close();
  await writeFile(path.join(out, 'summary.json'), JSON.stringify({
    createdAt: new Date().toISOString(), mode, sourceCommit, sourceDirty, browser: 'Playwright Chromium',
    fullMatrix: args.has('matrix'), protocolConformant, settleFrames, results, observedErrors,
    visualParity: 'UNVERIFIED — captures and timing alone cannot establish reference parity.',
  }, null, 2));
  console.log(`Evidence saved to ${out}`);
}
