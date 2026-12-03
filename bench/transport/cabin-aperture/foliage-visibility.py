"""Trace registered upward aperture paths against the released, wind-deformed plants and decoded cutouts."""
import argparse
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene


def sha(b):
    return hashlib.sha256(b).hexdigest()


def raster(root, record, key, dtype="<f4"):
    return np.memmap(root/record[key]["file"], dtype, "r").reshape(-1, record[key]["size"])


def matrix(values):
    return np.asarray(values, dtype="<f4").reshape(-1,4,4).transpose(0,2,1)


def texels(image, uv, t, nearest=False):
    m = np.asarray(t["matrix"]).reshape(3,3).T
    uv = uv @ m[:2,:2].T + m[:2,2]
    uv[:,1] = 1-uv[:,1] if t["flipY"] else uv[:,1]
    height,width = image.shape[:2]
    xy = uv * [width,height] - .5
    ij = np.floor(xy).astype(int)
    def address(v,n,mode):
        if mode==1000:return v%n
        if mode==1001:return np.clip(v,0,n-1)
        if mode==1002:return np.minimum(v%(2*n),2*n-1-v%(2*n))
        raise ValueError("Unknown texture wrap "+str(mode))
    def tap(dx,dy):
        return image[address(ij[:,1]+dy,height,t["wrapT"]),address(ij[:,0]+dx,width,t["wrapS"])]
    u,v=(xy-ij).T
    if nearest:return tap((u>=.5).astype(int),(v>=.5).astype(int))
    return ((1-u)*tap(0,0)+u*tap(1,0))*(1-v)+((1-u)*tap(0,1)+u*tap(1,1))*v


