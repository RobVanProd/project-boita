"""Fit off the night-camera directions, holding the road camera distributions out completely."""
import contextlib,io
with contextlib.redirect_stdout(io.StringIO()):
    from compare import *
from scipy.optimize import least_squares
from itertools import product
def loadMaterial(file):
    raw=file.read_bytes()
    return np.frombuffer(raw,'<f8',offset=12).reshape(3,90,90,180)
def groundtruth(table, h,d,f):
    idx=(np.clip(np.floor(90*np.sqrt(h/90)).astype(int),0,89),np.clip(d.astype(int),0,89),np.clip(f.astype(int),0,179))
    return table[:,idx[0],idx[1],idx[2]].T*np.array([1,1.15,1.66])/1500
def directions(h,d,f):
    h,d,f=np.radians(h),np.radians(d),np.radians(f)
    H=np.column_stack([np.sin(h),h*0,np.cos(h)])
    A=np.column_stack([np.cos(h),h*0,-np.sin(h)])
    B=np.column_stack([h*0,h*0+1,h*0])
    D=(np.cos(f)[:,None]*A+np.sin(f)[:,None]*B)*np.sin(d)[:,None]
    V=H*np.cos(d)[:,None]-D;L=H*np.cos(d)[:,None]+D
    N=np.column_stack([h*0,h*0,np.ones_like(h)])
    return N,L,V
def model(N,coatN,L,V,color,rough,metal,coatstrength,coatrough,extraR=0):
    ndv=clip(dot(coatN,V));fcoat=.04+.96*np.exp2((-5.55473*ndv-6.98316)*ndv)
    scale=(1-coatstrength*fcoat)[:,None]
    base=color*(1-metal)/np.pi+ggx(N,L,V,rough+extraR,.04*(1-metal)+color*metal)
    coat=ggx(coatN,L,V,coatrough+extraR,.04)*coatstrength
    return base*scale+coat*(clip(dot(coatN,L))/clip(dot(N,L)).clip(min=1e-4))[:,None]
# Fix paint colour to production. Compare each finish's *angular shape* using a 25 degree
# normal-half reference. This deliberately prevents fitting the night screenshot or changing exposure.
hvals=[1,2,3,4,5,6,8,10,12,15,18,22,25,28,32]
dvals=[2,15,22,30,40,50]
fvals=[20,65,110,155]
coords=np.array(list(product(hvals,dvals,fvals)),float)
h,d,f=coords.T;N,LL,VV=directions(h,d,f)
_,Lref,Vref=directions(np.full(h.shape,25.),d,f)
body=albedo.mean(axis=0)
renderargs=(n,geom,L,view,body)
def evalargs(params): return model(*renderargs,*params,extraR=rough-.27)*E(n)
data={}
for file in sorted(p.glob('*.binary')):
    table=loadMaterial(file)
    ref=(groundtruth(table,np.full(h.shape,25.),d,f)@Y).clip(min=1e-6)
    brdf=groundtruth(table,h,d,f)@Y
    ok=(brdf>0)&(ref>0)
    norm=np.log(brdf[ok]/ref[ok])
    def residual(params):
        a=model(N,N,LL,VV,body,*params)@Y
        b=model(N,N,Lref,Vref,body,*params)@Y
        return np.log(a[ok]/b[ok])-norm
    # Cohort fits start from the existing hero and a second initial point; take lower objective.
    bounds=([.06,0,0,.04],[.9,1,1,.7])
    fits=[least_squares(residual,seed,bounds=bounds,loss='soft_l1',f_scale=.2) for seed in [[.27,.65,1,.14],[.45,.8,.4,.25]]]
    candidate=min(fits,key=lambda fit:fit.cost).x
    prediction=evalargs(candidate)
    measured=merl(file,geom)*E(geom)
    # Physical source and position are common to all comparison images; scale each measured
    # response to the unchanged native median shoulder only for this secondary shape control.
    angle=ang(dot(geom,H))
    mask=(angle>=24)&(angle<30)
    def anchor(samples): return np.median((samples@Y)[mask])
    anchor_native=anchor(direct)
    native=(direct@Y)/anchor_native
    measured_rel=(measured@Y)/anchor(measured)
    predicted=(prediction@Y)/anchor(prediction)
    def err(a,b): return np.abs(np.log(a/b))
    returnarg=lambda v: dict(median=float(np.expm1(np.median(v))),p90=float(np.expm1(np.quantile(v,.9))))
    data[file.stem]=dict(fitted=dict(zip(['baseRoughness','metalness','coatWeight','coatRoughness'],candidate)),offCameraTrainingCount=int(ok.sum()),offCameraTrainingLogRms=float(np.sqrt(np.mean(residual(candidate)**2))),inCameraNativeShapeError=returnarg(err(native,measured_rel)),inCameraCandidateShapeError=returnarg(err(predicted,measured_rel)),nativeToCandidateDose=error(direct,prediction),nativeToCandidateMeansWithin2Degrees=float((prediction@Y)[angle<2].mean()/(direct@Y)[angle<2].mean()),originalFarMeasuredRatio=float(anchor_native/anchor(measured)),candidateFarToNativeRatio=float(anchor(prediction)/anchor_native))
(p/'cross-validation.json').write_text(json.dumps(data,indent=2)+'\n')
print(json.dumps(data,indent=2))
