import { buildTerrainTiles } from '../../src/world/terrain-grid';
import { layout } from '../../src/world/layout';
import { sampleWaveHeight } from '../../src/water/waves';
import { PerspectiveCamera, Vector3 } from 'three';
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs';
const [controlReceipt, out] = process.argv.slice(2);
if (!controlReceipt || !out)
    throw Error('Usage: node --import tsx bench/transport/shore-contact-audit.ts BASE_HOLDOUT_JSON OUTPUT_DIR');
const sink = out + '/';
mkdirSync(sink, { recursive: true });
// Independent barycentric interpolation against triangle faces. Two-metre bins limit each lookup.
let tri = 0;
const bins = new Map<string, number[][]>();
const tiles = buildTerrainTiles(layout, 520, 660, 400, 400, -8, 0);
for (const g of tiles) {
    const p = g.getAttribute('position'), ix = g.index!;
    if (g.boundingBox!.max.x < -3 || g.boundingBox!.min.x > 43)
        continue;
    for (let i = 0; i < ix.count; i += 3) {
        const points = [0, 1, 2].map(k => new Vector3().fromBufferAttribute(p, ix.getX(i + k)));
        const [a, b, c] = points;
        const x0 = Math.min(a.x, b.x, c.x), x1 = Math.max(a.x, b.x, c.x), z0 = Math.min(a.z, b.z, c.z), z1 = Math.max(a.z, b.z, c.z);
        if (x1 < -3 || x0 > 43)
            continue;
        const t = [a.x, a.z, a.y, b.x - a.x, b.z - a.z, b.y - a.y, c.x - a.x, c.z - a.z, c.y - a.y];
        tri++;
        for (let x = Math.floor(x0 / 2); x <= Math.floor(x1 / 2); x++)
            for (let z = Math.floor(z0 / 2); z <= Math.floor(z1 / 2); z++) {
                const key = x + ',' + z;
                if (!bins.has(key))
                    bins.set(key, []);
                bins.get(key)!.push(t);
            }
    }
}
function bed(x: number, z: number) { for (const t of bins.get(Math.floor(x / 2) + ',' + Math.floor(z / 2)) ?? []) {
    const [ax, az, ay, bx, bz, by, cx, cz, cy] = t;
    const det = bx * cz - bz * cx;
    const u = ((x - ax) * cz - (z - az) * cx) / det, v = (bx * (z - az) - bz * (x - ax)) / det;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001)
        return ay + u * by + v * cy;
} return NaN; }
// The registered cameras see the central regular section of the ocean grid. Interpolate
// the same two wave triangles per cell as oceanGeometry and foamSurface.
function ocean(x: number, z: number, wind: number) {
    const dx = 420 / (288 * .76), dz = 340 / (420 * .5 * .82), u = (x + 65) / dx, v = z / dz + 210;
    const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, xx = i * dx - 65, zz = (j - 210) * dz;
    const wave = (x: number, z: number) => sampleWaveHeight(x, z, 42, wind);
    const h0 = wave(xx, zz), h1 = wave(xx + dx, zz), h2 = wave(xx, zz + dz), h3 = wave(xx + dx, zz + dz);
    return fx + fz <= 1 ? h0 * (1 - fx - fz) + h1 * fx + h2 * fz : h3 * (fx + fz - 1) + h1 * (1 - fz) + h2 * (1 - fx);
}
const recipe = JSON.parse(readFileSync(controlReceipt, 'utf8'));
const conditions = recipe.poses['tideline-noon'];
const cam = new PerspectiveCamera();
cam.matrixWorld.fromArray(conditions.camera);
cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
cam.projectionMatrix.fromArray(conditions.projection);
cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
const eye = new Vector3().fromArray(conditions.eye);
// Store signed shore distance, water-minus-bed height, and z at the ray/water intersection.
const W = 1920, H = 1080;
const output = new Float32Array(W * H * 3);
output.fill(NaN);
for (let j = 167; j <= 950; j++)
    for (let i = 0; i < W; i++) {
        const dir = new Vector3((i + .5) / W * 2 - 1, 1 - (j + .5) / H * 2, .5).unproject(cam).sub(eye).normalize();
        if (dir.y >= -.012)
            continue;
        let scale = -eye.y / dir.y, x = eye.x + dir.x * scale, z = eye.z + dir.z * scale, dist = x - layout.shoreX(z);
        if (Math.abs(dist) > 10 || Math.abs(z) > 329)
            continue;
        for (let k = 0; k < 2; k++) {
            scale = (ocean(x, z, .5) - eye.y) / dir.y;
            x = eye.x + dir.x * scale;
            z = eye.z + dir.z * scale;
        }
        dist = x - layout.shoreX(z);
        const depth = ocean(x, z, .5) - bed(x, z);
        const offset = (j * W + i) * 3;
        output.set([dist, depth, z], offset);
    }
writeFileSync(sink + 'rays.raw', output);
// Numerical area over the 570 m authored breaker reach at 0.05 by 0.20 m.
const shoreline = [];
let missing = 0, maxWidth = 0, maxDepth = 0;
for (let z = -285 + .1; z < 285; z += .2) {
    const sx = layout.shoreX(z);
    let width = 0;
    for (let d = -9 + .025; d < -.08; d += .05) {
        const y = bed(sx + d, z);
        const h = ocean(sx + d, z, .5);
        if (y < h) {
            width += .05;
            maxDepth = Math.max(maxDepth, h - y);
        }
    }
    if (width > 0)
        missing += .2 * width;
    maxWidth = Math.max(width, maxWidth);
    let zero = NaN;
    for (let d = -9; d <= 7; d += .05)
        if (ocean(sx + d, z, .5) >= bed(sx + d, z)) {
            zero = d;
            break;
        }
    shoreline.push([z, width, zero]);
}
writeFileSync(sink + 'stats.json', JSON.stringify({ tri, area: missing, maxWidth, maxDepth, shoreline }));
