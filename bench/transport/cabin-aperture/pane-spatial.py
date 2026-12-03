"""Factor per-window spatial parallax and angular integration, with the released spectacles."""
import argparse
import gzip
import hashlib
import importlib.util
import json
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

from cabin_sky import sha, sky

Y = np.array([.2126,.7152,.0722])
METHODS = ["oldCenters", "pane1", "pane2", "pane3", "pane5"]
ANGULAR = [(16,8),(32,16),(64,32)]


def imported(name):
    spec = importlib.util.spec_from_file_location(name,Path(__file__).with_name(name + ".py"))
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def transform(points, matrix):
    return points @ matrix[:3,:3].T + matrix[:3,3]


def mat(values):
    return np.asarray(values).reshape(4,4).T


def geometry(donors, receipt, base):
    d = json.loads((donors / "donors.json").read_bytes())
    if sha((donors / "donors.json").read_bytes()) != json.loads(receipt.read_bytes())["sourceManifestSHA256"]:
        raise ValueError("Wrong street manifest")
    car_inverse = np.linalg.inv(mat(base["hero"]))
    names = {"BodyWindshield", "BodyRearwindow", "BodyDoorRWindow", "BodyDoorLWindow", "BodyWindowsRearSides"}
    panes = {}
    for o in d["objects"]:
        if o["name"] not in names | {"driver-tinted-lenses"}:
            continue
        g = d["geometries"][o["geometry"]]
        vertex_file = donors / g["attrs"]["position"]["file"]
        raw = vertex_file.read_bytes()
        verts = np.frombuffer(raw, "<f4").reshape(-1,3)
        if o["name"] == "driver-tinted-lenses":
            if sha(raw) != "da896cdb248e5d805fb0f050620de47cfd37efea20d38002955071d57c2a71b0" or o["world"] != base["head"]:
                raise ValueError("Changed authored eyewear")
            m = d["materials"][o["materials"][0]]
            eyewear = (verts.reshape(-1,3,3), 1-m["opacity"])
            continue
        index = np.fromfile(donors / g["indices"], "<u4") if g["indices"] else np.arange(len(verts))
        begin,count=g["range"]
        tri=transform(verts,car_inverse@mat(o["world"]))[index[begin:begin+count]].reshape(-1,3,3)
        area=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)*.5
        take=area>1e-10
        cent=tri[take].mean(axis=1); area=area[take]
        if o["name"] == "BodyWindowsRearSides":
            for sign in [-1,1]:
                keep=(cent[:,0]*sign)>0
                panes[o["name"]+str(sign)]=(cent[keep],area[keep],tri[take][keep])
        else:
            panes[o["name"]]=(cent,area,tri[take])
    if len(panes)!=6:
        raise ValueError("Missing physical glass surfaces")
    return panes,eyewear


def centers(panes, grid):
    offsets=[]; labels=[]; all_points=[]
    for name,(points,area,_) in sorted(panes.items()):
        centre=np.average(points,weights=area,axis=0)
        _,_,axes=np.linalg.svd((points-centre)*np.sqrt(area[:,None]),full_matrices=False)
        xy=(points-centre)@axes[:2].T
        low=xy.min(axis=0); high=xy.max(axis=0)
        cell=np.minimum(grid-1,((xy-low)/(high-low)*grid).astype(int))
        key=cell[:,0]+grid*cell[:,1]
        # A geometric quadrature marker is a real triangle centre closest to the cell's area centroid.
        pane_points=[]
        for k in sorted(np.unique(key)):
            pp=points[key==k]
            q=np.average(pp,axis=0,weights=area[key==k])
            pane_points.append(pp[np.argmin(np.linalg.norm(pp-q,axis=1))])
        ids=np.arange(len(offsets),len(offsets)+len(pane_points))
        offsets.extend(pane_points)
        labels.append((name,ids))
        all_points.append(points)
    return np.asarray(offsets),dict(labels),np.concatenate(all_points)


