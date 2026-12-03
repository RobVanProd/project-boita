import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {scoreShadowOnly,shadowOnlyRunner} from './station-geometry-shadow-only.mjs';

const media=new URL('../../docs/media/coastal-d1c0706/',import.meta.url);
const compressed=file=>JSON.parse(gunzipSync(readFileSync(new URL(file,media))));
const control=compressed('station-casters/alias-control-trace-foreground.json.gz');
const depths=compressed('station-casters/alias-control-caster-findings.json.gz').depth;
const paired=compressed('station-shadow-geometry/paired-trace.json.gz');

test('separate opening uses one actual page, all three authored cascades and an untouched pilot marker',()=>{
  const fresh=shadowOnlyRunner(true);
  assert.equal(fresh.match(/await browser\.newPage\(/g)?.length,1);
  assert.doesNotMatch(fresh,/newCDPSession|Tracing\.start|userData\.biotaStreetAttributeTrial=run/);
  assert.match(fresh,/recipe.width=768;recipe.height=432/);
  assert.match(fresh,/cameras.some\(c=>c.userData.biotaStreetAttributeTrial!==true\)/);
});

test('the original second-arm rewind fails the whole trial despite 119 matched poses of draws and depth',()=>{
  const report=scoreShadowOnly(paired,control,depths);
  assert.equal(report.passed,false);
  assert.deepEqual(report.arms.stock.drawMismatches,[]);
  assert.deepEqual(report.arms.pilot.drawMismatches,[
    {light:'0',pose:0,expected:275,actual:277},{light:'2',pose:0,expected:352,actual:360},
  ]);
  assert.equal(report.anchoredStockMatches,9);
  assert.equal(report.anchoredPilotMatches,8);
  assert.equal(report.matchedDepthMaps,18);
});

test('fresh native candidate reproduces every draw count and depth digest',()=>{
  const fresh=compressed('station-shadow-geometry/fresh-trace.json.gz');
  const report=scoreShadowOnly(fresh,control,depths,paired);
  assert.equal(report.passed,true);
  assert.deepEqual(report,JSON.parse(readFileSync(new URL('station-shadow-geometry/fresh-summary.json',media))));
  const counts=Object.values(report.arms.pilot.cascades);
  assert.equal(counts.reduce((n,c)=>n+c.backendDraws,0),65692);
  assert.equal(counts.reduce((n,c)=>n+c.listBuilds,0),1407);
  assert.equal(counts.reduce((n,c)=>n+c.plainListBuilds,0),0);
});
