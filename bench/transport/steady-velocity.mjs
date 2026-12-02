/** A temporal camera sample can move edges in an image. Geometric motion should
 * remain zero on stationary surfaces when the scene and camera are frozen. */
import { readFile } from 'node:fs/promises';
import { Vector3 } from 'three';
import { reviewCameraPose } from '../../src/core/review-camera.ts';

export async function steadyVelocity(page, optics) {
  const station = JSON.parse(await readFile(new URL('./station-replay.json', import.meta.url), 'utf8'));
  const second = 34 + 143 / 30;
  const eye = new Vector3(), target = new Vector3();
  reviewCameraPose(second, eye, target);
  const poses = [
    { name: 'harbor', time: 42 + second, eye: eye.toArray(), target: target.toArray(),
      fov: optics.fov, near: optics.near, far: optics.far },
    { name: 'station', time: station.startTime, eye: station.eyeStart, target: station.targetStart,
      fov: station.fov, near: station.near, far: station.far },
  ];
  return page.evaluate(async poses => {
    const api = window.__BIOTA__;
    const { pipeline, renderer, camera, stopLoop } = window.__BIOTA_TRANSPORT__;
    stopLoop();
    const studies = [];
    for (const pose of poses) {
      camera.fov = pose.fov;
      camera.near = pose.near;
      camera.far = pose.far;
      camera.position.fromArray(pose.eye);
      camera.lookAt(...pose.target);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      // Equalize current and previous transforms for both wind and traffic.
      api.setTime(pose.time);
      api.setTime(pose.time);
      pipeline.temporal._jitterIndex = 0;
      for (let i = 0; i < 8; i++) {
        await new Promise(requestAnimationFrame);
        pipeline.render();
      }
      const target = pipeline.scenePass.renderTarget;
      const id = target.textures.findIndex(texture => texture.name === 'velocity');
      if (id < 0 || target.width !== 1920 || target.height !== 1080) {
        throw Error('Invalid native velocity attachment');
      }
      const boxes = pose.name === 'harbor'
        ? [[0, 640, 640, 32], [0, 472, 384, 32]]
        : [[128, 560, 640, 64], [768, 700, 640, 64]];
      const frames = [];
      for (let i = 0; i < 8; i++) {
        await new Promise(requestAnimationFrame);
        const jitterIndex = pipeline.temporal._jitterIndex;
        pipeline.render();
        const rects = [];
        for (const [x, y, width, height] of boxes) {
          const pixels = width * height;
          const data = await renderer.readRenderTargetPixelsAsync(target, x, y, width, height, id);
          if (data.byteLength !== pixels * 8) throw Error('Invalid motion buffer size');
          const values = new Float16Array(data.buffer, data.byteOffset, pixels * 4);
          let aboveQuarter = 0, aboveHundredth = 0, invalid = 0, sum = 0, maxPixels = 0;
          const pattern = {};
          for (let j = 0; j < values.length; j += 4) {
            // Velocity is in clip-space units. Half the native width/height converts to pixels.
            const dx = values[j] * target.width / 2;
            const dy = values[j + 1] * target.height / 2;
            const magnitude = Math.hypot(dx, dy);
            if (!Number.isFinite(magnitude)) {
              invalid++;
              continue;
            }
            if (magnitude > 0.01) aboveHundredth++;
            if (magnitude > 0.25) {
              aboveQuarter++;
              const key = [Math.round(dx * 16), Math.round(dy * 16)].join(',');
              pattern[key] = (pattern[key] ?? 0) + 1;
            }
            sum += magnitude;
            maxPixels = Math.max(maxPixels, magnitude);
          }
          rects.push({ box: [x, y, width, height], pixels, aboveQuarter, aboveHundredth,
            invalid, meanPixels: sum / (pixels - invalid), maxPixels,
            vectorSixteenths: Object.entries(pattern).sort((a, b) => b[1] - a[1]).slice(0, 5) });
        }
        frames.push({ jitterIndex, rects });
      }
      studies.push({ pose, frames });
    }
    return studies;
  }, poses);
}
