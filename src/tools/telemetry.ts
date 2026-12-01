export interface FrameSampleInput {
  timestampMs: number;
  cpuUpdateMs?: number | null;
  cpuSubmitMs?: number | null;
  gpuMs?: number | null;
}

export interface FrameSample {
  index: number;
  timestampMs: number;
  intervalMs: number;
  cpuUpdateMs: number | null;
  cpuSubmitMs: number | null;
  gpuMs: number | null;
}

export interface TimingSummary {
  p50: number;
  p95: number;
  p99: number;
  mean: number;
  max: number;
}

/** Nearest-rank quantiles: a p95 of 33.3 ms means at least 95% fit that interval. */
export function summarizeTimings(values: readonly number[]): TimingSummary | null {
  const valid = values.filter((n) => Number.isFinite(n) && n >= 0).sort((a, b) => a - b);
  if (!valid.length) return null;
  const quantile = (fraction: number) => valid[Math.max(0, Math.ceil(valid.length * fraction) - 1)];
  return {
    p50: quantile(0.5), p95: quantile(0.95), p99: quantile(0.99),
    mean: valid.reduce((sum, n) => sum + n, 0) / valid.length,
    max: valid[valid.length - 1],
  };
}

const validTiming = (n: number | null | undefined): number | null =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;

/** Records observed RAF/frame intervals. Never relabel these values as GPU time. */
export class FrameTelemetry {
  private samples: FrameSample[] = [];
  private previousTimestamp: number | null = null;
  private nextIndex = 0;
  private droppedSamples = 0;
  private invalidSamples = 0;
  constructor(private readonly maxSamples = 18000) {
    if (!Number.isInteger(maxSamples) || maxSamples < 2) throw new Error('maxSamples must be an integer >= 2');
  }

  reset(): void {
    this.samples = [];
    this.previousTimestamp = null;
    this.nextIndex = 0;
    this.droppedSamples = 0;
    this.invalidSamples = 0;
  }

  recordFrame(input: FrameSampleInput): void {
    if (!Number.isFinite(input.timestampMs)) { this.invalidSamples++; return; }
    if (this.previousTimestamp === null) { this.previousTimestamp = input.timestampMs; return; }
    const intervalMs = input.timestampMs - this.previousTimestamp;
    if (intervalMs <= 0) { this.invalidSamples++; return; }
    this.previousTimestamp = input.timestampMs;
    this.samples.push({
      index: this.nextIndex++, timestampMs: input.timestampMs, intervalMs,
      cpuUpdateMs: validTiming(input.cpuUpdateMs),
      cpuSubmitMs: validTiming(input.cpuSubmitMs), gpuMs: validTiming(input.gpuMs),
    });
    if (this.samples.length > this.maxSamples) {
      this.samples.shift();
      this.droppedSamples++;
    }
  }

  private summarize(samples: readonly FrameSample[]) {
    const summary = (key: 'intervalMs' | 'cpuUpdateMs' | 'cpuSubmitMs' | 'gpuMs') =>
      summarizeTimings(samples.flatMap((sample) => sample[key] === null ? [] : [sample[key] as number]));
    const frameIntervalMs = summary('intervalMs');
    const elapsedMs = samples.reduce((sum, sample) => sum + sample.intervalMs, 0);
    return {
      sampleCount: samples.length, elapsedMs,
      fps: elapsedMs > 0 ? samples.length * 1000 / elapsedMs : null,
      frameIntervalMs, cpuUpdateMs: summary('cpuUpdateMs'), cpuSubmitMs: summary('cpuSubmitMs'),
      gpuMs: summary('gpuMs'),
    };
  }

  /** Complete retained run. Quantiles include every retained frame and outlier. */
  snapshot(includeSamples = true) {
    return {
      ...this.summarize(this.samples), scope: 'complete-retained-run' as const,
      samplesIncluded: includeSamples,
      frames: includeSamples ? this.samples.map((sample) => ({ ...sample })) : [],
      // These are warm stalls only when reset() was called after shader/asset warm-up.
      warmStalls: this.samples.filter((sample) => sample.intervalMs > 100).map((sample) => ({ ...sample })),
      droppedSamples: this.droppedSamples, invalidSamples: this.invalidSamples,
    };
  }

  /** Bounded UI work; not a performance gate or a substitute for complete raw export. */
  recentSummary(windowFrames = 240) {
    if (!Number.isInteger(windowFrames) || windowFrames < 1 || windowFrames > 1200) throw new Error('UI window must be 1–1200 frames');
    const recent = this.samples.slice(-windowFrames);
    return {
      ...this.summarize(recent), scope: 'rolling-ui-window' as const, windowFrames,
      retainedSampleCount: this.samples.length,
      warmStallCount: recent.filter((sample) => sample.intervalMs > 100).length,
      droppedSamples: this.droppedSamples, invalidSamples: this.invalidSamples,
    };
  }

  /** Small device reports keep a bounded sample without changing benchmark data. */
  recentSnapshot(windowFrames = 240) {
    const summary = this.recentSummary(windowFrames);
    return { ...summary, frames: this.samples.slice(-windowFrames).map(sample => ({ ...sample })) };
  }
}

export type TelemetrySnapshot = ReturnType<FrameTelemetry['snapshot']>;
