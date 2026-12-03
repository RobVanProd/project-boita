"""Interpolate full and eight-factor complete-head transfers at the registered native pixels."""
import argparse
import gzip
import importlib.util
import json
from pathlib import Path

import numpy as np


def load(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+".py"))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    return m


def nonnegative_basis(train, u, s, v):
    from scipy.sparse import csr_matrix
    sparse=csr_matrix(train)
    rows=np.zeros((len(train),8),dtype="f4");cols=np.zeros((8,train.shape[1]),dtype="f4")
    rows[:,0]=np.abs(u[:,0])*np.sqrt(s[0]);cols[0]=np.abs(v[0])*np.sqrt(s[0])
    for k in range(1,8):
        choices=[]
        for sign in [1,-1]:
            left=np.maximum(sign*u[:,k],0);right=np.maximum(sign*v[k],0)
            mass=np.linalg.norm(left)*np.linalg.norm(right)
            choices.append((mass,left,right))
        mass,left,right=max(choices,key=lambda x:x[0])
        rows[:,k]=left*np.sqrt(s[k]*mass)/max(1e-12,np.linalg.norm(left))
        cols[k]=right*np.sqrt(s[k]*mass)/max(1e-12,np.linalg.norm(right))
    # Alternating nonnegative least squares with one closed-form coordinate update per factor.
    for it in range(64):
        cross=sparse@cols.T;gram=cols@cols.T
        for k in range(8):
            rows[:,k]=np.maximum(0,rows[:,k]+(cross[:,k]-rows@gram[:,k])/max(gram[k,k],1e-12))
        cross=(sparse.T@rows).T;gram=rows.T@rows
        for k in range(8):
            cols[k]=np.maximum(0,cols[k]+(cross[k]-gram[k]@cols)/max(gram[k,k],1e-12))
    magnitude=np.maximum(rows.max(0),1e-8)
    return (rows/magnitude).astype("<f2"),(cols*magnitude[:,None]).astype("<f4")


def analytic_emitters(train, local=False):
    """Cosine-power emitters sample broad and sharp sky features, independent of test illumination."""
    heights=(np.arange(16)+.5)/16
    azimuths=2*np.pi*(np.arange(32)+.5)/32
    height,phi=np.meshgrid(heights,azimuths,indexing="ij")
    height=height.ravel();phi=phi.ravel()
    dirs=np.stack([np.sqrt(1-height**2)*np.cos(phi),height,np.sqrt(1-height**2)*np.sin(phi)],axis=1)
    i=np.arange(64);h=(i+.5)/64;angle=i*np.pi*(3-np.sqrt(5))
    lamps=np.stack([np.sqrt(1-h*h)*np.cos(angle),h,np.sqrt(1-h*h)*np.sin(angle)],axis=1)
    responses=[]
    for exponent in [2,16,128]:
        shapes=np.maximum(0,dirs@lamps.T)**exponent
        shapes/=np.maximum(1e-8,np.linalg.norm(shapes,axis=0))
        windows=[train[:,w*512:(w+1)*512]@shapes.astype("f4") for w in range(4)]
        responses.append(sum(windows))
        if local:responses.extend(.5*x for x in windows)
    return np.concatenate(responses,axis=1)


def positive_projection(surface, target, initial, cost_weights, normalized=False):
    # Least-squares projection onto the eight fixed functions. Enforce physically
    # nonnegative radiance on every rendered sample as a constraint on the eight shared values.
    from scipy.optimize import minimize
    u=surface.astype("f8");weighted=u*cost_weights[:,None];gram=weighted.T@weighted;rhs=weighted.T@(target*cost_weights[:,None])
    result=initial.astype("f8").copy()
    visible=np.linalg.norm(u,axis=1)
    support=visible>0
    directions=u[support]/visible[support,None] if normalized else u
    for ch in range(3):
        c0=np.linalg.lstsq(gram,rhs[:,ch],rcond=1e-12)[0]
        c=c0.copy();active=set()
        # A relative floating-point guard avoids a negative half-ULP after the shader dot product.
        guard=np.full(len(directions),max(1e-12,np.linalg.norm(c0)*2e-6))
        if not normalized:guard*=visible
        for _ in range(64):
            gap=directions@c-guard
            bad=np.flatnonzero(gap < -1e-9)
            if len(bad)==0:break
            active.update(bad[np.argsort(gap[bad])[:12]].tolist())
            rows=sorted(active);A=directions[rows]; bound=guard[rows]
            opt=minimize(lambda x:.5*(x-c0)@gram@(x-c0),c,
                         jac=lambda x:gram@(x-c0),
                         constraints=[{"type":"ineq","fun":lambda x:A@x-bound,"jac":lambda x:A}],
                         method="SLSQP",options={"ftol":1e-14,"maxiter":150})
            if not opt.success and np.min(A@opt.x-bound)<-2e-8:raise ValueError(opt.message)
            c=opt.x
        else:raise ValueError("Unconverged positive field")
        result[:,ch]=c
    return result.astype("<f4")


