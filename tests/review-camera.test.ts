import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { REVIEW_ROUTE } from '../src/tools/presets';
import { reviewCameraPose } from '../src/core/review-camera';

test('the tour keeps its surveyed views and pans continuously through the harbor',()=>{
  const eye=new Vector3(),target=new Vector3(),previous=new Vector3();
  for(const shot of REVIEW_ROUTE){
    reviewCameraPose(shot.seconds,eye,target);
    assert.ok(eye.distanceTo(new Vector3(...shot.position as [number,number,number]))<1e-7);
    assert.ok(target.distanceTo(new Vector3(...shot.target as [number,number,number]))<1e-7);
  }
  let maxRate=0;
  for(let i=0;i<=3600;i++){
    const seconds=i/60;
    reviewCameraPose(seconds,eye,target);target.sub(eye).normalize();
    const segment=REVIEW_ROUTE.findIndex(shot=>shot.seconds>=seconds);
    const heights=[REVIEW_ROUTE[Math.max(0,segment-1)].position[1],REVIEW_ROUTE[segment].position[1]];
    assert.ok(eye.y>=Math.min(...heights)-1e-7 && eye.y<=Math.max(...heights)+1e-7,'tour altitude overshot its surveyed bounds');
    if(i>0)maxRate=Math.max(maxRate,previous.angleTo(target)*60*180/Math.PI);
    previous.copy(target);
  }
  assert.ok(maxRate<21,'camera exceeded the reviewed 21 degrees per second');
});
