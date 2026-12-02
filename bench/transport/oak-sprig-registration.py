"""Register three exterior photographed leaf elements before comparing lighting models."""
import argparse,json,os,shutil
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("frozen",type=Path);p.add_argument("work",type=Path)
a=p.parse_args();f=a.frozen/"back";s=json.loads((f/"scene.json").read_text())
m=s["meshes"][1];mat=s["materials"][m["material"]];atlas=s["textures"][mat["maps"]["map"]]
def attr(k):
    v=m["attributes"][k];return np.memmap(f/"geometry.bin","<f4",mode="r",offset=v["offset"],shape=(v["length"]//(3*v["itemSize"]),3,v["itemSize"]))
def unit(x): return x/np.linalg.norm(x,axis=-1,keepdims=True).clip(1e-15)
pos,uv=attr("position"),attr("uv")
center=pos.mean(1);n=unit(np.cross(pos[:,1]-pos[:,0],pos[:,2]-pos[:,0]))
opacity=np.array(Image.open(f/atlas["filename"]).convert("RGBA"))[:,:,3]/255
dist=distance_transform_edt(opacity>mat["alphaTest"])
h,w=dist.shape; root=np.asarray(s["audit"]["root"])
i,j=np.meshgrid(np.arange(1,33)/34,np.arange(1,33)/34)
inside=(i+j<.97)&(i>.03)&(j>.03);b=np.stack([1-i[inside]-j[inside],i[inside],j[inside]],axis=-1)
out=[]
for k,(az,ht) in enumerate([(.65,.65),(2.8,.48),(-1.38,.56)]):
    forward=unit(np.array([np.cos(az),.12,np.sin(az)]));height=root[1]+ht*(center[:,1].max()-root[1])
    ok=(abs(center[:,1]-height)<1.2)&(abs(n@forward)>.58)
    ranks=np.argsort(-(center-root)@forward)
    for face in ranks[ok[ranks]]:
        coords=(b@uv[face])%1
        x=np.minimum(w-1,(coords[:,0]*w).astype(int))
        y=np.minimum(h-1,((1-coords[:,1] if atlas["flipY"] else coords[:,1])*h).astype(int))
        d=dist[y,x];hit=d.argmax()
        if d[hit]<2:continue
        normal=n[face].astype(float);normal*=1 if normal@forward>0 else -1
        target=b[hit]@pos[face];eye=target+normal*.185
        right=unit(np.cross([0,1,0],normal));up=unit(np.cross(normal,right))
        world=np.eye(4);world[:3,:3]=np.stack([right,up,normal],axis=1);world[:3,3]=eye
        cam={**s["camera"],"world":world.T.ravel().tolist()}
        name=f"leaf-{k+1}";out.append(dict(name=name,firstIndex=int(face*3),indexCount=3,blade=int(face),triangles=pos[face:face+1].tolist(),
                 texel=[int(x[hit]),int(y[hit])],interiorTexels=float(d[hit]),point=target.tolist(),camera=cam))
        fixture=a.work/"fixtures"/name;fixture.mkdir(parents=True,exist_ok=True)
        (fixture/"scene.json").write_text(json.dumps({**s,"camera":cam}),encoding="utf8")
        for filename in ["geometry.bin",*(im["filename"] for im in s["textures"])]:
            dst=fixture/filename
            if not dst.exists():
                try:os.link(f/filename,dst)
                except OSError:shutil.copyfile(f/filename,dst)
        break
    else:raise ValueError(f"No opaque leaf in predeclared sector {k}")
(a.work/"leaves.json").write_text(json.dumps(out,indent=2)+"\n",encoding="utf8")
print([(q["name"],q["firstIndex"],q["texel"],q["interiorTexels"]) for q in out])
