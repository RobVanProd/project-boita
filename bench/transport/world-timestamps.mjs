/** The public baseline predates timestamp-query opt-in. Require that feature
 * identically in both browsers, then use native GPU pass begin/end timestamps.
 * The instrumented pass descriptors retain all production attachments and work. */
export function installGPUTimestamps() {
  const request = GPUAdapter.prototype.requestDevice;
  let device,
    pool,
    active = false,
    pairs = [],
    frame = -1,
    frames = [];
  GPUAdapter.prototype.requestDevice = async function (desc = {}) {
    if (!this.features.has('timestamp-query')) throw Error('Timestamp queries unsupported');
    device = await request.call(this, {
      ...desc,
      requiredFeatures: [...new Set([...(desc.requiredFeatures || []), 'timestamp-query'])],
    });
    return device;
  };
  const wrapPass = (method, kind) => {
    const native = GPUCommandEncoder.prototype[method];
    GPUCommandEncoder.prototype[method] = function (desc = {}) {
      if (!active || frame < 0) return native.call(this, desc);
      if (desc.timestampWrites)
        throw Error(
          'Remove internal gpuTiming flag; external A/B instrumentation times both exact builds identically.',
        );
      const i = pairs.length * 2;
      if (i + 2 > 2048) throw Error('Query capacity exceeded');
      pairs.push({ frame, kind, label: desc.label || window.__biotaPassName || '' });
      return native.call(this, {
        ...desc,
        timestampWrites: { querySet: pool, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 },
      });
    };
  };
  wrapPass('beginRenderPass', 'render');
  wrapPass('beginComputePass', 'compute');
  const raf = window.requestAnimationFrame.bind(window);
  let lastStamp = -1;
  window.requestAnimationFrame = (callback) =>
    raf((stamp) => {
      if (active && stamp !== lastStamp) {
        frame++;
        lastStamp = stamp;
        frames.push(stamp);
      }
      callback(stamp);
    });
  window.__worldTimes = {
    arm() {
      if (!device || active) throw Error('Invalid timing scope');
      pool = device.createQuerySet({ type: 'timestamp', count: 2048 });
      pairs = [];
      frames = [];
      frame = -1;
      lastStamp = -1;
      active = true;
    },
    async collect(minimumFrames = 24) {
      active = false;
      if (!pairs.length) throw Error('No GPU passes timestamped');
      const bytes = pairs.length * 16;
      const resolved = device.createBuffer({
        size: bytes,
        usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
      });
      const read = device.createBuffer({
        size: bytes,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      try {
        const enc = device.createCommandEncoder();
        enc.resolveQuerySet(pool, 0, pairs.length * 2, resolved, 0);
        enc.copyBufferToBuffer(resolved, 0, read, 0, bytes);
        device.queue.submit([enc.finish()]);
        await read.mapAsync(GPUMapMode.READ);
        const raw = new BigUint64Array(read.getMappedRange()),
          sums = frames.map(() => 0),
          bounds = frames.map(() => [Infinity, -Infinity]),
          counts = frames.map(() => 0),
          stages = {};
        for (let i = 0; i < pairs.length; i++) {
          const a = raw[2 * i],
            b = raw[2 * i + 1];
          if (!a || b < a)
            throw Error(
              'Invalid GPU timestamp sample ' +
                JSON.stringify({
                  index: i,
                  row: pairs[i],
                  values: [String(a), String(b)],
                  count: pairs.length,
                  first: Array.from(raw.slice(0, 12), String),
                  diag: window.__BIOTA__.getDiagnostics(false).errors.slice(0, 2),
                }),
            );
          const ms = Number(b - a) / 1e6,
            rec = pairs[i];
          sums[rec.frame] += ms;
          counts[rec.frame]++;
          bounds[rec.frame][0] = Math.min(bounds[rec.frame][0], Number(a) / 1e6);
          bounds[rec.frame][1] = Math.max(bounds[rec.frame][1], Number(b) / 1e6);
          const key = rec.kind + ':' + rec.label;
          const item = (stages[key] ??= { count: 0, ms: 0 });
          item.count++;
          item.ms += ms;
        }
        const result = frames
          .map((t, i) => ({
            raf: t,
            passMs: sums[i],
            passCount: counts[i],
            gpuSpanMs: bounds[i][1] - bounds[i][0],
          }))
          .filter((r) => r.passCount);
        if (result.length < minimumFrames) throw Error('Incomplete GPU frames ' + result.length);
        return { frames: result, stages };
      } finally {
        read.unmap();
        read.destroy();
        resolved.destroy();
        pool.destroy();
      }
    },
  };
}
