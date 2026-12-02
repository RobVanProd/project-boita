import { CanvasTexture, Color, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, NoColorSpace, type Texture } from 'three';
import { seededRandom } from '../core/random';

/** Original procedural material maps. Grain is physical-scale microdetail; wear is authored separately. */
export function surfaceTexture(kind: 'asphalt' | 'wood' | 'concrete' | 'siding' | 'metal', seed = 812): { color: Texture; roughness: Texture; bump: Texture } {
  const size = 512;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(size, size);
  const rng = seededRandom(seed);
  const palettes = { asphalt: [103, 103, 99], wood: [127, 112, 86], concrete: [166, 163, 151], siding: [218, 213, 192], metal: [116, 136, 125] };
  const base = palettes[kind];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    let d = (rng() - .5) * (kind === 'asphalt' ? 19 : kind === 'concrete' ? 11 : 6);
    if (kind === 'wood') d += Math.sin(x * .31 + Math.sin(y * .016) * 1.8) * 5 + Math.sin(x * 1.9 + Math.sin(y * .011)) * 3;
    // Board edges are geometry at 0.21m spacing. Do not add a second, conflicting painted stripe grid.
    if (kind === 'siding') d += Math.sin(x * .027 + y * .004) * 1.4;
    if (kind === 'asphalt' && rng() > .991) d += 23;
    for (let c = 0; c < 3; c++) image.data[i + c] = Math.max(0, Math.min(255, base[c] + d));
    image.data[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  if (kind === 'wood') {
    context.strokeStyle = 'rgba(55,46,31,.13)'; context.lineWidth = 1;
    for (let i = 0; i < 120; i++) {
      const x = rng() * size; context.beginPath(); context.moveTo(x, 0);
      for (let y = 0; y <= size; y += 16) context.lineTo(x + Math.sin(y * .023 + i) * 1.8, y);
      context.stroke();
    }
  }
  const roughCanvas = document.createElement('canvas'); roughCanvas.width = roughCanvas.height = size;
  const rc = roughCanvas.getContext('2d')!; rc.fillStyle = kind === 'metal' ? '#999999' : kind === 'asphalt' ? '#d0d0d0' : '#dddddd'; rc.fillRect(0, 0, size, size);
  const make = (source: HTMLCanvasElement, color: boolean) => {
    const texture = new CanvasTexture(source); texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.colorSpace = color ? SRGBColorSpace : NoColorSpace; texture.anisotropy = 8; return texture;
  };
  return { color: make(canvas, true), roughness: make(roughCanvas, false), bump: make(canvas, false) };
}

export function surfaceMaterial(kind: 'asphalt' | 'wood' | 'concrete' | 'siding' | 'metal', options: { color?: number; roughness?: number; seed?: number; bumpScale?: number } = {}): MeshStandardMaterial {
  const maps = surfaceTexture(kind, options.seed);
  const material = new MeshStandardMaterial({ color: options.color ?? 0xffffff, map: maps.color, bumpMap: maps.bump, bumpScale: options.bumpScale ?? (kind === 'wood' ? .022 : .009), roughnessMap: maps.roughness, roughness: options.roughness ?? .92, metalness: kind === 'metal' ? .55 : 0 });
  material.name = `original-${kind}`;
  material.userData.provenance = 'Original deterministic procedural texture; no photographic or game assets.';
  return material;
}

export function signTexture(title: string, subtitle: string, background = '#e7e0c8', foreground = '#264c49', ratio = 4): CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = Math.round(1024 / ratio);
  const c = canvas.getContext('2d')!;
  c.fillStyle = background; c.fillRect(0, 0, canvas.width, canvas.height);
  c.strokeStyle = foreground; c.lineWidth = 4; c.strokeRect(11, 11, canvas.width - 22, canvas.height - 22);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = foreground;
  c.font = `600 ${Math.round(canvas.height * .33)}px Georgia, serif`; c.fillText(title, 512, canvas.height * .40, 938);
  c.font = `500 ${Math.round(canvas.height * .13)}px Arial, sans-serif`; c.fillText(subtitle, 512, canvas.height * .76, 920);
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.anisotropy = 8; return texture;
}

export function tintMaterial(material: MeshStandardMaterial, color: number): MeshStandardMaterial {
  const clone = material.clone(); clone.color = new Color(color); return clone;
}

