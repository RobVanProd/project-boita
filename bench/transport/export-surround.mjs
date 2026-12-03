import { chromium } from 'playwright';
import { mkdir, writeFile, appendFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
const [base, dest, weather = 'noon', expectedSHA] = process.argv.slice(2);
if (
  !base ||
  !dest ||
  !['localhost', '127.0.0.1'].includes(new URL(base).hostname) ||
  !['noon', 'sunset', 'overcast', 'wet'].includes(weather)
)
  throw Error(
    'Usage: node bench/transport/export-surround.mjs LOOPBACK_FIXTURE_URL EMPTY_DIRECTORY WEATHER [EXACT_BUNDLE_SHA256]',
  );
if (expectedSHA && !/^[a-f0-9]{64}$/.test(expectedSHA)) throw Error('Supply a full SHA256 digest.');
const output = path.resolve(dest);
await mkdir(output, { recursive: true });
if ((await readdir(output)).length)
  throw Error('Provide an empty output directory for this weather and build.');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  page.on('pageerror', (err) => console.error(err.message));
  await page.exposeFunction('part', async (name, base64, start) => {
    if (!/^[\w.-]+$/.test(name)) throw Error(name);
    await (start ? writeFile : appendFile)(path.join(output, name), Buffer.from(base64, 'base64'));
  });
  await page.exposeFunction('progress', (msg) => console.log(msg));
  const url = new URL(base);
  url.search = new URLSearchParams({
    labCapture: '1',
    transportFixture: '1',
    quality: 'high',
    hideUI: '1',
    freeze: '1',
    time: '42',
    preset: 'V2',
    weather,
  });
  await page.goto(url.href);
  await page.waitForFunction(() => window.__BIOTA_TRANSPORT__ && window.__BIOTA__?.ready, null, {
    timeout: 180000,
  });
  const modules = [];
  for (const url of await page.locator('script[src]').evaluateAll((ns) => ns.map((n) => n.src))) {
    const response = await page.request.get(url);
    modules.push({
      url,
      sha256: createHash('sha256')
        .update(await response.body())
        .digest('hex'),
    });
  }
  await writeFile(path.join(output, 'source-bundle.json'), JSON.stringify(modules, null, 2));
  if (expectedSHA && !modules.some((m) => m.sha256 === expectedSHA))
    throw Error('Unexpected frozen diagnostic SHA');
  await page.evaluate(async ({weather, exact}) => {
    const api = window.__BIOTA_TRANSPORT__;
    api.stopLoop();
    window.__BIOTA__.setTime(42);
    if (api.atmosphere.state.weather !== weather) throw Error('Unmatched weather');
    api.scene.updateMatrixWorld(true);
    const { bakeFixtureMaterials } = window.__BIOTA_FIXTURE_TOOLS__;
    const diagnostics=window.__BIOTA__.getDiagnostics(false);
    const fieldResponse=exact ? await fetch('/assets/lighting/coastal-irradiance.bin.gz') : null;
    if(fieldResponse && !fieldResponse.ok)throw Error('Missing release field');
    let fieldSHA256=null;
    if(fieldResponse){
      const field=await fieldResponse.arrayBuffer(),sig=new Uint8Array(field,0,2);
      const payload=sig[0]===31 && sig[1]===139 ?
        await new Response(new Blob([field]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : field;
      fieldSHA256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',payload)),b=>b.toString(16).padStart(2,'0')).join('');
    }
    const provenance={commit:diagnostics.commit,sourceDirty:diagnostics.sourceDirty,fieldSHA256,
      fleet:api.fleetDetail?.() ?? [],resources:performance.getEntriesByType('resource').map(r=>new URL(r.name).pathname)
        .filter(p=>p.startsWith('/assets/vehicles/city-sample/')).sort()};
    const bins = [],
      materials = [],
      textures = [],
      objects = [],
      geometries = [],
      excluded = [],
      warnings = [];
    const uniqueG = new Map(),
      uniqueT = new Map(),
      uniqueM = new Map();
    async function save(name, source) {
      const bytes = source instanceof Blob ? source : new Blob([source]);
      for (let i = 0; i < bytes.size; i += 1048576) {
        const slice = bytes.slice(i, i + 1048576);
        const b64 = await new Promise((resolve) => {
          const f = new FileReader();
          f.onload = () => resolve(f.result.split(',')[1]);
          f.readAsDataURL(slice);
        });
        await window.part(name, b64, i === 0);
      }
    }
    async function array(name, data) {
      const f = name + '.bin';
      await save(f, new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
      bins.push(f);
      return f;
    }
    const vec = (a, size) => {
      const d = new Float32Array(a.count * size);
      for (let i = 0; i < a.count; i++) {
        d[i * size] = a.getX(i);
        if (size > 1) d[i * size + 1] = a.getY(i);
        if (size > 2) d[i * size + 2] = a.getZ(i);
        if (size > 3) d[i * size + 3] = a.getW(i);
      }
      return d;
    };
    async function tex(t) {
      if (!t) return null;
      if (uniqueT.has(t)) return uniqueT.get(t);
      const im = t.image;
      if (!im?.width) {
        if (exact) throw Error('Required world-donor texture was not decoded: '+(t.source?.data?.src || t.name || t.uuid));
        warnings.push(['unreadable texture', t.name]);
        return null;
      }
      const id = textures.length;
      uniqueT.set(t, id);
      const c = document.createElement('canvas');
      c.width = im.width;
      c.height = im.height;
      const ctx = c.getContext('2d');
      if (im.data) {
        if (im.data.length !== im.width * im.height * 4 || im.data.BYTES_PER_ELEMENT !== 1)
          throw Error('Non-byte RGBA ' + t.name);
        ctx.putImageData(new ImageData(Uint8ClampedArray.from(im.data), im.width, im.height), 0, 0);
      } else ctx.drawImage(im, 0, 0);
      const filename = 'texture-' + id + '.png';
      await save(filename, await new Promise((r) => c.toBlob(r, 'image/png')));
      t.updateMatrix();
      textures.push({
        id,
        name: t.name,
        filename,
        colorSpace: t.colorSpace,
        flipY: t.flipY,
        wrapS: t.wrapS,
        wrapT: t.wrapT,
        matrix: t.matrix.toArray(),
      });
      c.width = c.height = 1;
      return id;
    }
    async function mat(m) {
      if (uniqueM.has(m)) return uniqueM.get(m);
      const id = materials.length;
      uniqueM.set(m, id);
      const maps = {};
      for (const k of [
        'map',
        'roughnessMap',
        'metalnessMap',
        'normalMap',
        'bumpMap',
        'alphaMap',
        'emissiveMap',
        'aoMap',
      ])
        maps[k] = await tex(m[k]);
      const props = {
        id,
        name: m.name,
        type: m.type,
        color: m.color?.toArray() ?? [1, 1, 1],
        emissive: m.emissive?.toArray() ?? [0, 0, 0],
        emissiveIntensity: m.emissiveIntensity ?? 0,
        roughness: m.roughness ?? 1,
        metalness: m.metalness ?? 0,
        normalScale: m.normalScale?.toArray() ?? [1, 1],
        bumpScale: m.bumpScale ?? 0,
        opacity: m.opacity,
        alphaTest: m.alphaTest,
        transparent: m.transparent,
        side: m.side,
        vertexColors: m.vertexColors,
        ior: m.ior ?? 1.5,
        specularIntensity: m.specularIntensity ?? 1,
        clearcoat: m.clearcoat ?? 0,
        clearcoatRoughness: m.clearcoatRoughness ?? 0,
        transmission: m.transmission ?? 0,
        leafThickness: m.leafThicknessMetres ?? null,
        leafKind: m.leafKind ?? null,
        maps,
        baked: null,
        spatial: !!m.colorNode,
      };
      materials.push(props);
      return id;
    }
    function posedGeometry(object) {
      const original=object.geometry;
      if(Object.keys(original.morphAttributes).length || original.attributes.tangent)
        throw Error('A skinned donor with morphs or tangents requires a matching production transform');
      object.skeleton.update();
      const g=original.clone(),p=original.attributes.position,n=original.attributes.normal;
      const pp=g.attributes.position,nn=g.attributes.normal;
      const point=object.position.clone(),offset=point.clone(),posed=point.clone(),normal=point.clone(),expected=point.clone();
      const matrix=object.bindMatrix.clone(),combined=matrix.clone(),bone=matrix.clone();
      let maximumMotion=0,maximumPositionError=0,maximumNormalError=0;
      for(let i=0;i<p.count;i++){
        point.fromBufferAttribute(p,i);normal.fromBufferAttribute(n,i);
        object.getVertexPosition(i,posed);
        offset.copy(point).add(normal);
        object.applyBoneTransform(i,offset).sub(posed).normalize();
        pp.setXYZ(i,posed.x,posed.y,posed.z);nn.setXYZ(i,offset.x,offset.y,offset.z);
        maximumMotion=Math.max(maximumMotion,point.distanceTo(posed));
        // Independent route uses the actual float32 palette and the same
        // bind/inverse sandwich as r181's SkinningNode position and normal.
        combined.elements.fill(0);
        const indices=original.attributes.skinIndex,weights=original.attributes.skinWeight;
        for(let j=0;j<4;j++){
          const w=weights.getComponent(i,j);if(w===0)continue;
          bone.fromArray(object.skeleton.boneMatrices,16*indices.getComponent(i,j));
          for(let k=0;k<16;k++)combined.elements[k]+=w*bone.elements[k];
        }
        matrix.copy(object.bindMatrixInverse).multiply(combined).multiply(object.bindMatrix);
        maximumPositionError=Math.max(maximumPositionError,expected.copy(point).applyMatrix4(matrix).distanceTo(posed));
        maximumNormalError=Math.max(maximumNormalError,expected.copy(normal).transformDirection(matrix).distanceTo(offset));
      }
      if(![maximumMotion,maximumPositionError,maximumNormalError].every(Number.isFinite) || maximumPositionError>1e-4 || maximumNormalError>1e-4)throw Error('Pose differs from renderer palette for '+object.name);
      return {geometry:g,receipt:{name:object.name,vertices:p.count,bones:object.skeleton.bones.length,
        maximumLocalMotion:maximumMotion,maximumPalettePositionError:maximumPositionError,maximumPaletteNormalError:maximumNormalError}};
    }
    async function geometry(g) {
      if (uniqueG.has(g)) return uniqueG.get(g);
      const id = geometries.length;
      uniqueG.set(g, id);
      const attrs = {};
      for (const name of ['position', 'normal', 'uv', 'tangent', 'color', 'bend']) {
        const a = g.attributes[name];
        if (!a) continue;
        attrs[name] = {
          file: await array('geometry-' + id + '-' + name, vec(a, a.itemSize)),
          size: a.itemSize,
        };
      }
      const n = g.index?.count ?? g.attributes.position.count;
      const indices = g.index ? Uint32Array.from({ length: n }, (_, i) => g.index.getX(i)) : null;
      geometries.push({
        id,
        attrs,
        indices: indices ? await array('geometry-' + id + '-indices', indices) : null,
        count: n,
        groups: g.groups.map((x) => ({ ...x })),
        range: [g.drawRange.start, Math.min(n, g.drawRange.count)],
      });
      return id;
    }
    async function spatial(o, sm, mid, groupIndex, objectIndex) {
      const cacheFile = 'charts-' + objectIndex + '-' + groupIndex + '.json';
      if (!sm.normalNode || !sm.roughnessNode)
        throw Error('Undefined spatial material inputs ' + sm.name);
      if (o.isInstancedMesh) throw Error('Unsupported spatial instance ' + o.name);
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      const p = g.attributes.position;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      const groups = mats.length === 1 ? [{ start: 0, count: p.count, materialIndex: 0 }] : g.groups;
      const faces = Array.from({ length: 6 }, () => []);
      const ab = o.position.clone(),
        ac = o.position.clone(),
        a = o.position.clone(),
        b = o.position.clone(),
        c = o.position.clone();
      for (const group of groups.filter((x) => (x.materialIndex ?? 0) === groupIndex))
        for (let i = group.start; i < Math.min(p.count, group.start + group.count); i += 3) {
          a.fromBufferAttribute(p, i);
          b.fromBufferAttribute(p, i + 1);
          c.fromBufferAttribute(p, i + 2);
          ab.subVectors(b, a);
          ac.subVectors(c, a);
          ab.cross(ac);
          const n = [ab.x, ab.y, ab.z],
            axis = n.map(Math.abs).indexOf(Math.max(...n.map(Math.abs)));
          faces[2 * axis + (n[axis] < 0 ? 1 : 0)].push(i, i + 1, i + 2);
        }
      const records = [];
      for (const [face, inds] of faces.entries()) {
        if (!inds.length) continue;
        const proj = [0, 1, 2].filter((q) => q !== Math.floor(face / 2));
        const coord = (i, k) => p.getComponent(i, k);
        const low = [Infinity, Infinity],
          high = [-Infinity, -Infinity];
        for (const i of inds)
          for (const [j, k] of proj.entries()) {
            low[j] = Math.min(low[j], coord(i, k));
            high[j] = Math.max(high[j], coord(i, k));
          }
        const span = high.map((v, i) => v - low[i]);
        if (Math.min(...span) < 1e-7) continue;
        g.computeBoundingBox();
        const dist = g.boundingBox.distanceToPoint(a.set(-39, 4, -25));
        const density = dist < 30 ? 16 : dist < 65 ? 6 : dist < 150 ? 2 : 0.55;
        const w = Math.max(16, Math.min(1280, Math.ceil(span[0] * density))),
          h = Math.max(16, Math.min(1280, Math.ceil(span[1] * density)));
        const bUV = p.clone();
        const uv = new Float32Array(p.count * 2);
        const margin = 0.012,
          reverseU = (face % 2 === 1) !== (Math.floor(face / 2) === 1);
        for (const i of inds) {
          for (let j = 0; j < 2; j++) {
            let value = margin + ((1 - 2 * margin) * (coord(i, proj[j]) - low[j])) / span[j];
            uv[2 * i + j] = j === 0 && reverseU ? 1 - value : value;
          }
        }
        bUV.array = uv;
        bUV.itemSize = 2;
        bUV.count = p.count;
        bUV.normalized = false;
        g.setAttribute('bakeUV', bUV);
        g.setIndex(inds);
        g.clearGroups();
        g.setDrawRange(0, Infinity);
        const dummy = g.clone();
        dummy.setIndex(null);
        const dp = p.clone();
        dp.array = Float32Array.from([0, 0, 0, w / 48, 0, 0, w / 96, h / 48, 0]);
        dp.itemSize = 3;
        dp.count = 3;
        dummy.setAttribute('position', dp);
        const proxy = o.clone(false);
        proxy.geometry = dummy;
        proxy.material = sm;
        const prefix = 'bake-' + objectIndex + '-' + groupIndex + '-' + face + '-';
        const oldRender = api.renderer.render;
        api.renderer.render = function (s, ...args) {
          for (const mesh of s.children) if (mesh.geometry === dummy) mesh.geometry = g;
          return oldRender.call(this, s, ...args);
        };
        let info;
        try {
          const bs = await bakeFixtureMaterials({ children: [proxy] }, api.renderer, async (n, data) =>
            save(prefix + n, data),
          );
          info = bs.get(sm);
        } finally {
          api.renderer.render = oldRender;
          dummy.dispose();
        }
        records.push({
          material: mid,
          face,
          proj,
          low,
          span,
          margin,
          reverseU,
          baked: { ...info, surface: prefix + info.surface, normal: prefix + info.normal },
          actualDensity: [info.width / span[0], info.height / span[1]],
          faces: inds.length / 3,
        });
      }
      g.dispose();
      await save(cacheFile, new Blob([JSON.stringify({ name: o.name, material: sm.name, records })]));
      return records;
    }
    for (const root of api.scene.children) {
      if (!root.isGroup) continue;
      const selected =
        root.name === 'coastal-terrain' ||
        root.name === 'Coastal vegetation' ||
        /built environment|traffic and parked vehicles/i.test(root.name);
      const list = [];
      root.traverseVisible((object) => {
        if (!object.isMesh) return;
        // Expose the individual authored cell and its matrix range even when
        // the live renderer shares a vertex binding between several cells.
        const cells = object.userData.groundSourceCells;
        if (cells) {
          for (const cell of cells) list.push({object, cell});
        } else {
          list.push({object});
        }
      });
      if (!selected) {
        excluded.push({ root: root.name, meshes: list.length });
        continue;
      }
      let index = 0;
      for (const {object: o, cell} of list) {
        const name = cell?.name ?? o.name;
        if (
          !o.geometry.attributes.position ||
          /shadow.caster|shadow.proxy|contact.occlusion|underbody.contact/i.test(name)
        )
          continue;
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        if (ms.every((m) => !m.visible || m.isMeshBasicMaterial)) {
          excluded.push({ root: root.name, mesh: name, reason: 'invisible or unlit decal/proxy' });
          continue;
        }
        const materialIds = [];
        for (const m of ms) materialIds.push(await mat(m));
        const id = objects.length;
        const pose=o.isSkinnedMesh?posedGeometry(o):null;
        const rec = {
          id,
          root: root.name,
          name,
          stationPart: o.geometry.userData.scaffoldTriangles ? 'wood' :
            o.geometry.userData.stationSprigs ? 'leaves' : undefined,
          geometry: await geometry(pose?.geometry??o.geometry),
          skin:pose?.receipt,
          materials: materialIds,
          world: o.matrixWorld.toArray(),
          instances: null,
          tints: null,
          spatial: [],
        };
        if (o.isInstancedMesh) {
          const n = cell?.count ?? o.count;
          const start = cell?.start ?? 0;
          if (!n) continue;
          rec.instances = await array('instances-' + id, o.instanceMatrix.array.slice(start * 16, (start + n) * 16));
          if (o.instanceColor)
            rec.tints = await array('instance-tints-' + id, vec(o.instanceColor, 3).subarray(start * 3, (start + n) * 3));
        }
        for (const [j, m] of ms.entries())
          if (m.colorNode) rec.spatial.push(...(await spatial(o, m, materialIds[j], j, id)));
        objects.push(rec);
        if (++index % 50 === 0) await window.progress(root.name + ' ' + index + '/' + list.length);
      }
      await window.progress('Captured ' + root.name + ' ' + index + ' meshes');
    }
    await save(
      'donors.json',
      new Blob([
        JSON.stringify(
          { time: 42, wind: api.atmosphere.state.wind, weather, exact, provenance, objects, geometries, materials, textures, excluded, warnings },
          null,
          1,
        ),
      ]),
    );
    await window.progress(
      'Captured ' +
        objects.length +
        ' objects, ' +
        geometries.length +
        ' shared geometries, ' +
        materials.length +
        ' physical materials',
    );
  }, {weather,exact:process.env.BIOTA_DONOR_EXACT === '1'});
} finally {
  await browser.close();
}
