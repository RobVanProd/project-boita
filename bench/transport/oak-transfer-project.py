"""Project camera-independent wood coefficients for an offline upper bound on their impact.
The experiment retains the original primary view and rasterized direct/specular output.
"""
import argparse,csv,json,re
from pathlib import Path
import numpy as np
from PIL import Image
from exr import read_exr,layer_rgb

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("frozen",type=Path);p.add_argument("transfer",type=Path);p.add_argument("native",type=Path)
p.add_argument("reference",type=Path);p.add_argument("mask",type=Path)
p.add_argument("--output",type=Path)
p.add_argument("--mip-level",type=int,choices=(0,1,2,3),default=0,help="Measure the effect of filtering the packed surface illuminance to a smaller map")
a=p.parse_args()
doc=json.loads((a.frozen/"scene.json").read_text(encoding="utf8"));mesh=doc["meshes"][0];at=mesh["attributes"]["position"]
world=np.memmap(a.frozen/"geometry.bin",dtype="<f4",mode="r",offset=at["offset"],shape=(at["length"]//3,3))
corner=np.arange(len(world),dtype=int).reshape(-1,3)
P=np.array(doc["camera"]["projection"]).reshape(4,4).T@np.linalg.inv(np.array(doc["camera"]["world"]).reshape(4,4).T)
eye=world@P[:,:3].T+P[:,3];xy=eye[:,:2]/eye[:,3,None]*[160,-90]+[160,90]
atlas_file=a.transfer/"lightmap.json"
if atlas_file.exists():
    size=json.loads(atlas_file.read_text())["size"]
    channels=["sky","bounce"] + (["solar"] if (a.transfer/"wood-solar.f16").exists() else [])
    images=np.concatenate([np.fromfile(a.transfer/("wood-"+k+".f16"),"<f2").reshape(size,size,3).astype(np.float32)
                          for k in channels],axis=-1)
    for _ in range(a.mip_level):
        if size%2:raise ValueError("Atlas must divide evenly for this projection")
        size//=2
        images=images.reshape(size,2,size,2,images.shape[-1]).mean(axis=(1,3))
    C=np.fromfile(a.transfer/"wood-uv.f32","<f4").reshape(-1,2)
else:
    C=np.column_stack([np.fromfile(a.transfer/("wood-"+k+".f32"),dtype="<f4").reshape(-1,3) for k in ["sky","bounce"]])
color=np.zeros((180,320,C.shape[1]));depth=np.full((180,320),np.inf)
for tri in corner:
    v=xy[tri];w=eye[tri,3]
    if w.min()<=0: continue
    x0,y0=(np.maximum([0,0],np.floor(v.min(0)))).astype(int);x1,y1=np.minimum([320,180],np.ceil(v.max(0))).astype(int)
    if x0>=x1 or y0>=y1:continue
    A=(v[1:]-v[0]).T
    if abs(np.linalg.det(A))<1e-10:continue
    yy,xx=np.mgrid[y0:y1,x0:x1]
    st=(np.stack([xx+.5, yy+.5],-1)-v[0])@np.linalg.inv(A).T
    b=np.concatenate([1-st.sum(-1,keepdims=True),st],-1)
    localz=depth[y0:y1,x0:x1]
    q=b/w
    z=1/np.maximum(q.sum(-1),1e-12)
    used=(b.min(-1)>=0)&(z<localz)
    localz[used]=z[used];color[y0:y1,x0:x1][used]=(q[used]*z[used,None])@C[tri]
if atlas_file.exists():
    from scipy.ndimage import map_coordinates
    coords=(color*size-.5)[:,:,[1,0]].transpose(2,0,1)
    color=np.stack([map_coordinates(images[:,:,k],coords,order=1,mode="nearest") for k in range(images.shape[-1])],axis=-1)
m=np.asarray(Image.open(a.mask))>0
def raw(k):return np.fromfile(a.native/("mid-"+k+".f32"),"<f4").reshape(180,320,4)[:,:,:3]
Y=np.array([.2126,.7152,.0722])
count = 1024 if a.frozen.name == "front" else 2048
ref=np.mean([layer_rgb(read_exr(a.reference/f"full-{count}-{s}/reference.exr"),"Combined")@Y for s in (17,83)],0)
gray=ref[m].mean()
surf=raw("albedo")
candidates=[("original",raw("composite")),("indirect-only",raw("composite")-raw("diffuse")+(color[:,:,:3]+color[:,:,3:6])*surf)]
if color.shape[-1]==9:
    local_light=(color[:,:,:3]+color[:,:,3:6]+color[:,:,6:9])*surf+raw("glossy")
    candidates.extend([("all diffuse + native environmental specular",local_light),
                       ("same with native screen correction",local_light+raw("composite")-raw("opaque"))])
    # The high-roughness receiver uses the same surface area and weather for direct,
    # bounced, and broad specular irradiance. Re-evaluate the Fresnel and GGX lobes
    # for the actual eye. The projected incident fields contain no camera information.
    norm=raw('normals')
    yy,xx=np.indices((180,320))
    view=-np.stack([(2*(xx+.5)/320-1)/doc['camera']['projection'][0],
                    (1-2*(yy+.5)/180)/doc['camera']['projection'][5],-np.ones_like(xx)],-1)@np.array(doc['camera']['world']).reshape(4,4).T[:3,:3].T
    point=np.asarray(doc['camera']['world'])[12:15]-view*np.where(np.isfinite(depth),depth,0)[:,:,None]
    view/=np.linalg.norm(view,axis=-1,keepdims=True)
    light=np.asarray(doc['lighting']['sun']['direction']);light/=np.linalg.norm(light)
    half=view+light
    half/=np.linalg.norm(half,axis=-1,keepdims=True).clip(1e-8)
    nv=(view*norm).sum(-1).clip(0,1);nh=(norm*half).sum(-1).clip(0,1)
    nl=(norm@light).clip(0,1);vh=(view*half).sum(-1).clip(0,1)
    rough=raw('roughness')[:,:,0].clip(.0525,1)
    mat=doc['materials'][mesh['material']];f0=mat['specularIntensity']*((mat['ior']-1)/(mat['ior']+1))**2
    entries=re.findall('0x[0-9a-f]+',Path('node_modules/three/src/nodes/functions/BSDF/DFGApprox.js').read_text())
    lut=np.array([int(x,16) for x in entries],np.uint16).view(np.float16).reshape(32,32,2).astype('f4')
    coords=np.array([nv*32-.5,rough*32-.5])
    fab_x,fab_y=[map_coordinates(lut[:,:,k],coords,order=1,mode='nearest') for k in range(2)]
    single=f0*fab_x+mat['specularIntensity']*fab_y;favg=f0+(1-f0)/21;e=1-fab_x-fab_y
    scattering=single+single*favg*e/(1-favg*e)
    a2=rough**4
    fresnel=f0+(1-f0)*(1-vh)**5
    density=a2/((1+(a2-1)*nh*nh)**2).clip(1e-8)  # pi * GGX distribution
    visibility=.5/(nl*np.sqrt(a2+(1-a2)*nv**2)+nv*np.sqrt(a2+(1-a2)*nl**2)).clip(1e-8)
    broad=(color[:,:,:3]+color[:,:,3:6])*scattering[:,:,None]
    sun=doc['lighting']['sun']
    cloud=1
    if sun.get('cloudRatio'):
        source=np.asarray(sun['cloudRatio']).reshape(33,33)
        # Match the exported eight-bit cloud filter over the [0,2] amplitude range.
        source=np.floor(np.clip(source,0,2)*127.5+.5)/127.5
        projected=np.stack([(point[:,:,k]-light[k]*point[:,:,1]/max(.05,light[1]))/100+16 for k in (2,0)])
        cloud=map_coordinates(source,projected,order=1,mode='nearest')
    open_sun=(sun['irradiance']*cloud*nl/np.pi)[:,:,None]*np.asarray(sun['color'])
    # Interpolation across a day/night terminator can leave positive baked
    # irradiance when the normal map turns away. A receiver cannot see more than
    # the available direct solar irradiance for that actual shading normal.
    solar_spec=np.minimum(color[:,:,6:9],open_sun)*(density*visibility*fresnel)[:,:,None]
    complete=(color[:,:,:3]+color[:,:,3:6]+color[:,:,6:9])*surf+broad+solar_spec
    candidates.append(('surface irradiance and view-dependent GGX',complete))
rows=[]
reg_gray=np.asarray(Image.open(a.mask.with_name(a.frozen.name+'-gray.png')))>0
for name,value in candidates:
    est=value@Y
    print(name,"coverage",np.isfinite(depth[m]).mean(),"Y",est[m].mean(),"bias",((est-ref)[m].mean()/gray),"NMAE",abs(est-ref)[m].mean()/gray)
    for region,mask in [('wood',m),('wood-upper',m & (np.arange(180)[:,None]<90)),('wood-lower',m & (np.arange(180)[:,None]>=90))]:
        norm=max(ref[mask].mean(),.01*ref[reg_gray].mean())
        delta=(est-ref)[mask]/norm
        rows.append(dict(receiver=name,light=a.frozen.name,region=region,pixels=int(mask.sum()),
            grayY=float(ref[reg_gray].mean()),refY=float(ref[mask].mean()),estimatedY=float(est[mask].mean()),
            bias=float(delta.mean()),nmae=float(abs(delta).mean())))
if a.output:
    a.output.parent.mkdir(parents=True,exist_ok=True)
    with a.output.open('w',newline='') as out:
        writer=csv.DictWriter(out,fieldnames=rows[0]);writer.writeheader();writer.writerows(rows)
print("baked channels",*[((surf*color[:,:,k:k+3])@Y)[m].mean() for k in range(0,color.shape[-1],3)])
