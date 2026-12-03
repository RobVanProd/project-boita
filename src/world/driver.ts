import { addDriverHair, addBeardShadow } from './driver-hair';
import { scannedDriverHead } from './driver-scan';
import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, RepeatWrapping, SphereGeometry, SRGBColorSpace, Vector3 } from 'three';
import { seededRandom } from '../core/random';
import { rod } from './geometry';
import { fabricMesh, garmentSurface } from './work-shirt';

function croppedHair() {
  const c=document.createElement('canvas');c.width=512;c.height=256;
  const ctx=c.getContext('2d')!,rng=seededRandom(902);
  ctx.fillStyle='#c6b8a0';ctx.fillRect(0,0,c.width,c.height);
  // Close-cut locks follow the scalp down to the nape; slight color variation
  // retains their grain in the deeply shaded cabin.
  for(let i=0;i<12500;i++){
    const x=rng()*c.width,y=rng()*c.height,length=2+rng()*13,flow=Math.sin(x*Math.PI*2/512)*2.8;
    const light=rng()>.47;
    ctx.strokeStyle=light?'rgba(252,234,202,.48)':'rgba(54,43,33,.51)';
    ctx.lineWidth=.45+rng()*.7;ctx.beginPath();ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x+flow*.3,y+length*.36,x+flow+1.4*(rng()-.5),y+length);ctx.stroke();
  }
  const t=new CanvasTexture(c);t.colorSpace=SRGBColorSpace;t.wrapS=RepeatWrapping;t.anisotropy=8;
  return t;
}

export function dressDriver(driver:Group,skin:MeshStandardMaterial) {
  const accent=new MeshStandardMaterial({color:0x856b53,roughness:.78});
  accent.name='driver-ear-and-brow';
  const head=new Group();head.position.set(0,1.058,.39);driver.add(head);
  function ellipsoid(parent:Group,position:number[],scale:number[],material:MeshStandardMaterial){
    const mesh=new Mesh(new SphereGeometry(1,22,16),material);
    mesh.position.set(position[0],position[1],position[2]);mesh.scale.set(scale[0],scale[1],scale[2]);
    mesh.castShadow=mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  const scanned=scannedDriverHead('crewneck');
  if(scanned){
    addBeardShadow(scanned);scanned.castShadow=scanned.receiveShadow=true;head.add(scanned);
    const lenses=new MeshStandardMaterial({color:0x302a20,roughness:.24,metalness:.04,
      transparent:true,opacity:.77,depthWrite:false,side:DoubleSide});
    lenses.name='driver-tinted-lenses';
    const frames=new MeshStandardMaterial({color:0x322c26,roughness:.42});
    frames.name='driver-acetate-frame';
    for(const side of [-1,1]){
      // Shallow curved, acetate-framed lenses taper towards the cheek and sweep back at the temple.
      const outline=[[-.027,.011],[-.019,.013],[.013,.014],[.027,.012],[.030,.008],[.024,-.008],
        [.019,-.012],[.011,-.014],[-.013,-.015],[-.022,-.011],[-.027,-.003]];
      const loop=outline.map(([x,y])=>new Vector3(side*(.036+x),.006+y,.102-.15*x-3*x*x));
      const positions=[side*.036,.006,.1035],triangles:number[]=[];
      for(let i=0;i<loop.length;i++){
        const next=(i+1)%loop.length;
        positions.push(...loop[i].toArray());triangles.push(0,1+i,1+next);
        rod(head,loop[i],loop[next],i<4?.0018:.0011,frames,i<4?.0018:.0011,8);
      }
      const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
      geometry.setIndex(triangles);geometry.computeVertexNormals();fabricMesh(head,geometry,lenses);
      rod(head,new Vector3(side*.062,.016,.094),new Vector3(side*.078,.011,.020),.0022,frames,.0018,7);
    }
    rod(head,new Vector3(-.010,.013,.101),new Vector3(.010,.013,.101),.0017,frames);
  }else{
  addDriverNeck(driver,skin);
  const skull=new SphereGeometry(1,40,32),vp=skull.getAttribute('position');
  for(let i=0;i<vp.count;i++){
    const x=vp.getX(i),y=vp.getY(i),z=vp.getZ(i),jaw=Math.max(0,Math.min(1,(-y-.08)/.80));
    vp.setXYZ(i,x*.091*(1-.22*jaw),y*.117,z*(z>0?.099:.104)+.034*jaw);
  }
  skull.computeVertexNormals();
  const face=new Mesh(skull,skin);face.castShadow=face.receiveShadow=true;head.add(face);
  const nose=ellipsoid(head,[0,-.006,.095],[.016,.026,.022],skin);nose.rotation.x=-.26;
  for(const side of [-1,1]){
    const earGeo=new SphereGeometry(1,32,24),earPos=earGeo.getAttribute('position'),earColor:number[]=[];
    for(let i=0;i<earPos.count;i++){
      const x=earPos.getX(i),y=earPos.getY(i),z=earPos.getZ(i);
      const bowl=Math.max(0,x)*Math.exp(-((y/.67)**2+((z-.07)/.52)**2));
      earPos.setXYZ(i,side*(.087+.013*x-.0058*bowl),-.009+.026*y,.002+.016*z-.0035*y);
      earColor.push(1-.23*bowl,1-.32*bowl,1-.36*bowl);
    }
    earGeo.setAttribute('color',new Float32BufferAttribute(earColor,3));earGeo.computeVertexNormals();
    const pinna=skin.clone();pinna.vertexColors=true;pinna.side=DoubleSide;
    const ear=new Mesh(earGeo,pinna);ear.castShadow=ear.receiveShadow=true;head.add(ear);
    ellipsoid(head,[side*.036,.014,.088],[.018,.005,.008],accent);
  }

  }
  addDriverHair(head,croppedHair(),scanned?.geometry);
  return head;
}

/** The base widens towards the clavicles. Paired muscle planes track up behind the jaw. */
function addDriverNeck(driver:Group,skin:MeshStandardMaterial){
  fabricMesh(driver,garmentSurface(28,56,(v,a)=>{
    const y=.891+.112*v,cs=Math.cos(a),sn=Math.sin(a);
    const base=(1-v)**3,underJaw=v*v;
    const width=.039+.020*base+.006*underJaw,depth=.036+.012*base+.003*underJaw;
    const ridge=.0023*Math.exp(-(((Math.abs(a)-(.60+.78*v))/.17)**2))*Math.sin(v*Math.PI);
    const throat=.0024*Math.exp(-((a/.35)**2+((v-.56)/.18)**2));
    return new Vector3((width+ridge)*sn,y,.389+.006*v+(depth+ridge+throat)*cs);
  }),skin);
}
