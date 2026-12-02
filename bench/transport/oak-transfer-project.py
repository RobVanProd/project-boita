"""Project camera-independent wood coefficients for an offline upper bound on their impact.
The experiment retains the original primary view and rasterized direct/specular output.
"""
import argparse,json
from pathlib import Path
import numpy as np
from PIL import Image
from exr import read_exr,layer_rgb

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("frozen",type=Path);p.add_argument("transfer",type=Path);p.add_argument("native",type=Path)
p.add_argument("reference",type=Path);p.add_argument("mask",type=Path)
a=p.parse_args()
doc=json.loads((a.frozen/"scene.json").read_text(encoding="utf8"));mesh=doc["meshes"][0];at=mesh["attributes"]["position"]
world=np.memmap(a.frozen/"geometry.bin",dtype="<f4",mode="r",offset=at["offset"],shape=(at["length"]//3,3))
corner=np.arange(len(world),dtype=int).reshape(-1,3)
P=np.array(doc["camera"]["projection"]).reshape(4,4).T@np.linalg.inv(np.array(doc["camera"]["world"]).reshape(4,4).T)
eye=world@P[:,:3].T+P[:,3];xy=eye[:,:2]/eye[:,3,None]*[160,-90]+[160,90]
atlas_file=a.transfer/"lightmap.json"
if atlas_file.exists():
    size=json.loads(atlas_file.read_text())["size"]
    images=np.concatenate([np.fromfile(a.transfer/("wood-"+k+".f16"),"<f2").reshape(size,size,3).astype(np.float32)
                          for k in ["sky","bounce"]],axis=-1)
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
    color=np.stack([map_coordinates(images[:,:,k],coords,order=1,mode="nearest") for k in range(6)],axis=-1)
m=np.asarray(Image.open(a.mask))>0
def raw(k):return np.fromfile(a.native/("mid-"+k+".f32"),"<f4").reshape(180,320,4)[:,:,:3]
Y=np.array([.2126,.7152,.0722])
ref=np.mean([layer_rgb(read_exr(a.reference/f"full-256-{s}/reference.exr"),"Combined")@Y for s in (17,83)],0)
gray=ref[m].mean()
surf=raw("albedo")
for name,value in [("original",raw("composite")),("surface",raw("composite")-raw("diffuse")+(color[:,:,:3]+color[:,:,3:])*surf)]:
    est=value@Y
    print(name,"coverage",np.isfinite(depth[m]).mean(),"Y",est[m].mean(),"bias",((est-ref)[m].mean()/gray),"NMAE",abs(est-ref)[m].mean()/gray)
print("sky,bounce",*[((surf*field)@Y)[m].mean() for field in (color[:,:,:3],color[:,:,3:])])
