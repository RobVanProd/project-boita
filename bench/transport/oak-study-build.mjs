import path from 'node:path';
import { readFileSync } from 'node:fs';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { build } from 'vite';
const root = path.resolve(process.argv[2] ?? '.'),
  out = path.resolve(process.argv[3] ?? 'dist/oak-study');
const base = process.argv[4] ?? '/oak-study/';
const receiverOverlay=process.env.BIOTA_OAK_RECEIVER_OVERLAY;
if(receiverOverlay && base!=='/oak-field-street/')throw Error('Receiver overlay requires the street study entry');
const linearTemporal = process.env.BIOTA_OAK_LINEAR_TAA === '1';
let amendedTemporal = false;
const stockVisibility = process.env.BIOTA_OAK_STOCK_VISIBILITY === '1';
let amendedVisibility = false;
const edgeControl=process.env.BIOTA_OAK_STABLE_EDGE==='1';
let amendedEdge=false;
const motionControl = process.env.BIOTA_OAK_PREVIOUS_FLOW === '1';
let amendedVelocity = false;
if ([edgeControl, stockVisibility, motionControl].filter(Boolean).length > 1)
  throw Error('Choose one visibility control');
if (!['/oak-study/', '/oak-scaffold/', '/oak-released/', '/oak-street/', '/oak-field-street/'].includes(base)) throw Error('Unknown oak review path');
// The published first specimen gives the same 14.113426842226772 m above-root
// extent for all three native cameras. Keep that lens and eye after remodeling.
const lockedHeight = ['/oak-released/','/oak-field-street/'].includes(base) ? ', 14.113426842226772, true' : base === '/oak-scaffold/' ? ', 14.113426842226772' : '';
const marker = 'Object.assign(window,{__BIOTA_TRANSPORT__:';
await build({
  root,
  base,
  publicDir: false,
  build: { outDir: out, emptyOutDir: false },
  plugins: [
    {
      name: 'oak-study',
      enforce: 'pre',
      transform(src, id) {
        const sourcePath = id.replaceAll('\\', '/');
        if(receiverOverlay && sourcePath.endsWith('/bench/transport/oak-atlas-control.ts'))
          return readFileSync(receiverOverlay,'utf8');
        if (motionControl && sourcePath.endsWith('/src/renderer/pipeline.ts')) {
          const hook = 'validateTemporalVisibility(temporal,this.camera);';
          if (src.split(hook).length !== 2) throw Error('Missing previous-motion attachment site');
          amendedVelocity = true;
          return src.replace(hook, "validateTemporalVisibility(temporal,this.camera,scenePass.getPreviousTextureNode('velocity'));");
        }
        if (motionControl && sourcePath.endsWith('/src/renderer/temporal-visibility.ts')) {
          const signature = 'camera: PerspectiveCamera)';
          const hook = 'return occluded.select(pass.beautyNode.sample(at), filtered);';
          if ([signature,hook].some(marker => src.split(marker).length !== 2)) throw Error('Missing previous-motion resolve');
          amendedVisibility = true;
          return src.replace(signature,'camera: PerspectiveCamera, previousMotion: TextureNode)')
            .replace(hook,`// Both frames express unjittered motion in NDC. At a static
              // cutout, jitter can change the visible depth without moving either surface.
              // Compare the preceding foreground flow with the newly revealed background.
              const oldPixel = oldUV.div(pass._invSize).floor().clamp(vec2(0), vec2(1).div(pass._invSize).sub(1));
              const foregroundFlow = previousMotion.load(oldPixel).xy.mul(vec2(.5,-.5));
              const backgroundFlow = at.sub(oldUV);
              const separated = length(foregroundFlow.sub(backgroundFlow).div(pass._invSize)).greaterThan(.75);
              return occluded.and(separated).select(pass.beautyNode.sample(at), filtered);`);
        }
        if(edgeControl && id.replaceAll('\\','/').endsWith('/src/renderer/temporal-visibility.ts')){
          const hook='return occluded.select(pass.beautyNode.sample(at), filtered);';
          if(src.split(hook).length!==2)throw Error('Oak depth-control hook moved');
          amendedEdge=true;
          return "import {stableSubpixelEdge} from '/bench/transport/oak-history-visibility.ts';\n"+src.replace(hook,
            'return stableSubpixelEdge({depth:pass.depthNode,velocity:pass.velocityNode,inverseProjection:pass._cameraProjectionMatrixInverse,previousView:previousViewFromCurrent,previousProjection,invSize:pass._invSize,at,oldZ:previousZ,disoccluded:occluded,filtered,current:pass.beautyNode.sample(at)});');
        }
        if(stockVisibility && id.replaceAll('\\','/').endsWith('/src/renderer/pipeline.ts')) {
          const hook='validateTemporalVisibility(temporal,this.camera);';
          if(src.split(hook).length!==2)throw Error('Temporal visibility hook moved');
          amendedVisibility=true;
          return src.replace(hook,'');
        }
        if(linearTemporal && id.replaceAll('\\','/').endsWith('/three/examples/jsm/tsl/display/TRAANode.js')) {
          const lines=[
            'currentWeight.mulAssign( float( 1.0 ).div( luminanceCurrent.add( 1 ) ) );',
            'historyWeight.mulAssign( float( 1.0 ).div( luminanceHistory.add( 1 ) ) );',
          ];
          if(!lines.every(line=>src.split(line).length===2))throw Error('Pinned luminance-weight control moved');
          amendedTemporal=true;
          return lines.reduce((code,line)=>code.replace(line,''),src);
        }
        if (!id.endsWith('/src/main.ts')) return;
        if (src.split(marker).length !== 2) throw Error('Native transport hook moved');
        return (
          "import {installOakStudy} from '/bench/transport/oak-study.ts';\n" +
          "import {bakeFixtureMaterials} from '/bench/transport/bake.ts';window.__BIOTA_FIXTURE_TOOLS__={bakeFixtureMaterials};\n" +
          (base==='/oak-scaffold/' ? "import {stationSprigGuides} from '/src/vegetation/station-oak-foliage.ts';window.__OAK_GUIDES__=stationSprigGuides;\n" : "") +
          src.replace(
            marker,
            `window.__OAK_CLOCK__=t=>systems.find(s=>s.group.name==='Coastal vegetation').update({...atmosphere.state,time:t});
    window.__OAK_OPEN__=()=>installOakStudy(window.__BIOTA_TRANSPORT__,window.__OAK_CLOCK__${lockedHeight});
    ` + marker,
          )
        );
      },
      generateBundle(){if(linearTemporal&&!amendedTemporal)throw Error('Temporal control did not reach the actual renderer');},
    },
  ],
});

await copyFile(new URL('./oak-viewer.mjs', import.meta.url), path.join(out, 'oak-viewer.mjs'));
const html = await readFile(path.join(out, 'index.html'), 'utf8');
await writeFile(
  path.join(out, 'inspect.html'),
  html.replace('</head>', '<script type="module" src="./oak-viewer.mjs"></script></head>'),
);

if(stockVisibility && !amendedVisibility)throw Error('Missing stock visibility control');

if(edgeControl&&!amendedEdge)throw Error('Missing stable-edge temporal study');

if (motionControl && !(amendedVisibility && amendedVelocity)) throw Error('Missing previous-motion experiment');
