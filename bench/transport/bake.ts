import { BufferGeometry, Color, Float32BufferAttribute, FrontSide, Group, HalfFloatType, Material, Mesh, OrthographicCamera, RenderTarget, Scene, Vector3 } from 'three';
import { MeshBasicNodeMaterial, type Node, type WebGPURenderer } from 'three/webgpu';
import { attribute, vec4 } from 'three/tsl';

export interface SurfaceBake {
  width:number; height:number; surface:string; normal:string;
  topDown:true; uvOrigin:'bottom-left'; halfFloatLittleEndian:true;
  texelsPerMetre:number; gutterTexels:number; triangles:number;
}
type Source=Material & {colorNode:Node;roughnessNode:Node;normalNode:Node};
type Save=(filename:string,bytes:Blob|ArrayBuffer)=>Promise<void>;
interface Chart {
  geo:BufferGeometry; first:number; order:number[]; length:number; altitude:number; projection:number;
  left:number; top:number; width:number; height:number;
}
const GUTTER=3, RESOLUTION=48;
const align=(value:number,multiple:number)=>Math.ceil(value/multiple)*multiple;

function atlas(meshes:Mesh[]) {
  const charts:Chart[]=[];
  for(const mesh of meshes){
    const geo=mesh.geometry,pos=geo.getAttribute('position');
    if(geo.index||pos.count%3)throw Error('Fixture bake expects unindexed triangles in world space.');
    geo.setAttribute('bakeUV',new Float32BufferAttribute(new Float32Array(pos.count*2),2));
    for(let first=0;first<pos.count;first+=3){
      const v=[0,1,2].map(i=>new Vector3().fromBufferAttribute(pos,first+i));
      const lengths=v.map((a,i)=>a.distanceTo(v[(i+1)%3]));
      const i=lengths.indexOf(Math.max(...lengths)),order=[i,(i+1)%3,(i+2)%3];
      const edge=v[order[1]].clone().sub(v[i]),other=v[order[2]].clone().sub(v[i]);
      const length=edge.length();
      if(length<1e-9)continue;
      const altitude=edge.clone().cross(other).length()/length;
      if(altitude<1e-8)continue; // Zero-area clipped edges have no raster footprint in either renderer.
      charts.push({geo,first,order,length,altitude,projection:edge.dot(other)/(length*length),left:0,top:0,width:0,height:0});
    }
  }
  if(!charts.length)throw Error('Cannot bake an empty or fully degenerate material.');
  let density=RESOLUTION;
  // Per-triangle charts preserve intersections, very thin bevels, side faces
  // and discontinuous source UVs without reprojection overlaps.
  for(;;){
    for(const c of charts){
      c.width=Math.max(6,Math.ceil(c.length*density))+2*GUTTER;
      c.height=Math.max(6,Math.ceil(c.altitude*density))+2*GUTTER;
    }
    charts.sort((a,b)=>b.height-a.height||b.width-a.width);
    const total=charts.reduce((n,c)=>n+c.width*c.height,0);
    const width=align(Math.max(...charts.map(c=>c.width),Math.ceil(Math.sqrt(total))),32);
    let x=0,y=0,shelf=0;
    for(const c of charts){
      if(x+c.width>width){y+=shelf;shelf=0;x=0;}
      c.left=x;c.top=y;x+=c.width;shelf=Math.max(shelf,c.height);
    }
    const height=align(y+shelf,8);
    if(width>3072||height>3072){density*=.75;if(density<8)throw Error('Fixture material exceeds the bake resource budget.');continue;}
    for(const c of charts){
      const uv=c.geo.getAttribute('bakeUV'), span=c.width-2*GUTTER, h=c.height-2*GUTTER;
      const l=c.left+GUTTER, bottom=c.top+c.height-GUTTER;
      const pixels=[[l,bottom],[l+span,bottom],[l+span*c.projection,bottom-h]];
      for(let i=0;i<3;i++)uv.setXY(c.first+c.order[i],pixels[i][0]/width,1-pixels[i][1]/height);
    }
    return {charts,width,height,density};
  }
}