def closest_triangle(points, candidates):
    """Squared closest-point distances, including triangle edges."""
    a=candidates[:,:,0]; ab=candidates[:,:,1]-a; ac=candidates[:,:,2]-a
    delta=points[:,None]-a
    dot=lambda x,y:np.einsum("nki,nki->nk",x,y)
    normal=np.cross(ab,ac); n2=dot(normal,normal)
    u=dot(np.cross(delta,ac),normal)/n2
    v=dot(np.cross(ab,delta),normal)/n2
    plane=dot(normal,delta)**2/n2
    edge=np.full(u.shape,np.inf)
    for i in range(3):
        start=candidates[:,:,i];vec=candidates[:,:,(i+1)%3]-start
        diff=points[:,None]-start
        t=np.clip(dot(diff,vec)/dot(vec,vec),0,1)
        residual=diff-vec*t[:,:,None]
        edge=np.minimum(edge,dot(residual,residual))
    return np.where((u>=0)&(v>=0)&(u+v<=1),plane,edge)


def plan(args):
    recipe=json.loads((args.registered/"street-registration.json").read_bytes())
    aperture=imported("eyewear-check")
    panes,(tints,through)=geometry(args.donors,args.receipt,recipe["views"][0])
    names=sorted(panes)
    triangle_pts=np.concatenate([panes[n][0] for n in names])
    source_names=np.concatenate([np.full(len(panes[n][0]),n) for n in names])
    all_triangles=np.concatenate([panes[n][2] for n in names])
    search=cKDTree(triangle_pts)
    hierarchy={str(g):centers(panes,g)[:2] for g in [1,2,3,5]}
    args.out.mkdir(parents=True,exist_ok=True)
    first_assigned={}
    for time in [42,101.5]:
        key=str(time); result={}
        p0=json.loads((args.central/f"external-{time}.json").read_bytes())
        old=np.asarray([p["local"] for p in p0["origins"]]);hero=mat(p0["hero"])
        inv=np.linalg.inv(hero)
        vv=[v for v in recipe["views"] if v["time"]==time]
        rows=[];witness=[];spectrum=[]; counts=[]; moved=[]
        for view in vv:
            exits=view["exits"]; raw=gzip.decompress((args.registered/exits["filename"]).read_bytes())
            if sha(raw)!=exits["rawSHA256"]:raise ValueError("Changed path trace")
            r=np.frombuffer(raw,"<f4").reshape(-1,12)
            r=r[(r[:,10]==0)&(r[:,4]>0)].astype(float)
            pre,post=aperture.lens_crossings(r,view,transform(tints.reshape(-1,3),mat(view["head"])).reshape(-1,3,3))
            witness.extend((r[:,9].astype(int)+len(counts)).tolist())
            spectrum.extend(through**(pre+post))
            counts+= [x["launched"] for x in exits["summary"]]
            rows.append(r)
        rr=np.concatenate(rows);point=transform(rr[:,:3],inv)
        impact=transform(rr[:,:3]-.00035*rr[:,3:6],inv)
        nearest=[];residual=[]
        for group in np.array_split(impact,20):
            _,candidates=search.query(group,k=32)
            ds=closest_triangle(group,all_triangles[candidates])
            k=ds.argmin(axis=1);q=np.arange(len(group));nearest.extend(candidates[q,k]);residual.extend(np.sqrt(ds[q,k]))
        residual=np.asarray(residual)
        glazed=rr[:,11]==1
        if np.max(residual[glazed])>.00004:raise ValueError("Lost an original pane intersection")
        which=source_names[nearest]
        all_anchors=[];ranges={}; first_ranges={}
        offsets=old
        for method in METHODS:
            if method=="oldCenters":
                assigned=cKDTree(old).query(point)[1];offsets=old
            else:
                offsets,by_pane=hierarchy[method.removeprefix("pane")]
                assigned=np.zeros(len(point),int)
                for name in names:
                    mask=which==name
                    if mask.any():
                        group=by_pane[name]
                        assigned[mask]=group[cKDTree(offsets[group]).query(point[mask])[1]]
            if time==42:first_assigned[method]=assigned.copy()
            used=np.union1d(assigned,first_assigned[method])
            ranges[method]=np.searchsorted(used,assigned)+len(all_anchors)
            first_ranges["frozen"+method]=np.searchsorted(used,first_assigned[method])+len(all_anchors)
            all_anchors.extend(offsets[used])
        positions=transform(np.asarray(all_anchors),hero)
        dfile=args.central/f"external-{time}-dir.f32.gz"
        raw=gzip.decompress(dfile.read_bytes())
        if sha(raw)!=p0["directionsSHA256"]:raise ValueError("Independent directional quadrature changed")
        probe=np.frombuffer(raw,"<f4").reshape(-1,3)
        out=args.out/key;out.mkdir(exist_ok=True)
        np.savez_compressed(out/"ray-plan.npz", origin=rr[:,:3].astype("f4"),direction=rr[:,3:6].astype("f4"),
            point=point, witness=np.asarray(witness),lens=np.asarray(spectrum),launched=np.asarray(counts),
            anchors=positions.astype("f4"),probe=probe,hero=hero,**ranges,**first_ranges)
        # Serialize once for Three's already vetted rigid street/fleet intersection.
        np.asarray(positions,"<f4").tofile(out/"anchors.f32")
        rr[:,3:6].astype("<f4").tofile(out/"directions.f32")
        rr[:,:3].astype("<f4").tofile(out/"origins.f32")
        snaps=[]
        transfer=imported("sky-transfer")
        for az,el in ANGULAR:
            probe_sector=transfer.sectors(probe,p0["hero"],az,el)
            ray_sector=transfer.sectors(rr[:,3:6],p0["hero"],az,el)
            grouped=np.argsort(probe_sector,kind="stable").reshape(az*el,-1)
            size=grouped.shape[1];num=min(16,size)
            # Select an evenly spread, deterministic subgrid in both angular dimensions.
            # Every fourth column and alternating rows are avoided by rotating the phase by sub-row.
            if size==64:
                sub=np.array([8*(2*i)+2*k+(i%2) for i in range(4) for k in range(4)])
            else:sub=np.arange(num)
            snaps.append(grouped[ray_sector][:,sub].T)
        np.concatenate(snaps).astype("<u2").tofile(out/"angular.u16")
        np.stack([ranges[k] for k in METHODS]).astype("<u2").tofile(out/"sections.u16")
        probe.tofile(out/"quadrature.f32")
        data=dict(time=time,methods=METHODS,receivers=len(counts),rayCount=len(rr),anchorCount=len(positions),
                  directionsPerAnchor=len(probe),unwindowedRays=int((~glazed).sum()),maxWindowResidualMetres=float(np.max(residual[glazed])),usedAnchors={k:len(set(v.tolist())) for k,v in ranges.items()},
                  leverDistanceMetres={k:np.quantile(np.linalg.norm(rr[:,:3]-positions[v],axis=1),[.5,.95,1]).tolist() for k,v in ranges.items()})
        (out/"plan.json").write_text(json.dumps(data,indent=2))
        print(key,data["usedAnchors"],flush=True)