/** Worn line paint at close road scale. The missing pigment reveals the actual asphalt below. */
export function roadPaintTexture(seed:number): CanvasTexture {
  const canvas=document.createElement('canvas');
  canvas.width=48;canvas.height=1024;
  const ctx=canvas.getContext('2d')!,rng=seededRandom(seed);
  const pixels=ctx.createImageData(canvas.width,canvas.height);
  for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
    const index=(y*canvas.width+x)*4;
    const edge=Math.min(x,canvas.width-1-x);
    const aggregate=rng();
    const worn=.5+.25*Math.cos(2*Math.PI*y/256)+.25*Math.cos(2*Math.PI*y/512+.8);
    const ragged=edge<1+1.8*worn+2.4*rng();
    const shade=196+Math.round(54*aggregate);
    pixels.data.set([shade,shade,shade,ragged||aggregate<.025+.06*worn?0:255],index);
  }
  ctx.putImageData(pixels,0,0);
  // Broken, narrow scuffs follow the direction of travel.
  ctx.globalCompositeOperation='destination-out';
  for(let i=0;i<68;i++){
    const x=rng()*canvas.width,y=rng()*canvas.height;
    ctx.fillStyle=`rgba(0,0,0,${.35+rng()*.5})`;
    ctx.beginPath();ctx.ellipse(x,y,.35+1.7*rng(),1.2+5.6*rng(),(rng()-.5)*.6,0,Math.PI*2);ctx.fill();
  }
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;map.wrapT=RepeatWrapping;map.anisotropy=8;
  return map;
}

/** A building-sized wash of algae at splash height and narrow tracks below eaves and fixings. */
export function sidingExposure(seed:number): CanvasTexture {
  const canvas=document.createElement('canvas');
  canvas.width=768;canvas.height=256;
  const ctx=canvas.getContext('2d')!,rng=seededRandom(seed);
  const pixels=ctx.createImageData(canvas.width,canvas.height);
  let stain=0;
  for(let x=0;x<canvas.width;x++){
    stain=.85*stain+.15*rng();
    const threshold=.08+.04*Math.sin(x*.022)+.035*Math.sin(x*.072)+stain*.07;
    for(let y=0;y<canvas.height;y++){
      const i=(y*canvas.width+x)*4, height=1-y/(canvas.height-1);
      const splash=Math.exp(-height/threshold);
      const weathered=8*Math.sin(x*.009+.7)*splash+4*Math.sin(y*.14+x*.013)*splash+3*(rng()-.5);
      pixels.data.set([223-69*splash+weathered,217-60*splash+weathered,197-59*splash+weathered,255],i);
    }
  }
  ctx.putImageData(pixels,0,0);
  for(let j=0;j<95;j++){
    const x=rng()*canvas.width, y=rng()<.5?0:rng()*canvas.height;
    const length=4+rng()*40;
    const fade=ctx.createLinearGradient(0,y,0,y+length);
    fade.addColorStop(0,'rgba(101,77,48,.17)');fade.addColorStop(1,'rgba(114,97,65,0)');
    ctx.fillStyle=fade;ctx.fillRect(x,y,.6+rng()*1.8,length);
  }
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;map.anisotropy=8;
  return map;
}

/** Individual sheets vary in finish, with salt bleaching, replacement panels and rusty fastener runs. */
export function standingSeamFinish(widthMetres:number,seed:number): CanvasTexture {
  const canvas=document.createElement('canvas');
  canvas.width=768;canvas.height=256;
  const ctx=canvas.getContext('2d')!,rng=seededRandom(seed);
  const image=ctx.createImageData(canvas.width,canvas.height);
  const panels=Array.from({length:Math.ceil(widthMetres/.53)+1},()=>({tone:rng()*.13-.065,stain:rng()**3}));
  const replacement=4+Math.floor(rng()*(panels.length-9));
  for(let x=0;x<canvas.width;x++){
    const sheet=x/(canvas.width-1)*widthMetres/.53, index=Math.floor(sheet),f=sheet-index, panel=panels[index];
    const streak=(.17+.83*panel.stain)*Math.exp(-(((f-.16)/.11)**2));
    for(let y=0;y<canvas.height;y++){
      const slope=y/canvas.height;
      const oxidation=streak*(.18+.82*slope)*(.74+.25*Math.sin(y*.031+index*1.7));
      const bloom=(.5+.5*Math.sin(x*.016+Math.sin(y*.019)))*(.18+.75*slope);
      const tone=.97+panel.tone+.04*Math.sin(x*.13)-oxidation*.21+bloom*.04+(rng()-.5)*.033;
      const a=(y*canvas.width+x)*4;
      const base=index===replacement?[181,182,169]:[161,172,160];
      image.data.set([base[0]*tone+oxidation*6,base[1]*tone-oxidation*8,base[2]*tone-oxidation*12,255],a);
    }
  }
  ctx.putImageData(image,0,0);
  const map=new CanvasTexture(canvas);map.colorSpace=SRGBColorSpace;map.anisotropy=8;
  return map;
}
