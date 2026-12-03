/** Count authored ground cover, connected stem ends and terrain relief at the native holdout poses. */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { DataTexture, DoubleSide, Group, Mesh, Ray, Vector3, PerspectiveCamera, Matrix4, Frustum, Vector2, Raycaster } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
const [source, output] = process.argv.slice(2);
if (!source || !output)
    throw Error('Supply a release worktree and output JSON path.');
const root = resolve(source);
const moduleAt = (file) => import(pathToFileURL(join(root, file)).href);
const { createVegetation } = await moduleAt('src/vegetation/index.ts');
const { prepareVergeAsset } = await moduleAt('src/vegetation/verge-scan.ts');
const { buildTerrainTiles } = await moduleAt('src/world/terrain-grid.ts');
const { layout } = await moduleAt('src/world/layout.ts');
const dir = join(root, 'public/assets/vegetation/grass_medium_02');
const ready = await prepareVergeAsset({
    gltf: await readFile(join(dir, 'verge-tufts.gltf'), 'utf8'),
    loadBuffer: async (uri) => Uint8Array.from(await readFile(join(dir, uri))).buffer,
    loadTexture: async (uri) => {
        const image = await loadImage(await readFile(join(dir, uri)));
        const ctx = createCanvas(image.width, image.height).getContext('2d');
        ctx.drawImage(image, 0, 0);
        return new DataTexture(new Uint8Array(ctx.getImageData(0, 0, image.width, image.height).data), image.width, image.height);
    }
});
if (ready.state !== 'ready')
    throw Error(ready.error);
