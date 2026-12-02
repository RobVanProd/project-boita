/** Instruments the loopback study build. The released scene and regular lab
 * have no optic overrides or wind-clock setter. Fail if their hook moves. */
export function oakOpticsPlugin() {
  function replace(source, marker, replacement) {
    if (source.split(marker).length !== 2) throw Error('Oak study hook changed: ' + marker);
    return source.replace(marker,replacement);
  }
  return {
    name:'roadside-oak-optics',enforce:'pre',
    transform(source,id) {
      if (id.endsWith('/src/main.ts')) {
        const hook='Object.assign(window,{__BIOTA_TRANSPORT__:';
        // The analytic foliage clock is isolated from traffic and exposure. A
        // fixed-pose capture writes the same instant twice to settle velocity.
        return replace(source,hook,"window.__OAK_WIND__=t=>systems.find(s=>s.group.name==='Coastal vegetation').update({...atmosphere.state,time:t});\n      "+hook);
      }
      if (!id.endsWith('/bench/transport/lab-client.ts')) return;
      const hook='  const originalVisibility=';
      source=replace(source,hook,`  let pendingOak=Promise.resolve();
      const setOak=mode=>pendingOak=pendingOak.catch(()=>{}).then(async()=>{
        const tree=mode==='scans-backlit' ? await prepareLitScan(api.scene,api.field) : await prepareOakOptics(api.scene,mode);
        if(tree)api.field?.bind(tree);
        window.__OAK_WIND__(42);window.__OAK_WIND__(42);
        api.pipeline.resetHistory();
      });
      window.__OAK_SET__=setOak;
      await setOak(query.get('oak')??'control');
`+hook);
      source=replace(source,"const context=query.get('labContext')==='cutaway'?'cutaway':'street';","const context='street';");
      const selector=/^.*select\('Surroundings'.*$/m;
      if(!selector.test(source))throw Error('Missing lab surroundings selector');
      source=source.replace(selector,`    select('Oak foliage',['control','scans','scans-backlit','geometric-normals','no-specular','no-transmission'],query.get('oak')??'control',async mode=>{
        await setOak(mode);
        const url=new URL(location.href);url.searchParams.set('oak',mode);history.replaceState(null,'',url);
      },{control:'Original foliage',scans:'Photographed blades','scans-backlit':'Photographed blades + transmitted skylight','geometric-normals':'Geometric normals','no-specular':'Specular off','no-transmission':'Transmission off'});`);
      return "import {prepareOakOptics,prepareLitScan} from '/bench/transport/oak-optics.ts';\n"+source;
    },
  };
}
