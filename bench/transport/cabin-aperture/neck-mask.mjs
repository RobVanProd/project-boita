import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { PerspectiveCamera, Vector2, Raycaster, WebGPUCoordinateSystem } from 'three';
import { buildHero, makeShell } from './hero.mjs';

const dest = process.argv[2];
if (!dest) throw Error('Supply an output directory');
await mkdir(dest, { recursive: true });
const registration = JSON.parse(gunzipSync(await readFile('docs/media/cabin-street/street-registration.json.gz')));
const { hero, fleet } = await buildHero();
const camera = new PerspectiveCamera();
camera.coordinateSystem = WebGPUCoordinateSystem;
const caster = new Raycaster();
const uv = new Vector2();
const labels = ['other', 'Lee Perry-Smith photographic skin', 'driver-skin', 'driver-cotton-shirt', 'open',
  'driver-ribbed-crewneck', 'carconcept-Interior 3 Carmine'];
const result = [];
for (const view of registration.views) {
  camera.matrixWorld.fromArray(view.camera);
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  camera.projectionMatrix.fromArray(view.projection ?? view.lens);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  fleet.update({ time: view.time, weather: 'noon' });
  fleet.group.updateMatrixWorld(true);
  hero.traverse(o => { if (o.isSkinnedMesh) o.skeleton.update(); });
  const shell = makeShell(hero, () => true);
  const regions = view.receivers.filter(o => o.visible).map(o => o.pixel);
  const midpoint = i => Math.round((Math.min(...regions.map(p => p[i])) + Math.max(...regions.map(p => p[i]))) / 2);
  const x0 = midpoint(0) - 192, y0 = midpoint(1) - 130;
  const mask = new Uint8Array(384 * 260);
  for (let y = 0; y < 260; y++) for (let x = 0; x < 384; x++) {
    uv.set(2 * (x0 + x + .5) / 1920 - 1, 1 - 2 * (y0 + y + .5) / 1080);
    caster.setFromCamera(uv, camera);
    const hit = shell.hit(caster.ray.origin, caster.ray.direction);
    const name = hit ? shell.materialAt(hit) : 'open';
    mask[y * 384 + x] = Math.max(0, labels.indexOf(name));
  }
  await writeFile(dest + '/' + view.id + '-' + view.time + '.u8', mask);
  result.push({ view: view.id, time: view.time, crop: [x0, y0, 384, 260], counts: shell.counts });
}
await writeFile(dest + '/masks.json', JSON.stringify({ labels, result }, null, 2));
