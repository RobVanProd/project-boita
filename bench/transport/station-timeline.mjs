/** Capture browser scheduling and native work while preserving ordinary station submissions. */
export async function startStationTimeline(cdp) {
  await cdp.send("Tracing.start", {
    transferMode: "ReturnAsStream", streamFormat: "json", streamCompression: "gzip",
    traceConfig: {recordMode: "recordAsMuchAsPossible", excludedCategories: ["*"],
      includedCategories: ["blink.user_timing", "toplevel", "devtools.timeline", "v8", "disabled-by-default-v8.gc",
        "cc", "viz", "gpu", "gpu.dawn", "gpu.dawn.recording", "disabled-by-default-gpu.dawn",
        "disabled-by-default-gpu.dawn.recording"]},
  });
}
