from pathlib import Path
import json,gzip,hashlib,csv,math
from PIL import Image
import numpy as np
import os
docs=Path(__file__).resolve().parents[3]/"docs/media/hero-paint"
p=Path(os.environ["BIOTA_PAINT_STUDY"]).resolve()
p.mkdir(parents=True,exist_ok=True)
fixture=json.loads(gzip.decompress((docs/"fixture.json.gz").read_bytes()))
array=np.load(docs/"native-samples.npz")
w={"camera":fixture["camera"]};lamp=fixture["follower"]
a=[{"point":xyz,"normal":n,"face":t,"material":"carconcept-Paint 1 Carmine"} for xyz,n,t in zip(array["rayPoint"],array["rayNormal"],array["rayFace"])]
U=lambda x:x/np.linalg.norm(x,axis=-1,keepdims=True).clip(min=1e-15)
dot=lambda a,b:np.einsum('ij,ij->i',a,b)
clip=lambda x:np.clip(x,0,1)
Q=lambda v:dict(zip(['min','p10','p50','p90','p99','max'],[float(x) for x in np.percentile(v,[0,10,50,90,99,100])]))
Y=np.array([.2126,.7152,.0722])
def load(name):
    return array[name].astype(float)
assert len(a)==1680 and all(row['material']=='carconcept-Paint 1 Carmine' for row in a)
pose=load('position');assert np.all(pose[:,3]>.99)
point=pose[:,:3];n=U(load('normals')[:,:3]);geom=U(np.array([r['normal'] for r in a]));face=U(np.array([r['face'] for r in a]))
view=U(np.array(w['camera'][12:15])-point);L=U(np.array(lamp['p'])-point);H=U(view+L)
albedo=load('albedo')[:,:3]; rough=load('roughness')[:,0]
col=np.array(lamp['color']);direct=load('mode-0-all')[:,:3]-load('mode-0-noFollower')[:,:3]
baseDiff=load('mode-0-all-lampDiffuse')[:,:3]-load('mode-0-noFollower-lampDiffuse')[:,:3]
coat=load('mode-0-all-lampCoat')[:,:3]-load('mode-0-noFollower-lampCoat')[:,:3]
baseSpec=direct-baseDiff-coat
center = np.array(lamp['p'])
forward = U(np.array(lamp['target']) - center)
right = U(np.cross(forward, [0, 1, 0]))
up = np.cross(right, forward)
lens_offset = right * lamp['halfSpacing']


def smoothstep(value, lower, upper):
    t = clip((value - lower) / (upper - lower))
    return t * t * (3 - 2 * t)


def beam_distribution(relative):
    z = relative @ forward
    azimuth = (relative @ right) / z - .0175
    elevation = (relative @ up) / z
    core = 1 + (azimuth / .115) ** 2 + ((elevation + .035) / .045) ** 2
    shoulder = 1 + (azimuth / .31) ** 2 + ((elevation + .035) / .12) ** 2
    cutoff = 1 - .987 * smoothstep(elevation, -.023, .012)
    return (.86 / core**2 + .14 / shoulder**2) * cutoff


def receiver_attenuation(relative, normal):
    distance = np.linalg.norm(relative, axis=1)
    cone = smoothstep((relative @ forward) / distance, np.cos(.68), np.cos(.68 * (1 - .28)))
    distance_falloff = np.maximum(0, 1 - (distance / 62)**4)**2 / distance**2
    return cone * distance_falloff * clip(dot(normal, -U(relative)))


def E(zN):
    relative = point - center
    beam = (beam_distribution(relative + lens_offset) + beam_distribution(relative - lens_offset)) / 2
    return (lamp['cd'] * receiver_attenuation(relative, zN) * beam)[:, None] * col


def split_lens_reflection(normal, surface_roughness, fresnel, irradiance):
    relative = [point - (center - lens_offset), point - (center + lens_offset)]
    weights = [beam_distribution(ray) * receiver_attenuation(ray, normal) for ray in relative]
    total = sum(weights)
    if np.any(total <= 0) or not np.isfinite(total).all():
        raise ValueError('The registered receiver must receive light from the pair.')
    # Isolate directional response by retaining the original per-pixel dose for each layer.
    return irradiance * sum(
        (weight / total)[:, None] * ggx(normal, -U(ray), view, surface_roughness, fresnel)
        for ray, weight in zip(relative, weights, strict=True)
    )
def ggx(n,L,V,rough,F0):
    h=U(L+V); nv=clip(dot(n,V)); nl=clip(dot(n,L)); nh=clip(dot(n,h)); vh=clip(dot(V,h)); a2=rough**4
    D=a2/(np.pi*(1-nh**2+nh**2*a2)**2); vis=.5/np.maximum(1e-8,nl*np.sqrt(a2+(1-a2)*nv**2)+nv*np.sqrt(a2+(1-a2)*nl**2))
    fres=F0+(1-F0)*np.exp2((-5.55473*vh-6.98316)*vh)[:,None]
    return (D*vis)[:,None]*fres
