import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {findWindshieldYield, installWindshieldYield} from "./windshield-yield.mjs";

const source = 'class Rays {\n async prime(g){this.triangleRange(g);await new Promise(done=>requestAnimationFrame(()=>done()));this.geometry.pin()}ensureUploaded(){}}';
const url = "http://127.0.0.1:5211/assets/index-test.js";

test("ordinary ray geometry yield matches its compiled V8 frame and keeps the original callback", async () => {
  const location = findWindshieldYield(source, url);
  let calls = 0, studies = 0, finished = false;
  const original = cb => {calls++; cb(); return calls;};
  const env = {performance:{now:()=>123, getEntriesByName:()=>finished ? [{}]:[]}, document:{getElementById:()=>({textContent:"Compiling light, shadows and water…"})},
    requestAnimationFrame: original, __startSkinPrewarm:()=>{studies++;}, location};
  env.window = env;
  const ctx = vm.createContext(env);
  vm.runInContext("(" + installWindshieldYield.toString() + ")(location)", ctx);
  vm.runInContext(source, ctx, {filename:url});
  vm.runInContext("requestAnimationFrame(()=>{});", ctx, {filename:url});
  assert.equal(studies, 0);
  await vm.runInContext("const rays=new Rays(); rays.triangleRange=()=>{}; rays.geometry={pin(){}}; rays.prime({});", ctx);
  assert.equal(studies, 1);
  assert.equal(env.__windshieldGeometryYield.time, 123);
  await vm.runInContext("rays.prime({});", ctx);
  assert.equal(env.__windshieldGeometryYield.yields.length, 2);
  assert.equal(studies, 1);
  finished = true;
  vm.runInContext("requestAnimationFrame(()=>{});", ctx);
  assert.equal(env.requestAnimationFrame, original);
  assert.equal(calls, 4);
});

test("ambiguous or changed geometry source fails registration", () => {
  assert.throws(() => findWindshieldYield(source.replace("this.geometry.pin()", "this.geometry.changed()"), url));
  assert.throws(() => findWindshieldYield(source.replace("this.geometry.pin()", "requestAnimationFrame(()=>{});this.geometry.pin()"), url));
});
