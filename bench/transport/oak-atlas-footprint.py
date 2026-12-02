"""Measure the registered projected wood pixel footprint in texels of the frozen receiver chart."""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("fixture",type=Path)
p.add_argument("atlas",type=Path)
p.add_argument("mask",type=Path)
p.add_argument("output",type=Path)
args=p.parse_args()
d=json.loads((args.fixture/"scene.json").read_text());record=d["meshes"][0]
chart=json.loads((args.atlas/"lightmap.json").read_text());size=chart["size"]
attr=record["attributes"]["position"]
xyz=np.memmap(args.fixture/"geometry.bin",dtype="<f4",mode="r",offset=attr["offset"],shape=(attr["length"]//3,3))
uv=np.fromfile(args.atlas/"wood-uv.f32","<f4").reshape(-1,2)
projection=np.array(d["camera"]["projection"]).reshape(4,4).T@np.linalg.inv(np.array(d["camera"]["world"]).reshape(4,4).T)
clip=xyz@projection[:,:3].T+projection[:,3]
screen=clip[:,:2]/clip[:,3,None]*[160,-90]+[160,90]
mask=np.asarray(Image.open(args.mask))>0
zbuffer=np.full(mask.shape,np.inf);foot=np.full((*mask.shape,2),np.nan)
for tri in np.arange(len(xyz)).reshape(-1,3):
    pts=screen[tri];w=clip[tri,3]
    if w.min()<=0:continue
    x0,y0=np.maximum([0,0],np.floor(pts.min(0))).astype(int)
    x1,y1=np.minimum([320,180],np.ceil(pts.max(0))).astype(int)
    if x0>=x1 or y0>=y1:continue
    span=(pts[1:]-pts[0]).T
    if abs(np.linalg.det(span))<1e-10:continue
    window=np.s_[y0:y1,x0:x1];inv=np.linalg.inv(span)
    yy,xx=np.mgrid[y0:y1,x0:x1]
    st=(np.stack((xx+.5,yy+.5),axis=-1)-pts[0])@inv.T
    def bary(a):
        return np.concatenate((1-a.sum(-1,keepdims=True),a),axis=-1)
    b=bary(st);z=1/np.maximum((b/w).sum(-1),1e-12)
    use=mask[window] & (b.min(-1)>=0) & (z<zbuffer[window])
    if not np.any(use):continue
    def projected(local):
        q=bary(local)/w
        return (q/q.sum(-1,keepdims=True))@uv[tri]*size
    base=st[use];origin=projected(base)
    jacobian=np.stack((projected(base+inv[:,0])-origin,projected(base+inv[:,1])-origin),axis=-1)
    foot[window][use]=np.linalg.svd(jacobian,compute_uv=False)
    zbuffer[window][use]=z[use]
s=foot[mask]
if not np.isfinite(s).all():raise ValueError("Some frozen wood pixels do not hit the authored chart")
area=s[:,0]*s[:,1]
result={"camera":args.fixture.name,"size":size,"chartUVSHA256":chart["uvSHA256"],"pixels":int(mask.sum()),
    "medianTexelsPerPixelMajorMinor":np.median(s,axis=0).tolist(),
    "texelAreaPerPixelPercentiles":dict(zip(("p10","p50","p90"),np.quantile(area,[.1,.5,.9]))),
    "fractionBelowOneTexelArea":float((area<1).mean()),"fractionBelowOneMinorAxis":float((s[:,1]<1).mean())}
args.output.parent.mkdir(parents=True,exist_ok=True)
args.output.write_text(json.dumps(result,indent=2)+"\n")
print(result)