const terrain = new Group();
const tiles = buildTerrainTiles(layout, 520, 660, 400, 400, -8, 0);
for (const [i, g] of tiles.entries()) {
    const m = new Mesh(g);
    m.name = 'graded-terrain-and-seabed-tile-' + i;
    terrain.add(m);
}
const vegetation = createVegetation(layout, terrain);
const ground = new MeshBVH(mergeGeometries(tiles, false));
const ray = new Ray(new Vector3(), new Vector3(0, -1, 0));
const recipe = JSON.parse(await readFile(join(root, 'bench/transport/holdout-poses.json'), 'utf8'));
const poses = recipe.poses.filter((p) => ['bank', 'workshop'].includes(p.id));
const cameraMap = new Map();
const grid = [];
const raycaster = new Raycaster();
for (const pose of poses) {
    const c = new PerspectiveCamera(pose.fov, 16 / 9, pose.near, pose.far);
    c.position.fromArray(pose.eye);
    c.lookAt(...pose.target);
    c.updateMatrixWorld();
    cameraMap.set(pose.id, { pose, frustum: new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)), c, parts: {} });
    const pixels = pose.id === 'bank' ? [-.65, 0, .65].flatMap(nx => [-.82, -.42].map(ny => [nx, ny])) : [[.25, .19], [.52, .11], [.74, .06]];
    for (const [nx, ny] of pixels) {
        raycaster.setFromCamera(new Vector2(nx, ny), c);
        const hit = ground.raycastFirst(raycaster.ray, DoubleSide);
        if (hit)
            grid.push({ view: pose.id, from: [nx, ny], x: Math.floor(hit.point.x), z: Math.floor(hit.point.z) });
    }
}
const groups = {}, pieces = [], rootsGrid = new Map();
const key = (x, z) => Math.floor(x / .4) + ',' + Math.floor(z / .4);
const cell = 1 / 96;
for (const sq of grid) {
    sq.mask = new Uint8Array(96 ** 2);
    sq.nodes = {};
    sq.localHeight = [];
}
const tip = new Vector3(), mat = new Matrix4(), p = new Vector3();
for (const mesh of vegetation.group.children) {
    if (!mesh.isInstancedMesh)
        continue;
    const group = /^(Bank grass runners|Station margin grass|Meadow grass|Dune grass|Coastal rosettes|Pennywort|Photographic verge)/.exec(mesh.name)?.[1];
    if (!group)
        continue;
    const geo = mesh.geometry, verts = geo.getAttribute('position'), index = geo.index;
    groups[group] ??= { instances: 0, triangles: 0 };
    groups[group].instances += mesh.count;
    groups[group].triangles += index.count / 3 * mesh.count;
    for (const cam of cameraMap.values()) {
        const count = mesh.count;
        mesh.onBeforeRender({ getDrawingBufferSize: (v) => v.set(1920, 1080) }, undefined, cam.c, geo, mesh.material, null);
        let n = 0;
        for (let i = 0; i < mesh.count; i++) {
            mesh.getMatrixAt(i, mat);
            if (cam.frustum.containsPoint(p.setFromMatrixPosition(mat)))
                n++;
        }
        mesh.count = count;
        const geom = cam.parts[group] ??= { centres: 0, trianglesWithCentresInFrustum: 0 };
        geom.centres += n;
        geom.trianglesWithCentresInFrustum += n * index.count / 3;
    }
    for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, mat);
        p.setFromMatrixPosition(mat);
        const x = p.x, z = p.z;
        if (group === 'Bank grass runners') {
            tip.set(.156, .001, 0).applyMatrix4(mat);
            ray.origin.set(tip.x, 40, tip.z);
            const h = ground.raycastFirst(ray, DoubleSide);
            const k = key(x, z), c = rootsGrid.get(k) ?? [];
            c.push(pieces.length);
            rootsGrid.set(k, c);
            pieces.push({ x, y: p.y, z, tx: tip.x, ty: tip.y, tz: tip.z, gap: tip.y - h.point.y });
        }
        const squares = grid.filter(s => x >= s.x - 1.3 && x < s.x + 2.3 && z >= s.z - 1.3 && z < s.z + 2.3);
        if (!squares.length)
            continue;
        const vv = Array.from({ length: verts.count }, (_, i) => new Vector3().fromBufferAttribute(verts, i).applyMatrix4(mat));
        for (const sq of squares) {
            if (x >= sq.x && x < sq.x + 1 && z >= sq.z && z < sq.z + 1)
                sq.nodes[group] = (sq.nodes[group] ?? 0) + 1;
            for (let j = 0; j < index.count; j += 3) {
                const a = vv[index.getX(j)], b = vv[index.getX(j + 1)], c = vv[index.getX(j + 2)];
                const ax = (a.x - sq.x) / cell, az = (a.z - sq.z) / cell, bx = (b.x - sq.x) / cell, bz = (b.z - sq.z) / cell, cx = (c.x - sq.x) / cell, cz = (c.z - sq.z) / cell;
                const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(95, Math.ceil(Math.max(ax, bx, cx))), z0 = Math.max(0, Math.floor(Math.min(az, bz, cz))), z1 = Math.min(95, Math.ceil(Math.max(az, bz, cz)));
                const det = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
                if (Math.abs(det) < 1e-8)
                    continue;
                for (let iz = z0; iz <= z1; iz++)
                    for (let ix = x0; ix <= x1; ix++) {
                        const dx = ix + .5 - ax, dz = iz + .5 - az, u = (dx * (cz - az) - dz * (cx - ax)) / det, v = ((bx - ax) * dz - (bz - az) * dx) / det;
                        if (u >= 0 && v >= 0 && u + v <= 1)
                            sq.mask[iz * 96 + ix] = 1;
                    }
            }
        }
    }
}
const audits = {};
for (const [i, s] of pieces.entries()) {
    let min = Infinity;
    for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++)
            for (const j of rootsGrid.get(key(s.tx + dx * .4, s.tz + dz * .4)) ?? []) {
                if (i === j)
                    continue;
                const t = pieces[j];
                min = Math.min(min, Math.hypot(t.x - s.tx, t.y - s.ty, t.z - s.tz));
            }
    for (const label of ['all', ...[...cameraMap].filter(([_, c]) => c.frustum.containsPoint(p.set(s.x, s.y, s.z))).map(([n]) => n)]) {
        const a = audits[label] ??= { pieces: 0, within5mm: 0, within20mm: 0, maxGroundGapMm: 0, clippedNearest: [] };
        a.pieces++;
        if (min <= .005)
            a.within5mm++;
        if (min <= .02)
            a.within20mm++;
        a.maxGroundGapMm = Math.max(a.maxGroundGapMm, 1000 * Math.abs(s.gap));
        a.clippedNearest.push(Math.min(min, .40) * 1000);
    }
}
for (const a of Object.values(audits)) {
    a.clippedNearest.sort((a, b) => a - b);
    a.medianNearestMm = a.clippedNearest[a.pieces >> 1];
    delete a.clippedNearest;
}
for (const s of grid) {
    const heights = [], faces = new Set(), ny = 17;
    for (let j = 0; j < ny; j++)
        for (let i = 0; i < ny; i++) {
            ray.origin.set(s.x + i / (ny - 1), 40, s.z + j / (ny - 1));
            const hit = ground.raycastFirst(ray, DoubleSide);
            heights.push(hit.point.y);
            faces.add(hit.faceIndex);
        }
    const h = heights.reduce((a, b) => a + b, 0) / heights.length;
    let sx = 0, sz = 0, ss = 0;
    for (let j = 0; j < ny; j++)
        for (let i = 0; i < ny; i++) {
            const dx = i / (ny - 1) - .5, dz = j / (ny - 1) - .5, y = heights[j * ny + i] - h;
            sx += dx * y;
            sz += dz * y;
            ss += dx * dx;
        }
    const residual = heights.map((y, i) => (y - h - (i % ny / (ny - 1) - .5) * sx / ss - (Math.floor(i / ny) / (ny - 1) - .5) * sz / ss) * 1000);
    s.ground = { reference: '289 independent terrain rays; least-squares local plane', faces: faces.size, rangeMm: Math.max(...residual) - Math.min(...residual), rmsMm: Math.sqrt(residual.reduce((n, v) => n + v * v, 0) / heights.length) };
    s.projectedPlantFraction = s.mask.reduce((a, b) => a + b, 0) / s.mask.length;
    delete s.mask;
    delete s.localHeight;
}
const result = { groups, audits, poses: Object.fromEntries([...cameraMap].map(([id, c]) => [id, { pose: c.pose, parts: c.parts }])), grid };
await writeFile(output, JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ audits, grid: grid.map(s => [s.x, s.z, s.projectedPlantFraction]) }));
