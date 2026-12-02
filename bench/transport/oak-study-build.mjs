import path from 'node:path';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { build } from 'vite';
const root = path.resolve(process.argv[2] ?? '.'),
  out = path.resolve(process.argv[3] ?? 'dist/oak-study');
const marker = 'Object.assign(window,{__BIOTA_TRANSPORT__:';
await build({
  root,
  base: '/oak-study/',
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
          src.replace(
            marker,
            `window.__OAK_CLOCK__=t=>systems.find(s=>s.group.name==='Coastal vegetation').update({...atmosphere.state,time:t});
    window.__OAK_OPEN__=()=>installOakStudy(window.__BIOTA_TRANSPORT__,window.__OAK_CLOCK__);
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