def main(a):
    # Import the same decoded sky and receiver luminance measure used in the first twelve controls.
    import sys
    sys.path.insert(0,str(a.study/"bench/transport/cabin-aperture"))
    from cabin_sky import sky
    y=np.array([.2126,.7152,.0722])
    ng=json.loads(a.registration.read_bytes()); src=json.loads(a.recipe.read_bytes())
    samples=ng["points"];truth=json.loads(gzip.decompress((a.study/"docs/media/cabin-street/spectacle-contours.json.gz").read_bytes()))
    T=np.load(a.transfer,mmap_mode="r"); ids=np.load(a.transfer.with_suffix(".rows.npy"))
    lookup={int(k):i for i,k in enumerate(ids) if k>=0}
    exacts=np.flatnonzero(ids<0)
    # Matrix spectra from all actual mesh vertices. The pilot denominator holds only the 104 witnessed corners.
    train=T[:len(lookup)]
    # Deterministic randomized SVD with 16 work columns and two power iterations, keeping memory bounded.
    rng=np.random.default_rng(11683)
    cost_weights=np.ones(len(lookup),"f4")
    if "area" in a.metric:
        head=load("whole-register"); _,pos,normals,uv,ix=head.skin_data(a.shell)
        area=np.linalg.norm(np.cross(pos[ix[:,1]]-pos[ix[:,0]],pos[ix[:,2]]-pos[ix[:,0]]),axis=1)/6
        full_area=np.bincount(ix.ravel(),weights=np.repeat(area,3),minlength=len(pos))
        cost_weights*=np.sqrt(np.maximum(full_area[ids[:len(lookup)]],1e-12))
    if "mass" in a.metric:
        # Resolve directional shape independent of total aperture fraction. Geometric sampling
        # supplies a floor near black, where finite rays cannot estimate a precise angular profile.
        total=np.maximum(train.sum(axis=1),1/np.sqrt(4096))
        exponent=.5 if "half" in a.metric else 1
        cost_weights/=total**exponent
    cost_weights/=np.sqrt(np.mean(cost_weights**2))
    omega=rng.normal(size=(T.shape[1],16)).astype("f4")
    left=(train@omega)*cost_weights[:,None]
    for _ in range(3):
        q,_=np.linalg.qr(left);left=(train@(train.T@(q*cost_weights[:,None])))*cost_weights[:,None]
    q,_=np.linalg.qr(left)
    u,s,v=np.linalg.svd((q*cost_weights[:,None]).T@train,full_matrices=False)
    factors=(q@u[:,:8])/cost_weights[:,None]
    amp=np.maximum(np.abs(factors).max(axis=0),1e-8)
    basis=(amp[:,None]*s[:8,None]*v[:8]).astype("<f4")
    surface=(factors/amp).astype("<f2")
    if a.prior!="none":
        # Illumination at neighboring exterior directions covaries. Train on a
        # fixed analytic family of broad-to-narrow emitters; evaluation still
        # uses the full, unfiltered measured angular radiance.
        test=analytic_emitters(train,a.prior=="common-and-local")*cost_weights[:,None]
        trial,_,_=np.linalg.svd(test,full_matrices=False)
        factors=trial[:,:8]/cost_weights[:,None]
        amps=np.maximum(abs(factors).max(0),1e-8);surface=(factors/amps).astype("<f2")
        ordinary=surface.astype("f4")*cost_weights[:,None]
        basis=np.linalg.solve(ordinary.T@ordinary,(ordinary*cost_weights[:,None]).T@train).astype("f4")
    positives=nonnegative_basis(train,q@u,s,v) if a.alternative=="nmf" else None
    if positives is not None:surface,basis=positives
    metrics=[];uniforms={}
    for time in [42,101.5]:
        p=np.load(a.plans/str(time)/"ray-plan.npz");direction=p["probe"].astype(float)
        local=direction@p["hero"][:3,:3]
        key=(np.minimum((np.clip(local[:,1],0,1)*16).astype(int),15)*32+
             np.minimum((((np.arctan2(local[:,2],local[:,0])/(2*np.pi))%1)*32).astype(int),31))
        count=np.bincount(key,minlength=512)
        ww=[s for s in samples if s["time"]==time]
        ix=np.array([[lookup[i] for i in w["vertices"]] for w in ww]);bary=np.array([w["barycentric"] for w in ww])
        for weather,cfg in src["weather"].items():
            cuts=np.load(a.plans/str(time)/(weather+"-all.npz"))["exterior"][:4]
            L=sky(direction,cfg)
            env=np.stack([[np.bincount(key,weights=L[:,ch]*mask,minlength=512)/count for ch in range(3)]
                           for mask in cuts]).transpose(0,2,1).reshape(-1,3).astype("f4")
            truthcase=[s for v in ["V5","V7"] for item in truth["cases"] if item["time"]==time and item["view"]==v
                       and item["weather"]==weather for s in item["samples"]]
            target=np.array([s["withSpectacles"] for s in truthcase])
            # First test all angular coefficients at registered triangle vertices, independently of the rank.
            vt=(train@env)
            all_local=np.sum(vt[ix]*bary[:,:,None],axis=1)@y
            lamps=basis@env
            if a.alternative=="constrained":lamps=positive_projection(surface,vt,lamps,cost_weights)
            uniforms[str(time)+"-"+weather]=lamps.tolist()
            eye=np.sum(surface[ix].astype("f4")*bary[:,:,None],axis=1)
            candidate=eye@lamps
            controls=dict(full=all_local,rank8=candidate@y)
            if len(exacts):controls["nativePointControl"]=(T[exacts]@env)@y
            for name,values in controls.items():
                for view,sl in [("V5",slice(0,16)),("V7",slice(16,None))]:
                    t=target[sl];r=values[sl];d=r-t
                    h=dict(time=time,weather=weather,view=view,type=name,predicted=r.tolist(),truth=t.tolist(),
                           bias=float(d.sum()/t.sum()),error=float(abs(d).sum()/t.sum()),min=float(r.min()))
                    if name=="rank8":h["minimumChannel"]=float(candidate[sl].min())
                    if time==42 and weather=="noon":
                        c=np.array([s["cycles"] for s in truthcase])[sl]
                        h.update(cyclesBias=float((r-c).sum()/c.sum()),cyclesError=float(abs(r-c).sum()/c.sum()))
                    metrics.append(h)
    result=dict(vertices=len(lookup),factorization=a.alternative,metric=a.metric,prior=a.prior,rank=8,ordinaryExpandedVertexSlots=53052,uniforms=uniforms,metrics=metrics)
    a.out.write_text(json.dumps(result,separators=(",",":"))+"\n")
    if a.pack:
        if len(lookup)!=ng["renderedVertices"]:raise ValueError("Cannot install a sampled pilot as the whole face")
        mapping=np.fromfile(a.shell/"drawToSurface.bin","<u4")
        if max(mapping)>=len(surface):raise ValueError("Missing native slots")
        a.pack.mkdir(parents=True,exist_ok=True)
        surface[mapping].tofile(a.pack/"whole-head.f16")
        (a.pack/"lighting.json").write_text(json.dumps(uniforms,separators=(",",":")))
    print([(t,round(100*max(row['error'] for row in metrics if row['type']==t),2)) for t in controls])


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for k in ["registration","recipe","study","plans","transfer","shell","out"]:p.add_argument(k,type=Path)
    p.add_argument("--pack",type=Path)
    p.add_argument("--alternative",choices=["svd","constrained","nmf"],default="svd")
    p.add_argument("--metric",choices=["raw","area","mass","mass-half","area-mass","area-mass-half"],default="raw")
    p.add_argument("--prior",choices=["none","common","common-and-local"],default="none")
    main(p.parse_args())
