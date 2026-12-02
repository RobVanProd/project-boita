/** Fixed exposure and camera across the four actual vehicle substitutions. */
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
const [base,output,...weathers]=process.argv.slice(2);
if(!output||!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Expected local lab URL and output path');
const browser=await chromium.launch({channel:'chrome',headless:true});
try {
  for(const weather of weathers.length ? weathers : ['noon','sunset','overcast','wet']) {
    const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    const u=new URL(base);u.search=new URLSearchParams({labCapture:'1',labView:'pickup',weather});
    await page.goto(u.href);
    await page.waitForFunction(()=>window.__BIOTA__?.ready||document.querySelector('#unsupported')?.hidden===false,null,{timeout:180000});
    await page.evaluate(()=>{
      window.__BIOTA_TRANSPORT__.stopLoop();
      window.__BIOTA__.setTime(42);
      document.getElementById('show-ui').hidden=true;
    });
    const fleet=await page.evaluate(()=>window.__BIOTA_FIXTURE_TOOLS__.availableLabVehicles(window.__BIOTA_TRANSPORT__.scene));
    for(const id of fleet.ids) {
      const result=await page.evaluate(async({weather,id})=>{
        const api=window.__BIOTA_TRANSPORT__,tools=window.__BIOTA_FIXTURE_TOOLS__;
        if(api.atmosphere.state.weather!==weather)throw Error('Weather initialization failed');
        if(window.labPrevious){
          api.trafficReflections?.setDonorSubset(null);
          const {group,sourceRoots,visibility}=window.labPrevious;
          api.scene.remove(group);
          sourceRoots.forEach((root,i)=>{root.visible=visibility[i];});
          group.children.forEach(mesh=>mesh.geometry.dispose());
        }
        await tools.selectLabVehicle(api.scene,api.renderer,id,api.trafficReflections);
        const {group,sourceRoots,audit}=tools.buildTransportFixture(api.scene,api.camera,weather,{authoredTangents:true});
        const visibility=sourceRoots.map(r=>r.visible);
        sourceRoots.forEach(root=>{root.visible=false;});
        api.scene.add(group);api.field?.bind(group);api.trafficReflections?.setDonorSubset(group);
        api.pipeline.resetHistory();
        for(let i=0;i<32;i++){await new Promise(requestAnimationFrame);api.pipeline.render();}
        window.labPrevious={group,sourceRoots,visibility};
        return {weather,vehicle:id,meshes:group.children.length,triangles:audit.selected.reduce((s,m)=>s+m.triangles,0),camera:api.camera.matrixWorld.toArray(),projection:api.camera.projectionMatrix.toArray(),bundle:document.querySelector('script[src]').src};
      },{weather,id});
      if(errors.length||await page.locator('#unsupported').isVisible())throw Error(errors.join('\n')||await page.locator('#unsupported').innerText());
      const dir=path.join(output,weather,id);await mkdir(dir,{recursive:true});
      await page.screenshot({path:path.join(dir,'pickup.jpg'),quality:92});
      await writeFile(path.join(dir,'audit.json'),JSON.stringify({...result,originalVehicle:fleet.city?'city-04':'coastal-work-pickup'},null,2));
      console.log(weather,id,result.triangles);
    }
    await page.close();
  }
}finally{await browser.close();}
