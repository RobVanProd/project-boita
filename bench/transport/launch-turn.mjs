/** Record an ordinary running world while a level camera follows the quarter of the launch. */
export async function captureLaunchTurn() {
  const app = window.__BIOTA__;
  const { scene, camera, renderer, controls, pipeline } = window.__BIOTA_TRANSPORT__;
  const boat = scene.getObjectByName('BIOTA 6 metre coastal launch');
  if (!boat) throw Error('Production launch missing');
  app.setPreset('V2');
  app.freeze(true);
  app.setTime(56);
  camera.fov = 45;
  camera.updateProjectionMatrix();
  controls.minDistance = 0;
  controls.maxDistance = Infinity;
  const forward = camera.position.clone();
  function track() {
    boat.getWorldDirection(forward);
    const yaw = Math.atan2(forward.x, forward.z);
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    const offset = (v, x, y, z) =>
      v.set(boat.position.x + cos * x + sin * z, boat.position.y + y, boat.position.z - sin * x + cos * z);
    offset(camera.position, 3.3, 1.85, -6.1);
    offset(controls.target, 0, 0.88, -1.05);
    controls.update();
    return yaw;
  }
  track();
  pipeline.resetHistory();
  for (let i = 0; i < 24; i++) await new Promise(requestAnimationFrame);
  const canvas = renderer.domElement;
  const stream = canvas.captureStream(60);
  const mimeType = 'video/webm;codecs=vp9';
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 14000000 });
  const parts = [],
    samples = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size) parts.push(e.data);
  };
  const finished = new Promise((resolve) => {
    recorder.onstop = resolve;
  });
  recorder.start();
  app.freeze(false);
  // A wall-time cap catches a stalled clock without changing the simulation step.
  const start = performance.now();
  while (performance.now() - start < 20000) {
    const timestamp = await new Promise(requestAnimationFrame);
    const heading = track(),
      sim = window.__BIOTA_TRANSPORT__.atmosphere.state.time;
    samples.push([timestamp - start, sim, heading, ...boat.position.toArray(), ...camera.position.toArray()]);
    if (sim >= 62) break;
  }
  app.freeze(true);
  recorder.stop();
  await finished;
  stream.getTracks().forEach((t) => t.stop());
  if (samples.at(-1)[1] < 62) throw Error('Ordinary clock did not finish the turn');
  const blob = new Blob(parts, { type: mimeType });
  const data = await new Promise((resolve) => {
    const f = new FileReader();
    f.onload = () => resolve(f.result.split(',')[1]);
    f.readAsDataURL(blob);
  });
  return {
    data,
    samples,
    columns: [
      'milliseconds',
      'simulationSeconds',
      'headingRadians',
      'hullX',
      'hullY',
      'hullZ',
      'cameraX',
      'cameraY',
      'cameraZ',
    ],
    mimeType,
    resolution: [canvas.width, canvas.height],
    adapter: app.getDiagnostics(false).adapter,
  };
}

export function launchRegistration() {
  const { scene, camera } = window.__BIOTA_TRANSPORT__;
  const boat = scene.getObjectByName('BIOTA 6 metre coastal launch');
  if (!boat) throw Error('Missing launch');
  return {
    hull: boat.matrixWorld.toArray(),
    eye: camera.matrixWorld.toArray(),
    projection: camera.projectionMatrix.toArray(),
    rigid: boat.children
      .filter((p) => p.isMesh)
      .map((p) => ({
        name: p.name || 'Windshield',
        triangles: (p.geometry.index?.count ?? p.geometry.getAttribute('position').count) / 3,
        transparent: p.material.transparent,
      })),
  };
}
