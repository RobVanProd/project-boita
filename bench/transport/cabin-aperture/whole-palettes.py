"""Eight coefficients at each vertex, using independent shared lighting on each side of the head."""
import argparse
import gzip
import importlib.util
import json
import sys
from pathlib import Path
import numpy as np


def main(a):
    sys.path.insert(0,str(a.study/"bench/transport/cabin-aperture"))
    from cabin_sky import sky
    def load(name):
        spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+".py"))
        m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
        return m
    density=load("whole-register")
    scoring=load("whole-score")
    positive=scoring.positive_projection
    release,positions,_,_,triangles=density.skin_data(a.shell)
    corpus=json.loads(a.recipe.read_bytes()); registration=json.loads(a.registration.read_bytes())
    ref=json.loads(gzip.decompress((a.study/"docs/media/cabin-street/spectacle-contours.json.gz").read_bytes()))
    T=np.load(a.transfer,mmap_mode="r")
    ids=np.load(a.transfer.with_suffix('.rows.npy'))
    if not np.array_equal(ids,np.arange(len(positions))):raise ValueError('The full source head is required')
    side=positions[:,0]>=.003
    U=np.zeros((len(positions),8),dtype="<f2");B=[];all_rows=np.arange(len(U))
    for k in (0,1):
        verts=all_rows[side==bool(k)];train=T[verts]
        if a.prior!="none":
            responses=scoring.analytic_emitters(train,a.prior=="common-and-local")
            u,_,_=np.linalg.svd(responses,full_matrices=False)
            scale=np.maximum(abs(u[:,:8]).max(0),1.e-8)
            U[verts]=(u[:,:8]/scale).astype("<f2")
            ordinary=U[verts].astype("f4")
            B.append(np.linalg.solve(ordinary.T@ordinary,ordinary.T@train))
            continue
        rng=np.random.default_rng(11683)
        y=train@rng.normal(size=(2048,16)).astype("f4")
        for _ in range(3):
            q,_=np.linalg.qr(y);y=train@(train.T@q)
        q,_=np.linalg.qr(y);u,s,v=np.linalg.svd(q.T@train,full_matrices=False)
        f=q@u[:,:8];scale=np.maximum(np.abs(f).max(0),1.e-8)
        U[verts]=(f/scale).astype('<f2');B.append((scale[:,None]*s[:8,None]*v[:8]).astype('f4'))
    # Independent anatomical locations: triangle centroids chosen from the released
    # geometry with no use of either camera, traced luminance, or held case.
    witnessed={w["face"] for w in registration["points"]}
    rng=np.random.default_rng(10872)
    extra=rng.choice(np.asarray([f for f in range(len(triangles)) if f not in witnessed]),size=512,replace=False)
    crossing=np.flatnonzero(np.any(side[triangles]!=side[triangles][:,0,None],axis=1))
    audits=[]
    out=[];lighting={};luma=np.array([.2126,.7152,.0722]);min_head=1.;max_norm=0.
    for t in [42,101.5]:
        dir=a.plans/str(t);plan=np.load(dir/"ray-plan.npz")
        d=plan["probe"].astype(float);local=d@plan["hero"][:3,:3]
        bin_id=np.minimum((np.clip(local[:,1],0,1)*16).astype(int),15)*32+np.minimum((((np.arctan2(local[:,2],local[:,0])/(2*np.pi))%1)*32).astype(int),31)
        count=np.bincount(bin_id,minlength=512)
        pts=[x for x in registration["points"] if x["time"]==t]
        v_ids=np.array([p["vertices"] for p in pts]); bcs=np.array([p["barycentric"] for p in pts])
        for weather,cfg in corpus["weather"].items():
            vis=np.load(dir/(weather+"-all.npz"))["exterior"][:4];rgb=sky(d,cfg)
            E=np.stack([[np.bincount(bin_id,weights=rgb[:,k]*mask,minlength=512)/count for k in range(3)] for mask in vis]).transpose(0,2,1).reshape(2048,3).astype('f4')
            true=T@E;colour=np.zeros_like(true);lamps=[]
            for k in [0,1]:
                verts=all_rows[side==bool(k)]
                glob=positive(U[verts],true[verts],B[k]@E,np.ones(len(verts),'f4'),normalized=a.prior!='none')
                lamps.append(glob.tolist());colour[verts]=U[verts].astype('f4')@glob
            shade=np.sum(colour[v_ids]*bcs[:,:,None],axis=1)
            def validate_set(predicted,expected):
                p=predicted@luma;ref=expected@luma
                return dict(count=len(p),minimum=float(predicted.min()),normalizedAbsolute=float(abs(p-ref).sum()/ref.sum()),
                            bias=float((p-ref).sum()/ref.sum()),maxAbsolute=float(abs(p-ref).max()))
            audits.append(dict(time=t,weather=weather,allVertices=validate_set(colour,true),
                sampledCentroids=validate_set(colour[triangles[extra]].mean(1),true[triangles[extra]].mean(1)),
                midline=validate_set(colour[triangles[crossing]].mean(1),true[triangles[crossing]].mean(1))))
            min_head=min(min_head,float(colour.min()))
            max_norm=max(max_norm,float(np.abs(shade).max()))
            lighting[f"{t}-{weather}"]=lamps
            for view,sl in [('V5',slice(0,16)),('V7',slice(16,None))]:
                st=next(x for x in ref['cases'] if x['time']==t and x['view']==view and x['weather']==weather)
                target=np.array([x['withSpectacles'] for x in st['samples']])
                predicted=shade[sl]@luma
                delta=predicted-target
                result=dict(view=view,time=t,weather=weather,minimumChannel=float(shade[sl].min()),wholeHeadMin=float(colour.min()),
                            error=float(abs(delta).sum()/target.sum()),bias=float(delta.sum()/target.sum()),
                            predicted=predicted.tolist(),target=target.tolist())
                if "cyclesMean" in st:
                    ideal=np.array([r["cycles"] for r in st["samples"]])
                    result.update(cyclesBias=float((predicted-ideal).sum()/ideal.sum()),cyclesError=float(abs(predicted-ideal).sum()/ideal.sum()))
                out.append(result)
    data=dict(prior=a.prior,sideThresholdLocalX=.003,slots=release["vertexSlots"],unique=len(U),verticesPerSide=[int((~side).sum()),int(side.sum())],
              wholeHeadMin=min_head,geometryChecks=audits,metrics=out,source=release.get('source'),uniforms=lighting)
    a.out.write_text(json.dumps(data,separators=(',',':'))+'\n')
    passing=all(s['error']<=.1 and abs(s['bias'])<=.1 and s['minimumChannel']>=0 and s['wholeHeadMin']>=0 and s.get('cyclesError',0)<=.1 and abs(s.get('cyclesBias',0))<=.1 for s in out)
    print('Whole-head gate',passing,'worst normalized absolute',max(x['error'] for x in out),'minimum',min_head)
    if a.pack:
        if not passing:raise ValueError("Refusing to pack failed full-head radiometry")
        a.pack.mkdir(parents=True,exist_ok=True)
        mapping=np.fromfile(a.shell/"drawToSurface.bin","<u4");U[mapping].tofile(a.pack/"whole-head.f16")
        import hashlib
        raw_positions=positions[mapping].astype('<f4').tobytes()
        metadata=dict(vertexSlots=release['vertexSlots'],positionSHA256=hashlib.sha256(raw_positions).hexdigest(),
            coefficientsSHA256=hashlib.sha256((a.pack/'whole-head.f16').read_bytes()).hexdigest(),threshold=.003,states=lighting)
        (a.pack/"lighting.json").write_text(json.dumps(metadata,separators=(',',':')))


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    for key in ["registration","recipe","study","plans","transfer","shell","out"]:p.add_argument(key,type=Path)
    p.add_argument("--prior",choices=["none","common","common-and-local"],default="none")
    p.add_argument("--pack",type=Path)
    main(p.parse_args())
