import path from 'node:path';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { build } from 'vite';
const root = path.resolve(process.argv[2] ?? '.'),
  out = path.resolve(process.argv[3] ?? 'dist/oak-study');
const base = process.argv[4] ?? '/oak-study/';
if (!['/oak-study/', '/oak-scaffold/', '/oak-released/'].includes(base)) throw Error('Unknown oak review path');
// The published first specimen gives the same 14.113426842226772 m above-root
// extent for all three native cameras. Keep that lens and eye after remodeling.
const lockedHeight = base === '/oak-released/' ? ', 14.113426842226772, true' : base === '/oak-scaffold/' ? ', 14.113426842226772' : '';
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
        if (!id.endsWith('/src/main.ts')) return;
        if (src.split(marker).length !== 2) throw Error('Native transport hook moved');
        return (
          "import {installOakStudy} from '/bench/transport/oak-study.ts';\n" +
          (base==='/oak-scaffold/' ? "import {stationSprigGuides} from '/src/vegetation/station-oak-foliage.ts';window.__OAK_GUIDES__=stationSprigGuides;\n" : "") +
          src.replace(
            marker,
            `window.__OAK_CLOCK__=t=>systems.find(s=>s.group.name==='Coastal vegetation').update({...atmosphere.state,time:t});
    window.__OAK_OPEN__=()=>installOakStudy(window.__BIOTA_TRANSPORT__,window.__OAK_CLOCK__${lockedHeight});
    ` + marker,
          )
        );
      },
    },
  ],
});

await copyFile(new URL('./oak-viewer.mjs', import.meta.url), path.join(out, 'oak-viewer.mjs'));
const html = await readFile(path.join(out, 'index.html'), 'utf8');
await writeFile(
  path.join(out, 'inspect.html'),
  html.replace('</head>', '<script type="module" src="./oak-viewer.mjs"></script></head>'),
);