def read_u8(root, name, shape):
    return np.fromfile(root/("rigid-"+name+".u8"),"u1").reshape(shape)


def trace(args):
    mod=imported("foliage-visibility")
    donor=json.loads((args.donors/"donors.json").read_bytes())
    recipe=json.loads((args.registered/"street-registration.json").read_bytes())
    receipt=json.loads(args.receipt.read_bytes())
    fingerprint=hashlib.sha256()
    for p in sorted(args.donors.iterdir(),key=lambda f:f.name):
        if p.is_file() and p.name!="content-digest.json":
            with p.open("rb") as stream:digest=hashlib.file_digest(stream,"sha256").hexdigest()
            fingerprint.update((f"{p.name} {digest}\n").encode())
    if fingerprint.hexdigest()!=receipt["contentSHA256"]:raise ValueError("Changed donor archive")
    for time in [42,101.5]:
        out=args.plans/str(time);plan=np.load(out/"ray-plan.npz")
        rays=plan["direction"];origins=plan["origin"];probes=plan["probe"];anchors=plan["anchors"]
        displaced=read_u8(out,"displaced",(len(METHODS),len(rays)))
        exterior=read_u8(out,"exterior",(len(anchors),len(probes)))
        angle_ids=np.fromfile(out/"angular.u16","<u2").reshape(-1,len(rays))
        original=read_u8(out,"originalAngular",angle_ids.shape)
        for weather,cfg in recipe["weather"].items():
            output=out/(weather+"-all.npz")
            if output.exists() and not args.replace:
                raise ValueError(f"Private trace already exists: {output}")
            scene=mod.Canopy(args.donors,donor,time,cfg["wind"],min(origins[:,1].min(),anchors[:,1].min()))
            def admitted(o,d,b):
                cut,_=scene.first(o,d)
                return (b==0)&(cut==0)
            # Avoid repeatedly hitting identical origins/directions when adjacent grids happen to share a point.
            ext=np.empty_like(exterior);cache={}
            for ai,anchor in enumerate(anchors):
                k=anchor.tobytes()
                if k not in cache:
                    cache[k]=admitted(np.broadcast_to(anchor,probes.shape),probes,exterior[ai])
                ext[ai]=cache[k]
            shifted=np.stack([admitted(anchors[plan[method]],rays,displaced[i]) for i,method in enumerate(METHODS)])
            held=np.stack([admitted(origins,probes[indices],original[i]) for i,indices in enumerate(angle_ids)])
            np.savez_compressed(output,exterior=ext,displaced=shifted,originalAngular=held)
            del scene
            print("Saved",output,flush=True)


