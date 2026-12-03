/** Analyze CPU and GPU clocks separately. GPU intervals are nanoseconds from the device clock. */
export function summarizeBeauty(raw) {
  const first = raw.firstDraw[0],
    prime = raw.windshield[0],
    settled = raw.settled[0],
    fence = raw.fences[1];
  if (
    raw.firstDraw.length !== 1 ||
    raw.windshield.length !== 1 ||
    raw.settled.length !== 1 ||
    raw.fences.length !== 3 ||
    !first ||
    !prime ||
    !settled ||
    !Number.isFinite(raw.ready) ||
    !Number.isFinite(raw.armAt) ||
    first.detail.launchMeshes !== 14 ||
    settled.detail.gullMeshes !== 3 ||
    raw.armAt > first.start + 0.5 ||
    prime.end > first.start + 0.5 ||
    first.start <= prime.start ||
    first.start >= fence.start ||
    fence.end > first.end + 0.5 ||
    fence.end <= fence.start ||
    settled.start < first.end - 0.5 ||
    raw.ready < settled.end - 0.5
  ) {
    throw Error(
      "Trace is not the ordinary baseline sequence of windshield, first beauty, settled, ready.",
    );
  }
  const inside = (r) => r.t >= first.start && r.t <= fence.start;
  const calls = raw.calls.filter(inside),
    passes = raw.passes.filter(inside),
    subs = raw.submissions.filter(inside);
  if (!passes.length || !subs.length)
    throw Error("No submitted GPU work in first beauty");
  const cpu = {};
  for (const r of calls) {
    const v = (cpu[r.method] ??= {
      calls: 0,
      apiReturnMs: 0,
      maxCallMs: 0,
      knownBytes: 0,
      unknownSizeCount: 0,
    });
    const dur = r.end - r.t;
    v.calls++;
    v.apiReturnMs += dur;
    v.maxCallMs = Math.max(v.maxCallMs, dur);
    if (Number.isFinite(r.bytes)) v.knownBytes += r.bytes;
    else if (Object.hasOwn(r, "bytes")) v.unknownSizeCount++;
    if (r.sourceCodeUnits)
      v.sourceCodeUnits = (v.sourceCodeUnits ?? 0) + r.sourceCodeUnits;
    if (r.mapped)
      v.mappedAtCreationBytes = (v.mappedAtCreationBytes ?? 0) + r.bytes;
  }
  const submitIds = new Set(subs.map((s) => s.index));
  for (const p of passes)
    if (!submitIds.has(p.submission))
      throw Error("Pass spans the measurement submission boundary");
  const ns = passes
    .map((p) => [BigInt(p.gpuStartNs), BigInt(p.gpuEndNs)])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  if (ns.some(([a, b]) => a <= 0n || b < a))
    throw Error("Invalid GPU pass timestamps");
  let cursor = ns[0][0],
    union = 0n,
    sum = 0n;
  for (const [a, b] of ns) {
    sum += b - a;
    const begin = a > cursor ? a : cursor;
    if (b > begin) {
      union += b - begin;
      cursor = b;
    }
  }
  const lastEnd = ns.reduce(
    (latest, interval) => (interval[1] > latest ? interval[1] : latest),
    ns[0][0],
  );
  const span = lastEnd - ns[0][0],
    stages = new Map();
  for (const p of passes) {
    const key = JSON.stringify([
      p.kind,
      p.label,
      p.colors?.map((c) => c && [c.texture, c.format]),
      p.depth && [p.depth.texture, p.depth.format],
    ]);
    const group = stages.get(key) ?? {
      kind: p.kind,
      label: p.label,
      targets: p.colors,
      depth: p.depth,
      passCount: 0,
      gpuPassSumMs: 0,
      draws: 0,
      bundles: 0,
      dispatches: 0,
      pipelineFamilies: {},
    };
    group.passCount++;
    group.gpuPassSumMs +=
      Number(BigInt(p.gpuEndNs) - BigInt(p.gpuStartNs)) / 1e6;
    group.draws += p.draws;
    group.bundles += p.bundles;
    group.dispatches += p.dispatches;
    for (const [k, v] of Object.entries(p.pipelines))
      group.pipelineFamilies[k] = (group.pipelineFamilies[k] ?? 0) + v;
    stages.set(key, group);
  }
  const durations = Object.fromEntries(
    Object.entries(cpu).sort((a, b) => b[1].apiReturnMs - a[1].apiReturnMs),
  );
  return {
    scope:
      "First production beauty on a separately instrumented warm V3 baseline opening",
    cpu: {
      firstValidatedMs: first.end - first.start,
      beforeFenceMs: fence.start - first.start,
      postFenceWaitMs: fence.end - fence.start,
      afterFenceCallbackToValidationEndMs: first.end - fence.end,
      apiCallReturnMs: calls.reduce((s, r) => s + (r.end - r.t), 0),
      recordedApiFamilies: durations,
      commandBufferSubmissions: subs.length,
      commandBuffers: subs.reduce((s, v) => s + v.commandLabels.length, 0),
      beforeFirstSubmitMs: subs[0].t - first.start,
      firstThroughLastSubmitReturnMs: subs.at(-1).end - subs[0].t,
      captureLeadInMs: first.start - raw.armAt,
      leadInCalls: raw.calls.length - calls.length,
      leadInPasses: raw.passes.length - passes.length,
    },
    gpu: {
      passes: passes.length,
      passSumMs: Number(sum) / 1e6,
      passUnionMs: Number(union) / 1e6,
      spanMs: Number(span) / 1e6,
      uninstrumentedGapsInsideSpanMs: Number(span - union) / 1e6,
      passGroups: [...stages.values()].sort(
        (a, b) => b.gpuPassSumMs - a.gpuPassSumMs,
      ),
    },
    units:
      "Texture byte estimates describe known logical format footprints. Buffer allocation, upload and encoded copies are separate counters; do not add them as residency.",
    limits:
      "CPU API durations span issue-to-return, and async pipeline resolutions are included in raw records. GPU timestamps cover render/compute passes; gaps may include copies, mip work outside passes, waits or driver work. GPU and performance-clock origins are independent. A short GPU pass total alone cannot assign the completion tail to shader compilation.",
  };
}
