import {createHash} from "node:crypto";

/** Resolve the unique existing animation-frame geometry yield in the verified production bytes. */
export function findWindshieldYield(source, url) {
  const start = source.indexOf("async prime(");
  const end = source.indexOf("ensureUploaded()", start);
  if (start < 0 || end < 0 || end - start > 4000) throw Error("Unknown geometry preparation function");
  const body = source.slice(start, end);
  const token = "requestAnimationFrame(";
  if (!body.includes("this.triangleRange(") || !body.includes("this.geometry.pin()") ||
      body.indexOf(token) < 0 || body.indexOf(token) !== body.lastIndexOf(token))
    throw Error("No unique frame yield in ray geometry preparation");
  const at = start + body.indexOf(token);
  const lineStart = source.lastIndexOf("\n", at) + 1;
  return {url, line: source.slice(0, at).split("\n").length, column: at - lineStart + 1,
    tokenLength: token.length - 1};
}

export async function resolveWindshieldYield(base, digest) {
  const response = await fetch(base);
  if (!response.ok) throw Error("Preview unavailable");
  const html = await response.text();
  const script = /<script\b[^>]*\bsrc="([^"]*\/assets\/index-[^"]+\.js)"/.exec(html);
  if (!script) throw Error("Ordinary release module unavailable");
  const at = new URL(script[1], base);
  if (at.origin !== new URL(base).origin) throw Error("Unexpected module origin");
  const module = await fetch(at);
  if (!module.ok) throw Error("Preview script unavailable");
  const bytes = Buffer.from(await module.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== digest) throw Error("Wrong source digest");
  return findWindshieldYield(bytes.toString("utf8"), at.href);
}

/** Match real packing yields on both arms. Replay once, then record the remaining packing intervals. */
export function installWindshieldYield(location) {
  const original = window.requestAnimationFrame;
  window.requestAnimationFrame = function (cb) {
    if (window.__windshieldGeometryYield && performance.getEntriesByName("biota-windshield-preparation").length) {
      window.requestAnimationFrame = original;
      return original.call(this, cb);
    }
    if (document.getElementById("loading-status")?.textContent === "Compiling light, shadows and water…") {
      const stack = new Error().stack ?? "";
      const prefix = location.url + ":" + location.line + ":";
      const found = stack.split("\n").some(frame => {
        const at = frame.lastIndexOf(prefix);
        if (at < 0) return false;
        const column = Number(/^(\d+)/.exec(frame.slice(at + prefix.length))?.[1]);
        return column >= location.column && column < location.column + location.tokenLength;
      });
      if (found) {
        const requested = performance.now();
        const first = !window.__windshieldGeometryYield;
        window.__windshieldGeometryYield ??= {location, time: requested, yields: []};
        const row = {requested, resumed: null};
        window.__windshieldGeometryYield.yields.push(row);
        if (first) window.__startSkinPrewarm?.();
        return original.call(this, function (timestamp) {
          row.resumed = performance.now();
          return cb.call(this, timestamp);
        });
      }
    }
    return original.call(this, cb);
  };
}
