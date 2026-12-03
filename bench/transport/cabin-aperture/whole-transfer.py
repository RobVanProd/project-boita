"""Trace directional transmission of the current retained car at actual mesh vertices."""
import argparse
import importlib.util
import json
import time
from pathlib import Path

import numpy as np
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene


def load(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+".py"))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    return m


def unit(a):
    return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-10)


def sheet(c):
    c=np.minimum(1,np.abs(c));t=np.sqrt(1-(1-c*c)/2.25)
    a=((c-1.5*t)/(c+1.5*t))**2
    b=((t-1.5*c)/(t+1.5*c))**2
    return a/(1+a)+b/(1+b)


def directions(normals,number,seed,rows):
    index=np.arange(number)[None,:]
    shift=(rows[:,None]*.754877666246693+seed*.438579216)%1
    u=(index+shift)/number
    phi=2*np.pi*((index*.618033988749895+rows[:,None]*.131+seed*.317)%1)
    tangent=unit(np.cross(np.where(abs(normals[:,1,None])<.95,np.array([0.,1,0]),np.array([1.,0,0])),normals))
    b=np.cross(normals,tangent)
    r=np.sqrt(u)
    return unit(tangent[:,None,:]*(r*np.cos(phi))[:,:,None]+b[:,None,:]*(r*np.sin(phi))[:,:,None]+normals[:,None,:]*np.sqrt(1-u)[:,:,None])


def project(dirs):
    y=np.minimum((np.clip(dirs[:,1],0,1)*16).astype(int),15)
    az=np.minimum((((np.arctan2(dirs[:,2],dirs[:,0])/(2*np.pi))%1)*32).astype(int),31)
    return y*32+az


def integrate(scene,points,trace_normal,launch_normal,ids,number,seed,centres):
    # Source data and rays are vehicle-local metres. Sheet branches carry their actual optical weights.
    vr=len(points); row=np.repeat(np.arange(vr),number)
    rays=directions(trace_normal,number,seed,ids).reshape(-1,3).astype('f4')
    origin=np.repeat(points+.00035*launch_normal,number,axis=0).astype('f4')
    weight=np.ones(len(origin),'f4')
    result=np.zeros(vr*2048,dtype='f8')
    dropped=0.
    for depth in range(24):
        if len(row)==0:break
        hit=scene.run(origin,rays,output=1)
        geom=hit['geomID']
        escaped=(geom<0)&(rays[:,1]>0)
        if escaped.any():
            o=origin[escaped];d=rays[escaped]
            pane=np.argmin(np.linalg.norm(o[:,None]-centres[None],axis=2),axis=1)
            key=row[escaped]*2048+pane*512+project(d)
            result+=np.bincount(key,weights=weight[escaped],minlength=len(result))
        passed=np.flatnonzero((geom==1)|(geom==2))
        if len(passed)==0:break
        is_glass=geom[passed]==1
        nr=unit(hit['Ng'][passed])
        direction=rays[passed];cosine=np.sum(nr*direction,axis=1)
        boundary=origin[passed]+hit['tfar'][passed,None]*direction
        reflect=np.where(is_glass,sheet(cosine),0.)
        through=np.where(is_glass,1.-reflect,.23)
        rweight=weight[passed]*reflect
        rdir=unit(direction-2*cosine[:,None]*nr)
        cut=rweight>1e-5
        dropped+=float(rweight[~cut].sum())
        outgoing=np.concatenate((direction,rdir[cut]))
        origin=np.concatenate((boundary,boundary[cut]))+.00035*outgoing
        rays=outgoing.astype('f4');origin=origin.astype('f4')
        weight=np.concatenate((weight[passed]*through,rweight[cut])).astype('f4')
        row=np.concatenate((row[passed],row[passed][cut]))
        small=weight<=1e-5
        if small.any():
            dropped+=float(weight[small].sum())
            weight=weight[~small];row=row[~small];origin=origin[~small];rays=rays[~small]
    else:
        dropped+=float(weight.sum())
    return (result.reshape(vr,2048)/number).astype('f4'),dropped/(vr*number)


def main(a):
    reg=load("whole-register")
    sj,pos,normal,uv,idx=reg.skin_data(a.shell)
    j=json.loads(a.registration.read_bytes()); old=json.loads(a.recipe.read_bytes())
    # Three exported the unchanged original hand pose and all skin, hair, roof and glazing triangles.
    scene=EmbreeScene()
    for group in ['opaque','glass','eyewear']:
        vv=np.fromfile(a.shell/sj["files"][group]["file"],'<f4').reshape(-1,3)
        ii=np.arange(len(vv),dtype='i4').reshape(-1,3)
        TriangleMesh(scene,vv,ii)
    centres=np.asarray([p["local"] for p in json.loads(a.panes.read_bytes())["origins"]])
    mapped=np.load(a.registration.with_name("vertex-mapped-normals.npy"))
    sc=np.asarray(sj["skinToCar"]).reshape(4,4).T
    p=pos@sc[:3,:3].T+sc[:3,3]; sm=unit(mapped@sc[:3,:3].T)
    n=unit(normal@sc[:3,:3].T)
    # The vertex normal offsets all incident faces. The full test measures the resulting interpolation separately.
    selected=np.unique([i for k in j["points"] for i in k["vertices"]]) if a.pilot else np.arange(len(pos))
    point_ids=selected.copy()
    points=p[selected];trace_normal=sm[selected];launch_normal=n[selected]
    if a.pilot:
        extra=[];ns=[];ng=[]
        for view in old["views"]:
            if view["time"]!=42:continue
            m=np.asarray(view["hero"]).reshape(4,4).T
            for w in view["receivers"]:
                extra.append((w["world"]-m[:3,3])@m[:3,:3])
                ns.append(w["traceNormal"]@m[:3,:3]);ng.append(w["geometricNormal"]@m[:3,:3])
        points=np.concatenate((points,extra));trace_normal=np.concatenate((trace_normal,ns))
        launch_normal=np.concatenate((launch_normal,ng));point_ids=np.concatenate((point_ids,-np.arange(1,len(extra)+1)))
    matrix=np.lib.format.open_memmap(a.output,mode='w+',dtype='<f4',shape=(len(points),2048))
    start=time.monotonic();loss=[]
    for i in range(0,len(points),a.rows):
        stop=min(len(points),i+a.rows)
        matrix[i:stop],dropped=integrate(scene,points[i:stop],trace_normal[i:stop],launch_normal[i:stop],point_ids[i:stop],
                                        a.paths,a.seed,centres)
        loss.append(dropped)
        if i%(64*a.rows)==0:print(i,'/',len(points),round(time.monotonic()-start,1),flush=True)
    matrix.flush()
    np.save(a.output.with_suffix(".rows.npy"),point_ids)
    a.output.with_suffix(".json").write_text(json.dumps(dict(seed=a.seed,pathsPerPoint=a.paths,vertices=len(selected),
        nativePoints=len(points)-len(selected),maxLostWeightPerLaunch=max(loss),
        elapsedSeconds=time.monotonic()-start,source='ef9e9b3',matrixBytes=matrix.nbytes),indent=2))
    print('Finished',len(points),max(loss),flush=True)


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for n in ['shell','registration','recipe','panes','output']:p.add_argument(n,type=Path)
    p.add_argument('--pilot',action='store_true');p.add_argument('--paths',type=int,default=4096)
    p.add_argument('--seed',type=int,default=17);p.add_argument('--rows',type=int,default=8)
    main(p.parse_args())
