/** Frozen V5 eye-height micro-sweep for camera-dependent aliasing in the sunlit cabin. */
export async function captureCabinSweep() {
  const controls = window.__cabinControls,
    { a, poses } = controls;
  const cabin = a.atmosphere.csm.cabinSun,
    update = cabin.update,
    s = cabin.light.shadow;
  const bias = s.bias,
    normal = s.normalBias;
  const cut = [350, 570, 680, 480],
    canvas = document.createElement('canvas');
  canvas.width = cut[2];
  canvas.height = cut[3];
  const ctx = canvas.getContext('2d');
  const output = {
    width: canvas.width,
    height: canvas.height,
    simulationTime: a.atmosphere.state.time,
    rate: 30,
    variants: {},
  };
  try {
    controls.restore();
    window.__BIOTA__.setPreset('V5');
    for (const mode of ['street', 'candidate']) {
      const frames = [],
        eyes = [];
      s.normalBias = normal * 0.1;
      s.bias = bias * 0.1;
      cabin.update = function (camera) {
        update.call(this, camera);
        if (mode === 'street') {
          this.weight.value = 0;
          this.light.shadow.autoUpdate = false;
        }
      };
      a.camera.copy(poses.V5, false);
      a.camera.updateMatrixWorld(true);
      a.pipeline.resetHistory();
      for (let i = 0; i < 20; i++) {
        await new Promise(requestAnimationFrame);
        a.pipeline.render();
      }
      for (let i = 0; i < 90; i++) {
        const step = Math.max(0, (i - 29) / 60);
        a.camera.copy(poses.V5, false);
        a.camera.translateX(0.09 * Math.sin(step * Math.PI));
        a.camera.updateMatrixWorld(true);
        eyes.push(a.camera.matrixWorld.toArray());
        await new Promise(requestAnimationFrame);
        a.pipeline.render();
        ctx.drawImage(a.renderer.domElement, ...cut, 0, 0, canvas.width, canvas.height);
        frames.push(canvas.toDataURL('image/webp', 0.96).split(',')[1]);
      }
      output.variants[mode] = { frames, eyes };
    }
    return output;
  } finally {
    s.bias = bias;
    s.normalBias = normal;
    cabin.update = update;
    a.camera.copy(poses.V5, false);
    a.camera.updateMatrixWorld(true);
    a.pipeline.resetHistory();
  }
}
