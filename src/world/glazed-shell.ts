import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial } from 'three';

export type WindowRow = { bottom:number; top:number; centers:number[]; width:number };
type Panel = { positions:number[]; texCoords:number[]; indices:number[] };

/** Build four exterior walls from adjoining masonry and glazed panels. The windows replace the wall area. */
export function addGlazedShell(group:Group,width:number,depth:number,bottom:number,top:number,
  wall:MeshStandardMaterial,glass:MeshStandardMaterial,front:WindowRow[],side:WindowRow[]=[],back=front) {
  const panels:Panel[]=[{positions:[],texCoords:[],indices:[]},{positions:[],texCoords:[],indices:[]}];
  function face(axis:'x'|'z',sign:number,rows:WindowRow[]) {
    const half=(axis==='z'?width:depth)/2,offset=sign*(axis==='z'?depth:width)/2;
    function rectangle(a:number,b:number,low:number,high:number,glazed=false) {
      if(b-a<1e-6||high-low<1e-6)return;
      const p=panels[glazed?1:0],k=p.positions.length/3;
      for(const [along,y] of [[a,low],[b,low],[b,high],[a,high]]){
        if(axis==='z')p.positions.push(along,y,offset);else p.positions.push(offset,y,along);
        p.texCoords.push((along+half)/(2*half),(y-bottom)/(top-bottom));
      }
      if((axis==='z')===(sign>0))p.indices.push(k,k+1,k+2,k,k+2,k+3);
      else p.indices.push(k,k+2,k+1,k,k+3,k+2);
    }
    let floor=bottom;
    for(const row of rows){
      const low=Math.max(bottom,row.bottom),high=Math.min(top,row.top);
      if(high<=low)continue;
      rectangle(-half,half,floor,low);
      let cursor=-half;
      for(const center of row.centers){
        const a=Math.max(-half,center-row.width/2),b=Math.min(half,center+row.width/2);
        if(b<=a)continue;
        rectangle(cursor,a,low,high);rectangle(a,b,low,high,true);cursor=b;
      }
      rectangle(cursor,half,low,high);floor=high;
    }
    rectangle(-half,half,floor,top);
  }
  face('z',1,front);face('z',-1,back);face('x',-1,side);face('x',1,side);
  for(const [i,p] of panels.entries()){
    if(!p.indices.length)continue;
    const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(p.positions,3));
    g.setAttribute('uv',new Float32BufferAttribute(p.texCoords,2));g.setIndex(p.indices);g.computeVertexNormals();
    const mesh=new Mesh(g,i===0?wall:glass);mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  }
}