/** Pad each chart from its own covered pixels. Keep original raster coverage in normal alpha. */
function pad(charts:Chart[],width:number,surface:Uint16Array,normal:Uint16Array) {
  for(const c of charts){
    const rows:{y:number;first:number;last:number}[]=[];
    for(let y=c.top;y<c.top+c.height;y++){
      let first=-1,last=-1;
      for(let x=c.left;x<c.left+c.width;x++){
        if(normal[(y*width+x)*4+3]){if(first<0)first=x;last=x;}
      }
      if(first>=0)rows.push({y,first,last});
    }
    if(!rows.length)throw Error('A nondegenerate chart received zero material samples.');
    let ri=0;
    for(let y=c.top;y<c.top+c.height;y++){
      while(ri+1<rows.length&&Math.abs(rows[ri+1].y-y)<Math.abs(rows[ri].y-y))ri++;
      const row=rows[ri];
      for(let x=c.left;x<c.left+c.width;x++){
        const dst=(y*width+x)*4;
        if(normal[dst+3])continue;
        const src=(row.y*width+Math.max(row.first,Math.min(row.last,x)))*4;
        for(let k=0;k<4;k++)surface[dst+k]=surface[src+k];
        for(let k=0;k<3;k++)normal[dst+k]=normal[src+k];
      }
    }
  }
}

export async function bakeFixtureMaterials(group:Group,renderer:WebGPURenderer,save:Save):Promise<Map<Material,SurfaceBake>>{
  const groups=new Map<Source,Mesh[]>(), result=new Map<Material,SurfaceBake>();
  for(const mesh of group.children){
    if(!(mesh instanceof Mesh)||Array.isArray(mesh.material))continue;
    const source=mesh.material as Source;
    if(!source.colorNode)continue;
    if(!source.normalNode||!source.roughnessNode)throw Error('Fixture has an unsupported response graph: '+source.name);
    if(!groups.has(source))groups.set(source,[]);
    groups.get(source)!.push(mesh);
  }
  const camera=new OrthographicCamera(-1,1,1,-1,.01,1000);
  // Identity camera makes the production view-space shading normal a signed world-space normal.
  camera.updateMatrixWorld(true);
  const previousTarget=renderer.getRenderTarget(),previousMrt=renderer.getMRT();
  const clear=renderer.getClearColor(Object.assign(new Color(),{a:1})),alpha=renderer.getClearAlpha(),auto=renderer.autoClear;
  try{
    renderer.autoClear=true;renderer.setMRT(null);renderer.setClearColor(0,0);
    for(const [source,meshes] of groups){
      const {charts,width,height,density}=atlas(meshes);
      const scene=new Scene(), target=new RenderTarget(width,height,{type:HalfFloatType,depthBuffer:false,stencilBuffer:false});
      async function pass(output:Node) {
        const mat=new MeshBasicNodeMaterial({toneMapped:false,depthTest:false,depthWrite:false,side:FrontSide});
        // Override only clip position. positionWorld, the production source UV,
        // colour and geometric normal still interpolate from the original fixture vertices.
        mat.vertexNode=vec4(attribute('bakeUV','vec2').mul(2).sub(1),.5,1);
        mat.fragmentNode=output;
        for(const mesh of meshes){const proxy=new Mesh(mesh.geometry,mat);proxy.frustumCulled=false;scene.add(proxy);}
        try{
          renderer.setRenderTarget(target);renderer.render(scene,camera);
          const data=await renderer.readRenderTargetPixelsAsync(target,0,0,width,height);
          if(!(data instanceof Uint16Array)||data.length!==width*height*4)throw Error('Unexpected RGBA16F atlas format/stride.');
          return data;
        } finally {scene.clear();mat.dispose();}
      }
      try{
        const surface=await pass(vec4(source.colorNode,source.roughnessNode));
        const normal=await pass(vec4(source.normalNode,1));
        pad(charts,width,surface,normal);
        const name='surface-bake-'+result.size;
        const record:SurfaceBake={width,height,surface:name+'-material.rgba16f',normal:name+'-normal.rgba16f',
          topDown:true,uvOrigin:'bottom-left',halfFloatLittleEndian:true,texelsPerMetre:density,gutterTexels:GUTTER,triangles:charts.length};
        await save(record.surface,new Blob([new Uint16Array(surface).buffer]));
        await save(record.normal,new Blob([new Uint16Array(normal).buffer]));
        result.set(source,record);
      } finally {renderer.setRenderTarget(previousTarget);target.dispose();}
    }
  } finally {
    renderer.setRenderTarget(previousTarget);renderer.setMRT(previousMrt);
    renderer.setClearColor(clear,alpha);renderer.autoClear=auto;
  }
  return result;
}
