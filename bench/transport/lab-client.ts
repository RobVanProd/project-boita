import { Mesh, type Group, type Material, type PerspectiveCamera, type Scene } from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { availableLabVehicles, selectLabVehicle } from './lab-vehicle';
import type { ImagePipeline } from '../../src/renderer/pipeline';
import type { Atmosphere } from '../../src/atmosphere/environment';
import { buildRoadLab, LAB_VIEWS, setLabCamera, type LabView } from './lab';
import { buildTransportSurround } from './fixture';
import { exportFixture } from './export';
import { bakeFixtureMaterials } from './bake';

type Transport = {
  scene:Scene; renderer:WebGPURenderer; camera:PerspectiveCamera; atmosphere:Atmosphere; pipeline:ImagePipeline;
  field?:{bind(group:Group):void}; trafficReflections?:{setDonorSubset(group:Group|null):void;trackVehicle(root:Group):()=>void};
  stopLoop():void;
};
const state = window as unknown as {
  __BIOTA__?:{ready:boolean}; __BIOTA_TRANSPORT__?:Transport;
  __BIOTA_LAB__?:{ready:boolean;view:LabView;triangles:number;meshes:number;subjects:string[];context:string;setDeposits:(visible:boolean)=>void;setContext:(mode:'street'|'cutaway')=>void;setView:(view:LabView)=>void};
};
Object.assign(window,{__BIOTA_FIXTURE_TOOLS__:{availableLabVehicles,selectLabVehicle,buildTransportFixture:buildRoadLab,buildTransportSurround,exportFixture,bakeFixtureMaterials}});
const query = new URLSearchParams(location.search);
async function openLab() {
  while (!state.__BIOTA__?.ready) {
    if (document.getElementById('unsupported')?.hidden === false) return;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  const api = state.__BIOTA_TRANSPORT__;
  if (!api) throw Error('The roadside laboratory requires the local WebGPU renderer.');
  api.stopLoop();
  document.getElementById('show-ui')?.setAttribute('hidden','');
  const weather = api.atmosphere.state.weather;
  await selectLabVehicle(api.scene,api.renderer,query.get('labVehicle'),api.trafficReflections);
  const {group,sourceRoots,audit} = buildRoadLab(api.scene,api.camera,weather);
  const originalVisibility=sourceRoots.map(root=>root.visible);
  api.scene.add(group);
  function setContext(mode:'street'|'cutaway') {
    const isolate=mode==='cutaway';
    sourceRoots.forEach((root,i)=>{root.visible=!isolate&&originalVisibility[i];});
    for(const mesh of group.children) mesh.visible=isolate||mesh.name.startsWith('Calibration |');
    api!.trafficReflections?.setDonorSubset(isolate?group:null);
    api!.pipeline.resetHistory();
    if(state.__BIOTA_LAB__) state.__BIOTA_LAB__.context=mode;
    const url=new URL(location.href);
    url.searchParams.set('labContext',mode);
    history.replaceState(null,'',url);
  }
  const context=query.get('labContext')==='cutaway'?'cutaway':'street';
  setContext(context);
  api.field?.bind(group);
  const deposits=new Set<Material>();
  api.scene.traverse(object=>{
    if(!(object instanceof Mesh))return;
    for(const material of Array.isArray(object.material)?object.material:[object.material]) {
      if(material.name.startsWith('deposited-leaf-litter-'))deposits.add(material);
    }
  });
  function setDeposits(visible:boolean) {
    for(const material of deposits)material.visible=visible;
    api!.pipeline.resetHistory();
  }
  setDeposits(query.get('labDeposits')!=='off');
  const initial = query.get('labView') ?? 'overview';
  let active:LabView = Object.hasOwn(LAB_VIEWS,initial)?initial as LabView:'overview';
  function setView(view:LabView) {
    const canvas=document.querySelector('canvas')!;
    setLabCamera(api!.camera,view,canvas.clientWidth/canvas.clientHeight);
    api!.pipeline.resetHistory();
    active=view;
    if (state.__BIOTA_LAB__) state.__BIOTA_LAB__.view=view;
    const url=new URL(location.href);
    url.searchParams.set('labView',view);
    history.replaceState(null,'',url);
  }
  setView(active);
  if (query.get('hideLabUI')!=='1') {
    const controls=document.createElement('nav');
    controls.setAttribute('aria-label','Roadside laboratory');
    controls.style.cssText='position:fixed;left:1rem;top:1rem;display:flex;align-items:center;flex-wrap:wrap;gap:.6rem;max-width:calc(100% - 2rem);background:#10201fdd;color:white;padding:.6rem .8rem;border-radius:.5rem;font:500 14px system-ui;z-index:100';
    const title=document.createElement('strong'); title.textContent='Roadside lab · 10 m'; controls.append(title);
    function select(label:string,items:readonly string[],selected:string,change:(key:string)=>void, names:Record<string,string>={}) {
      const el=document.createElement('select'); el.setAttribute('aria-label',label);
      for(const item of items) el.add(new Option(names[item]??(item[0].toUpperCase()+item.slice(1)),item));
      el.value=selected; el.onchange=()=>change(el.value); controls.append(el);
    }
    const {city,ids:vehicles}=await availableLabVehicles(api.scene);
    if(vehicles.length>1)select('Vehicle',vehicles,query.get('labVehicle')??'original',v=>{
      const url=new URL(location.href);url.searchParams.set('labVehicle',v);location.assign(url);
    },{original:city?'City Sample · standard':'BIOTA work pickup','city-close':'City Sample · close detail',pickup:'Switchboard · pickup',sedan:'Switchboard · sedan'});
    select('Surroundings',['street','cutaway'],context,v=>setContext(v as 'street'|'cutaway'));
    select('Camera',Object.keys(LAB_VIEWS),active,v=>setView(v as LabView));
    select('Weather',['noon','sunset','overcast','wet'],weather,v=>{
      const url=new URL(location.href);url.searchParams.set('weather',v);location.assign(url);
    });
    select('Diagnostic',['image','albedo','normals','roughness','direct','indirect','visibility','reflections'],'image',v=>{
      api.pipeline.transportView=v==='image'?null:v as NonNullable<ImagePipeline['transportView']>;
      api.pipeline.resetHistory();
    });
    const label=document.createElement('label'),litter=document.createElement('input');
    litter.type='checkbox';litter.checked=query.get('labDeposits')!=='off';
    litter.onchange=()=>setDeposits(litter.checked);
    label.append(litter,' Leaf litter');controls.append(label);
    document.body.append(controls);
  }
  addEventListener('resize',()=>setView(active));
  state.__BIOTA_LAB__={context,setContext,setDeposits,ready:true,view:active,meshes:group.children.length,triangles:audit.selected.reduce((s,m)=>s+m.triangles,0),
    subjects:audit.selected.map(item=>item.name),setView};
  const draw=()=>{api.pipeline.render();requestAnimationFrame(draw);};draw();
}
if(query.get('labCapture')!=='1') void openLab().catch(reason=>{
  const message=document.createElement('p');message.textContent='Roadside lab failed: '+String(reason);
  message.style.cssText='position:fixed;top:1rem;left:1rem;background:#fff;color:#111;padding:1rem';
  document.body.append(message); console.error(reason);
});