def merlAngles(n, L, V):
    H=U(L+V);th=np.arccos(clip(dot(H,n)));td=np.arccos(clip(dot(H,L)))
    tangent=U(np.cross(n,H)); dxx=dot(L,np.cross(tangent,H)); dyy=dot(L,tangent)
    ph=np.arctan2(dyy,dxx)%np.pi
    return th,td,ph
def merl(file,zN):
    raw=file.read_bytes(); dims=np.frombuffer(raw,'<i4',count=3); assert list(dims)==[90,90,180]
    values=np.frombuffer(raw,'<f8',offset=12).reshape(3,90,90,180)
    th,td,ph=merlAngles(zN,L,view)
    idx=[np.clip(np.floor(q).astype(int),0,last) for q,last in [(90*np.sqrt(th/(np.pi/2)),89),(td/(np.pi/2)*90,89),(ph/np.pi*180,179)]]
    res=values[:,idx[0],idx[1],idx[2]].T*np.array([1,1.15,1.66])/1500
    assert np.all(res>=0)
    return res
def ystats(value):
    y=value@Y
    return dict(mean=float(y.mean()),quantiles=Q(y),meanRGB=list(value.mean(axis=0)),above2=float(np.mean(y>2)),above4=float(np.mean(y>4)),above8=float(np.mean(y>8)))
def error(act,pred):
    A=act@Y;B=pred@Y
    return dict(meanRatio=float(B.mean()/A.mean()),normalizedL1=float(np.sum(abs(B-A))/np.sum(abs(A))),correlation=float(np.corrcoef(A,B)[0,1]))
ang=lambda x:np.degrees(np.arccos(np.clip(x,-1,1)))
out=dict(pixelCount=len(a),JitOrPoseDistanceToOriginalM=Q(np.linalg.norm(point-np.array([r['point'] for r in a]),axis=1)),normalDegrees=Q(ang(dot(n,geom))),facetShadingDegrees=Q(ang(dot(geom,face))),halfNormalDegrees=Q(ang(dot(geom,H))),lightViewDegrees=Q(ang(dot(view,L))),lux=Q(E(n)@Y),native=ystats(direct),diffuse=ystats(baseDiff),baseSpec=ystats(baseSpec),coat=ystats(coat),measured={})
spec=E(n)*ggx(n,L,view,rough,.04*(1-.65)+albedo*.65)*.96
coatGuess=E(geom)*ggx(geom,L,view,rough-.27+.14,.04)
out['GGXControlBase']=error(baseSpec,spec);out['GGXControlCoat']=error(coat,coatGuess)
out['diffuseReconstruction']=error(baseDiff,E(n)*albedo*(1-.65)*.96/np.pi)

diffuse = E(n) * albedo * (1 - .65) * .96 / np.pi
split_spec = split_lens_reflection(n, rough, .04 * (1 - .65) + albedo * .65, E(n) * .96)
split_coat = split_lens_reflection(geom, rough - .27 + .14, .04, E(geom))
center_total = diffuse + spec + coatGuess
split_total = diffuse + split_spec + split_coat
out['twoLensFixedDose'] = {
    'centerReconstructionAgainstNative': error(direct, center_total),
    'base': error(spec, split_spec),
    'coat': error(coatGuess, split_coat),
    'combined': error(center_total, split_total),
    'combinedP99Ratio': float(np.percentile(split_total @ Y, 99) / np.percentile(center_total @ Y, 99)),
}

def intervals(angles,val):
    out=[]
    for lo,hi in [(0,2),(2,4),(4,8),(8,12),(12,18),(18,24),(24,32)]:
        valid=(angles>=lo)&(angles<hi)
        if np.count_nonzero(valid):out.append([lo,hi,int(np.sum(valid)),float(np.mean(val[valid]@Y))])
    return out
theta=ang(dot(geom,H));out['nativeAngleBins']=intervals(theta,direct)
for file in sorted(p.glob('*.binary')):
    y=E(geom)*merl(file,geom);sh=E(n)*merl(file,n)
    out['measured'][file.stem]=dict(angularDose=ystats(y),angularBins=intervals(theta,y),nativeRelative=error(direct,y),shadingVsGeometric=error(y,sh))
(p/'retrofit.json').write_text(json.dumps(out,indent=2)+'\n')
print(json.dumps({k:out[k] for k in ['normalDegrees','facetShadingDegrees','JitOrPoseDistanceToOriginalM','halfNormalDegrees','lightViewDegrees','GGXControlBase','GGXControlCoat','diffuseReconstruction','nativeAngleBins','twoLensFixedDose']},indent=1))
for k,v in out['measured'].items():print(k,v['nativeRelative'],v['angularBins'])
