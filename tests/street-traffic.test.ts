import assert from 'node:assert/strict';
import test from 'node:test';
import { layout } from '../src/world/layout';
import { CRUISE_SPEED, createTrafficRoute, streetTraffic } from '../src/world/traffic-route';

const route=createTrafficRoute(layout);
const period=route.circuitTravel/CRUISE_SPEED;
const heroPhase=route.phaseAt(6,-1)-42*CRUISE_SPEED;
const heroPose=(time:number)=>route.sample(time,CRUISE_SPEED,heroPhase);
// Mirror-inclusive envelopes in metres, rounded outwards from the normalized source meshes.
const size={
  'city-01':[2.24,4.80], 'city-02':[2.12,4.80], 'city-03':[2.20,5.42],
  'city-04':[2.41,5.57], 'city-09':[2.55,6.40],
} as const;
const fleet=[
  {size:[2.60,5.18],sample:heroPose},
  ...streetTraffic.map(driver=>({size:size[driver.model],sample:route.driverAt(driver)})),
];

test('city drivers ease independently, retain their spacing and serve both sides of the street throughout the loop',()=>{
  let closest=Infinity,sameDirection=Infinity,empty=0,maxEmpty=0,occupied=0;
  const sampleHz=60,steps=Math.ceil(period*sampleHz);
  for(let i=0;i<steps;i++){
    const poses=fleet.map(({sample,size:[w,l]})=>{
      const p=sample(i/sampleHz),c=Math.cos(p.heading),s=Math.sin(p.heading);
      return {x:p.position.x,z:p.position.z,side:[c,-s],forward:[s,c],w:w/2,l:l/2};
    });
    if(poses.some(p=>p.z>-28&&p.z<80)){occupied++;empty=0;}else maxEmpty=Math.max(maxEmpty,++empty);
    for(let a=0;a<poses.length;a++)for(let b=0;b<a;b++){
      const u=poses[a],v=poses[b],dx=u.x-v.x,dz=u.z-v.z;
      let gap=-Infinity;
      const dot=(a:number[],b:number[])=>a[0]*b[0]+a[1]*b[1];
      for(const n of [u.side,u.forward,v.side,v.forward]){
        gap=Math.max(gap,Math.abs(dx*n[0]+dz*n[1])-u.w*Math.abs(dot(u.side,n))-u.l*Math.abs(dot(u.forward,n))
          -v.w*Math.abs(dot(v.side,n))-v.l*Math.abs(dot(v.forward,n)));
      }
      closest=Math.min(closest,gap);
      if(dot(u.forward,v.forward)>.8)sameDirection=Math.min(sameDirection,gap);
    }
  }
  assert.ok(closest>.78,`Conservative passing clearance ${closest}m`);
  assert.ok(sameDirection>2.25,`Following clearance ${sameDirection}m`);
  assert.ok(occupied/steps>.84&&maxEmpty/sampleHz<5,'Traffic should arrive regularly on the roadside view');
  const reference=fleet.map(v=>v.sample(42)).filter(p=>p.position.z>-28&&p.position.z<80);
  assert.equal(reference.length,5);
  assert.ok(reference.filter(p=>Math.cos(p.heading)>0).length>=2);
  assert.ok(reference.filter(p=>Math.cos(p.heading)<0).length>=2);
});

test('independent driver pace integrates to the wheel distance and repeats at the same pose each lap',()=>{
  for(const driver of streetTraffic){
    const sample=route.driverAt(driver);
    let low=Infinity,high=-Infinity;
    for(let t=-12;t<period;t+=.65){
      const pose=sample(t),next=sample(t+.001),lap=sample(t+period);
      assert.ok(lap.position.distanceTo(pose.position)<1e-8);
      assert.ok(Math.abs(lap.distance-pose.distance-route.length)<1e-6);
      assert.ok(next.distance>pose.distance);
      if(Math.abs(pose.position.z)<100){
        const groundSpeed=(next.distance-pose.distance)/.001;
        assert.ok(Math.abs(groundSpeed-pose.speed)<.015);
        low=Math.min(low,pose.speed);high=Math.max(high,pose.speed);
      }
    }
    assert.ok(high-low>.22,'Each driver should vary their cruise pace on straights');
  }
});