def aggregate(rows, launches, weights):
    return np.bincount(rows,weights=weights,minlength=len(launches))/launches


def stats(target, predicted):
    if np.min(target)<0:raise ValueError("Invalid reference")
    delta=predicted-target
    return {"Y":float(predicted.mean()),"bias":float(delta.sum()/target.sum()),
            "error":float(abs(delta).sum()/target.sum()),"min":float(predicted.min())}


def summary(target,pred):
    return {view:stats(target[sl],pred[sl]) for view,sl in [("V5",slice(0,16)),("V7",slice(16,None))]}


def coefficients(rows,launches,weights,anchor,bins,n_bins):
    # Only directions actually admitted by the original shell can have nonzero coefficients.
    keys,columns=np.unique(anchor*n_bins+bins,return_inverse=True)
    matrix=np.bincount(rows*len(keys)+columns,weights=weights,minlength=len(launches)*len(keys))
    return keys,matrix.reshape(len(launches),len(keys))/launches[:,None]


def score(args):
    old=json.loads(gzip.decompress((args.evidence/"spectacle-contours.json.gz").read_bytes()))
    recipe=json.loads((args.registered/"street-registration.json").read_bytes())
    basis=imported("sky-transfer")
    baseline=np.load(args.plans/"42/ray-plan.npz")
    sweeps=[];controls=[];checks=[];bounds=[]
    for time in [42,101.5]:
        out=args.plans/str(time);plan=np.load(out/"ray-plan.npz")
        p=plan["probe"]; dirs=plan["direction"]; r=plan["witness"]; n=plan["launched"]; w=plan["lens"]
        base_dirs=baseline["direction"]; base_r=baseline["witness"]; base_w=baseline["lens"]
        hero=plan["hero"].T.reshape(-1); base_hero=baseline["hero"].T.reshape(-1)
        indices=np.fromfile(out/"angular.u16","<u2").reshape(-1,len(dirs))
        transfer_cache={}
        for weather,cfg in recipe["weather"].items():
            vis=np.load(out/(weather+"-all.npz")); previous=np.load(args.hits/f"hits-{time}-{weather}.npz")
            gold=np.asarray([s["withSpectacles"] for view in ["V5","V7"] for x in old["cases"]
                             if x["view"]==view and x["weather"]==weather and x["time"]==time for s in x["samples"]])
            L=sky(dirs.astype(float),cfg)@Y; P=sky(p.astype(float),cfg)@Y
            exact=aggregate(r,n,L*w*np.concatenate([previous["V5"],previous["V7"]]))
            if np.max(abs(exact-gold))>1e-7:raise ValueError("Registered spectacle contour changed")
            # Original recorded four-anchor quadrature was computed independently.
            probesOld=previous["pane"]
            if probesOld.shape!=vis["exterior"][:4].shape:raise ValueError("Missing frozen four-pane grid")
            changed=int(np.sum(probesOld!=vis["exterior"][:4]))
            if changed>4:raise ValueError(f"Changed old pane quadrature in {changed} directions")
            checks.append(dict(time=time,weather=weather,oldPaneDifferences=changed,meanReference=exact.mean()))
            for i,name in enumerate(METHODS):
                pred=aggregate(r,n,L*w*vis["displaced"][i])
                controls.append(dict(time=time,weather=weather,method=name,kind="move origin only",
                                     **summary(exact,pred)))
            E=vis["exterior"]*P[None]
            off=0
            for az,el in ANGULAR:
                K=az*el; q=min(16,len(p)//K)
                selected=indices[off:off+q]; local=vis["originalAngular"][off:off+q];off+=q
                angular=aggregate(r,n,w*(P[selected]*local).mean(axis=0))
                controls.append(dict(time=time,weather=weather,method=str(K),kind="average directions only",
                                     **summary(exact,angular)))
                pb=basis.sectors(p,hero,az,el); pc=np.bincount(pb,minlength=K)
                table=np.stack([np.bincount(pb,weights=row,minlength=K)/pc for row in E]).reshape(-1)
                dcurrent=basis.sectors(dirs,hero,az,el); dbase=basis.sectors(base_dirs,base_hero,az,el)
                for name in METHODS:
                    for phase in ["frozen","current"]:
                        k=(name,K,phase)
                        if k not in transfer_cache:
                            data=(base_r,baseline["launched"],base_w,plan["frozen"+name],dbase) if phase=="frozen" else (r,n,w,plan[name],dcurrent)
                            keys,matrix=coefficients(*data,K)
                            # Compact SVD over the few nonempty transfer columns; no sky or target enters this step.
                            u,s,v=np.linalg.svd(matrix,full_matrices=False)
                            transfer_cache[k]=(keys,matrix,u,s,v)
                        keys,matrix,u,s,v=transfer_cache[k]
                        radiance=table[keys]
                        projection=v@radiance
                        for rank in [0,4,8]:
                            pred=matrix@radiance if rank==0 else u[:,:rank]@(s[:rank]*projection[:rank])
                            sweeps.append(dict(time=time,weather=weather,method=name,sectors=K,
                                receiver=phase,rank=rank,coefficientsPerWindow=len(p)//K,**summary(exact,pred)))
            bounds.append(json.loads((out/"plan.json").read_bytes()))
    data=dict(source=old["source"],plans=[bounds[0],bounds[-1]],controlChecks=checks,controls=controls,sweeps=sweeps)
    args.output.write_text(json.dumps(data,separators=(",",":"))+"\n",encoding="utf8")


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest="operation",required=True)
    for cmd,keys in {"plan":["registered","central","donors","receipt","out"],
                     "trace":["registered","plans","donors","receipt"],
                     "score":["registered","plans","hits","evidence","output"]}.items():
        q=sub.add_parser(cmd)
        for k in keys:q.add_argument(k,type=Path)
        if cmd=="trace":q.add_argument("--replace",action="store_true")
    args=p.parse_args()
    {"plan":plan,"trace":trace,"score":score}[args.operation](args)
