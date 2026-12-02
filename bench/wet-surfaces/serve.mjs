import path from 'node:path';
import { build, preview } from 'vite';
const outDir = path.resolve(process.argv[2] ?? 'bench/results/wet-surfaces/study');
const port = Number(process.argv[3] ?? 5384);
const module = '/bench/wet-surfaces/controls';
function replace(source, before, after) {
    if (!source.includes(before))
        throw Error('Wet study hook changed: ' + before);
    return source.replace(before, after);
}
const plugin = { name: 'wet-surface-measurement', enforce: 'pre', transform(source, id) {
        if (id.endsWith('/world/ground-materials.ts')) {
            source = replace(source, "const yard=use==='yard';", "wetness=wetness.mul(gates.asphalt); const yard=use==='yard';");
            source = replace(source, 'mat.name=({lane:', "mark(mat,1,film); mat.name=({lane:");
            source = replace(source, 'const normal=scanNormal(response);', "mark(mat,6,film); const normal=scanNormal(response);");
            return "import {gates,mark} from '" + module + "';\n" + source;
        }
        if (id.endsWith('/world/terrain.ts')) {
            if (process.argv.includes('--legacy-land')) {
                source = replace(source, 'grainWetness.mul(mix(float(.19),float(.035),biome))', 'grainWetness.mul(.19)');
                source = replace(source, 'const wetRough=mix(float(.26),dampLandRough,biome);', 'const wetRough=float(.26);');
            }
            source = replace(source, 'wetness.mul(float(.52)', 'wetness.mul(mix(gates.vegetation,gates.soil,soilFraction)).mul(float(.52)');
            source = replace(source, '  // Each tile keeps', "  mark(material,3,grainWetness,soilFraction);\n  // Each tile keeps");
            return "import {gates,mark} from '" + module + "';\n" + source;
        }
        if (id.endsWith('/renderer/transport-channels.ts')) {
            return "import {maskFor,masks} from '" + module + "';\n" + replace(source, 'pbrCoverage.assign(1);', 'pbrCoverage.assign(1); masks.assign(maskFor(source));');
        }
        if (id.endsWith('/renderer/transport-inspection.ts')) {
            source = replace(source, "'coverage','beauty-opaque']", "'coverage','beauty-opaque','wet-masks']");
            return "import {masks} from '" + module + "';\n" + replace(source, "'beauty-opaque':output,albedo:", "'beauty-opaque':output,'wet-masks':masks,albedo:");
        }
        if (id.endsWith('/src/main.ts')) {
            source = replace(source, 'captureCompositeLinear:()=>', `setStudyMoisture:(wet:number,off:string)=>{
      for(const [name,gate] of Object.entries(gates))gate.value=name===off?0:1;
      atmosphere.state.wetness=wet;
      systems.forEach(s=>s.update(atmosphere.state));
      pipeline.resetHistory();
    },captureCompositeLinear:()=>`);
            return "import {gates} from '" + module + "';\n" + source;
        }
    } };
await build({ plugins: [plugin], build: { outDir, emptyOutDir: false } });
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port, strictPort: true } });
server.printUrls();