class Canopy:
    def __init__(self,root,spec,time,wind,min_y):
        self.spec=spec
        self.geometry=[]
        self.scene=EmbreeScene()
        self.textures={}
        self.triangles=0
        for o in spec["objects"]:
            if o["root"]!="Coastal vegetation":continue
            if len(o["materials"])!=1 or o["spatial"]:raise ValueError("Unresolved vegetation material")
            g=spec["geometries"][o["geometry"]];attributes=g["attrs"]
            verts=raster(root,attributes,"position");mat=spec["materials"][o["materials"][0]]
            if mat["transparent"] or mat["opacity"]!=1 or mat["maps"]["alphaMap"] is not None:
                raise ValueError("Unmodeled foliage alpha")
            if mat["alphaTest"] and mat["maps"]["map"] not in self.textures:
                t=spec["textures"][mat["maps"]["map"]]
                self.textures[t["id"]]=np.asarray(Image.open(root/t["filename"]).convert("RGBA"))[:,:,3]/255
            if g["indices"]:
                indices=np.memmap(root/g["indices"],"<u4","r")
            else:
                indices=np.arange(g["count"],dtype="<u4")
            first,len_indices=g["range"];face=indices[first:first+len_indices].reshape(-1,3)
            uv=raster(root,attributes,"uv") if "uv" in attributes else None
            bend=raster(root,attributes,"bend")[:,0] if "bend" in attributes else np.zeros(len(verts))
            if mat["alphaTest"] and uv is None:raise ValueError("Masked surface missing UVs")
            grass=mat.get("leafKind")=="grass" or mat["name"]=="Grass Medium 02 photographic blades"
            instances=matrix(o["world"])
            if o["instances"]:
                instances=instances@matrix(np.fromfile(root/o["instances"],"<f4"))
            low,high=verts.min(0),verts.max(0)
            corners=np.asarray(np.meshgrid(*zip(low,high))).T.reshape(8,3)
            # Wind changes XZ only. The Y test is exact for upward rays.
            keep=(instances[:,1,:3]@corners.T+instances[:,1,3,None]).max(1)>=min_y
            instances=instances[keep]
            batch=max(1,120000//len(verts))
            for j in range(0,len(instances),batch):
                tm=instances[j:j+batch]
                pos=np.einsum("bij,vj->bvi",tm[:,:3,:3],verts)+tm[:,None,:3,3]
                x,y,z=pos.transpose(2,0,1)
                along=-.92*x+.38*z;across=.38*x+.92*z
                gust=.36*np.sin(along*.16-time*.91)+.22*np.sin(along*.053+across*.073-time*.36)+.48
                offset=(gust*bend*bend*(.085 if grass else .245)+np.sin(along*1.35+y*.7-time*3.4)*bend*(.009 if grass else .026))*wind
                pos[:,:,0]-=.92*offset;pos[:,:,2]+=.38*offset
                idx=(face[None]+np.arange(len(tm),dtype="<u4")[:,None,None]*len(verts)).reshape(-1,3).astype("i4")
                TriangleMesh(self.scene,np.ascontiguousarray(pos.reshape(-1,3),dtype="f4"),idx)
                self.geometry.append((mat,uv,face,o["name"]))
                self.triangles+=len(idx)

    def first(self,origins,directions,cutout=True,nearest=False):
        origin=origins.copy().astype("f4");directions=directions.astype("f4")
        result=np.zeros(len(origin),dtype=np.uint8)
        names=np.full(len(origin),-1,dtype=np.int32)
        active=np.arange(len(origin))
        for _ in range(300):
            if not len(active):break
            hit=self.scene.run(origin[active],directions[active],output=1)
            geos=hit["geomID"]
            tail=[]
            for gid in np.unique(geos[geos>=0]):
                ix=np.flatnonzero(geos==gid);rows=active[ix]
                mat,uv,face,name=self.geometry[gid]
                dot=np.einsum("ij,ij->i",hit["Ng"][ix],directions[rows])
                sided=(dot<0) if mat["side"]==0 else (dot>0) if mat["side"]==1 else np.ones(len(ix),bool)
                keep=sided.copy()
                if mat["alphaTest"] and cutout:
                    f=face[hit["primID"][ix]%len(face)]
                    u,v=hit["u"][ix,None],hit["v"][ix,None]
                    mapped=uv[f[:,0]]*(1-u-v)+uv[f[:,1]]*u+uv[f[:,2]]*v
                    tid=mat["maps"]["map"]
                    keep &= texels(self.textures[tid],mapped,self.spec["textures"][tid],nearest)>=mat["alphaTest"]
                result[rows[keep]]=2 if mat["leafThickness"] else 1
                names[rows[keep]]=mat["id"]
                passed=rows[~keep]
                origin[passed]+=(hit["tfar"][ix[~keep],None]+.00015)*directions[passed]
                tail.append(passed)
            active=np.concatenate(tail) if tail else []
        if len(active):raise ValueError("Unresolved cutout intersections")
        return result,names


def sky(direction, cfg):
    f=Path("public"+cfg["skyFile"])
    if sha(f.read_bytes())!=cfg["skySHA256"]:raise ValueError("Mismatched HDR")
    im=np.asarray(Image.open(f).convert("RGB"),dtype=float)/255
    u=np.arctan2(direction[:,2],direction[:,0])/(2*np.pi)+cfg["azimuthTurns"]
    v=2*np.arccos(np.clip(direction[:,1],-1,1))/np.pi
    uv=np.stack((u,v),axis=1)
    t=dict(matrix=[1,0,0,0,1,0,0,0,1],flipY=False,wrapS=1000,wrapT=1001)
    e=np.stack([texels(im[:,:,k],uv,t) for k in range(3)],axis=1)
    return np.expm1(3*np.log(2)*e)*cfg["skyRadiance"]


def run(args):
    j=json.loads((args.registered/"street-registration.json").read_text())
    manifest=(args.donors/"donors.json").read_bytes();d=json.loads(manifest)
    receipt=json.loads(args.receipt.read_text())
    if sha(manifest)!=receipt["sourceManifestSHA256"] or not d["exact"] or d["warnings"]:
        raise ValueError("Unverified donor mesh export")
    package=hashlib.sha256()
    for f in sorted(args.donors.iterdir(),key=lambda f:f.name):
        if f.is_file() and f.name!="content-digest.json":
            with f.open("rb") as source:digest=hashlib.file_digest(source,"sha256").hexdigest()
            package.update((f.name+" "+digest+"\n").encode())
    if package.hexdigest()!=receipt["contentSHA256"]:raise ValueError("Donor geometry or decoded textures changed")
    if d["provenance"]["fieldSHA256"]!=j["decodedFieldSHA256"] or d["provenance"]["sourceDirty"]:
        raise ValueError("Field differs")
    args.output.mkdir(parents=True,exist_ok=True)
    out=[]
    for time in sorted(set(v["time"] for v in j["views"])):
        origins=[];directions=[];weights=[];rigid=[];tags=[]
        for v in [v for v in j["views"] if v["time"]==time]:
            e=v["exits"]
            paths=gzip.decompress((args.registered/e["filename"]).read_bytes())
            flags=gzip.decompress((args.registered/e["rigidFlags"]["filename"]).read_bytes())
            if sha(paths)!=e["rawSHA256"] or sha(flags)!=e["rigidFlags"]["rawSHA256"]:raise ValueError("Unregistered aperture paths")
            f=np.frombuffer(paths,"<f4").reshape(-1,12);keep=(f[:,10]==0)&(f[:,4]>0)
            origins.append(f[keep,:3]);directions.append(f[keep,3:6]);weights.append(f[keep,6:9])
            rigid.append(np.frombuffer(flags,"u1")[keep]!=0);tags.extend([v["id"]]*int(keep.sum()))
        origin=np.concatenate(origins);direction=np.concatenate(directions);weight=np.concatenate(weights)
        block=np.concatenate(rigid);tags=np.array(tags)
        for weather,cfg in j["weather"].items():
            canopy=Canopy(args.donors,d,time,cfg["wind"],origin[:,1].min())
            raw,_=canopy.first(origin,direction,False)
            cut,material=canopy.first(origin,direction,True)
            nearest,_=canopy.first(origin,direction,True,True)
            if np.any((cut>0)&(raw==0)):raise ValueError("Covered leaf outside sheets")
            light=(sky(direction,cfg)*weight)@np.array([.2126,.7152,.0722])
            for tag in np.unique(tags):
                take=tags==tag
                def frac(mask):return round(float(light[take&mask].sum()/light[take].sum()),7)
                names={str(k)+" "+(d["materials"][k]["name"] or "wood"):frac((material==k)&~block)
                       for k in np.unique(material[(material>=0)&take&~block])}
                out.append(dict(view=tag,time=time,weather=weather,rays=int(take.sum()),plantTriangles=canopy.triangles,
                    rigid=frac(block),allSheetsPlusRigid=frac(block|(raw!=0)),cutoutsPlusRigid=frac(block|(cut!=0)),
                    addedWood=frac(~block&(cut==1)),addedLeaves=frac(~block&(cut==2)),
                    nearestCutoutsPlusRigid=frac(block|(nearest!=0)),firstPlantMaterial=names))
            del canopy
            print(time,weather,[(r["view"],r["cutoutsPlusRigid"]) for r in out[-2:]],flush=True)
    report=dict(donorContentSHA256=receipt["contentSHA256"],donorManifestSHA256=sha(manifest),source=d["provenance"]["commit"],
                model="Fraction of upper-hemisphere direct sky entering the vehicle. Diffuse leaf transmission and exterior surface return require secondary paths.",results=out)
    (args.output/"foliage-visibility.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf8")

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    for name in ["registered","donors","receipt","output"]:parser.add_argument(name,type=Path)
    run(parser.parse_args())
