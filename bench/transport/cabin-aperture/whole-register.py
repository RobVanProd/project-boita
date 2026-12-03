"""Register current complete skin geometry to the ordinary samples before any hardware trial."""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree


def unit(v):
    return v / np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-12)


def mapped(normal, tangents, tex_normal):
    t,b=tangents
    return unit(normal*tex_normal[:,2,None]+t*tex_normal[:,0,None]*.6+b*tex_normal[:,1,None]*.6)


def basis(positions, normals, uv, triangles, face, n):
    ids=triangles[face]
    p=positions[ids];u=uv[ids]
    q0,q1=p[:,1]-p[:,0],p[:,2]-p[:,0]
    st0,st1=u[:,1]-u[:,0],u[:,2]-u[:,0]
    t=np.cross(q1,n)*st0[:,0,None]+np.cross(n,q0)*st1[:,0,None]
    b=np.cross(q1,n)*st0[:,1,None]+np.cross(n,q0)*st1[:,1,None]
    div=np.maximum(np.maximum(np.linalg.norm(t,axis=1),np.linalg.norm(b,axis=1)),1e-12)[:,None]
    return t/div,b/div


def fetch(im, uv, flip):
    h,w=im.shape[:2]
    xy=np.stack((uv[:,0]*w-.5,((1-uv[:,1]) if flip else uv[:,1])*h-.5),axis=1)
    ij=np.floor(xy).astype(int);frac=xy-ij
    out=np.zeros((len(uv),3))
    for x in [0,1]:
        for y in [0,1]:
            weight=(frac[:,0] if x else 1-frac[:,0])*(frac[:,1] if y else 1-frac[:,1])
            out+=im[np.clip(ij[:,1]+y,0,h-1),np.clip(ij[:,0]+x,0,w-1)]*weight[:,None]
    return out/127.5-1


def skin_data(shell):
    j=json.loads((shell/"shell.json").read_bytes())
    mesh=[]
    for name,dtype,size in [("position","<f4",3),("normal","<f4",3),("uv","<f4",2),("index","<u4",3)]:
        mesh.append(np.fromfile(shell/j["files"][name]["file"],dtype).reshape(-1,size))
    return j,*mesh


def barycentric(p, triangles):
    a=triangles[:,:,0,:];ab=triangles[:,:,1,:]-a;ac=triangles[:,:,2,:]-a
    dx=p[:,None,:]-a;ng=np.cross(ab,ac)
    d=np.einsum("nki,nki->nk",ng,ng);d=np.maximum(d,1e-22)
    u=np.einsum("nki,nki->nk",np.cross(dx,ac),ng)/d
    v=np.einsum("nki,nki->nk",np.cross(ab,dx),ng)/d
    bc=np.stack([1-u-v,u,v],axis=-1)
    errors=np.linalg.norm(np.sum(triangles*bc[:,:,:,None],axis=2)-p[:,None],axis=2)
    errors+=np.maximum(0,-bc.min(2))*.1
    return bc,errors


def main(a):
    j,pos,normals,uv,idx=skin_data(a.shell)
    recipe=json.loads(a.recipe.read_bytes())
    native=[(v,k,w) for v in recipe["views"] for k,w in enumerate(v["receivers"])]
    pp=[];nn=[]
    for v,k,w in native:
        m=np.array(v["head"]).reshape(4,4).T
        pp.append((w["world"]-m[:3,3])@m[:3,:3])
        nn.append(w["traceNormal"]@m[:3,:3])
    pp,nn=np.array(pp),np.array(nn)
    cent=pos[idx].mean(1)
    near=cKDTree(cent).query(pp,k=24)[1]
    bc,dist=barycentric(pp,pos[idx[near]])
    best=dist.argmin(1);z=np.arange(len(pp))
    face=near[z,best];weight=bc[z,best]
    if np.any(weight<-.0007):raise ValueError("Original receiver left the current skin")
    error=dist[z,best]
    vertex=idx[face]
    geom=unit((normals[vertex]*weight[:,:,None]).sum(1))
    sample_uv=(uv[vertex]*weight[:,:,None]).sum(1)
    im=np.asarray(Image.open(a.normalmap).convert("RGB"))
    ts,bs=basis(pos,normals,uv,idx,face,geom)
    cases=[]
    for flip in [True,False]:
        tex=fetch(im,sample_uv,flip)
        for tsign,bsign in [(1,1),(-1,-1),(1,-1),(-1,1)]:
            pred=mapped(geom,(ts*tsign,bs*bsign),tex)
            degree=np.degrees(np.arccos(np.clip(np.sum(pred*nn,axis=1),-1,1)))
            cases.append(dict(flip=flip,tangent=tsign,bitangent=bsign,mean=float(degree.mean()),
                max=float(degree.max()),originalmean=float(degree[:36].mean()),returnmean=float(degree[36:].mean())))
    a_face=np.arange(len(idx));p0,p1,p2=pos[idx[:,0]],pos[idx[:,1]],pos[idx[:,2]]
    face_area=np.linalg.norm(np.cross(p1-p0,p2-p0),axis=1)
    tex_vertex=fetch(im,uv,True)
    accum=np.zeros_like(normals,dtype="f8")
    for k in range(3):
        vertex_k=idx[:,k];n0=normals[vertex_k]
        tangent=basis(pos,normals,uv,idx,a_face,n0)
        mapped_corner=mapped(n0,tangent,tex_vertex[vertex_k])
        np.add.at(accum,vertex_k,mapped_corner*face_area[:,None])
    normal_vertex=unit(accum)
    interp=unit((normal_vertex[vertex]*weight[:,:,None]).sum(1))
    angle=np.degrees(np.arccos(np.clip(np.sum(interp*nn,axis=1),-1,1)))
    np.save(a.out.with_name("vertex-mapped-normals.npy"),normal_vertex.astype("<f4"))
    summary=dict(source=a.source,vertexSlots=len(pos),renderedVertices=len(np.unique(idx)),triangles=len(idx),
             largestPointErrorMetres=float(error.max()),normalTexture=im.shape[:2],normalControls=cases,interpolatedMappedNormalDegrees=dict(mean=float(angle.mean()),max=float(angle.max()),quantiles=np.quantile(angle,[.5,.9,.95]).tolist()),
             points=[dict(view=v["id"],time=v["time"],index=k,face=int(f),vertices=idx[f].tolist(),barycentric=w.tolist(),
                           pointErrorMetres=float(d)) for (v,k,_),f,w,d in zip(native,face,weight,error)])
    a.out.write_text(json.dumps(summary,indent=2)+"\n")
    print(summary["largestPointErrorMetres"],sorted(cases,key=lambda x:x["mean"])[:2])


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    for key in ["shell","recipe","normalmap","out"]:parser.add_argument(key,type=Path)
    parser.add_argument("--source",required=True)
    main(parser.parse_args())
