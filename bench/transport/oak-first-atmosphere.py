"""Audit the first atmospheric epoch using preserved native frames and a registered Cycles surface point."""
import argparse
import hashlib
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image
from exr import read_exr

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('current',type=Path)
parser.add_argument('prior',type=Path)
parser.add_argument('three_traa',type=Path,help='The registered r181 TRAANode.js')
parser.add_argument('output',type=Path)
args=parser.parse_args()
x,y=276,70
tile=np.s_[56:88,264:296]
W=np.array([.2126,.7152,.0722])

def json_file(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

def digest(path):
    with path.open('rb') as file:return hashlib.file_digest(file,'sha256').hexdigest()

def frame(directory,name):
    return np.fromfile(directory/(name+'.f32'),'<f4').reshape(180,320,4)

def same(a,b):
    delta=abs(a-b)
    return {'identicalRGBA':int(np.all(delta==0,axis=-1).sum()),'maxAbsolute':float(delta.max())}

def world_ray(u,v,inverse,world):
    direction=world[:3,:3]@(inverse@np.array([u/160-1,1-v/90,-1,1]))[:3]
    return direction/np.linalg.norm(direction)

def phase(page):
    return next(v for v in page['settings'] if v['name']=='mid')

def air_at(ray,horizon):
    horizontal=ray[[0,2]]/np.linalg.norm(ray[[0,2]])
    azimuth=np.arange(8)*np.pi/4
    weights=np.maximum(0,horizontal[0]*np.cos(azimuth)+horizontal[1]*np.sin(azimuth))**8
    return weights@horizon/weights.sum()

def apparent_distance(path):
    a=phase(json_file(path/'native.json'))
    world=np.array(a['camera']).reshape(4,4).T
    inverse=np.linalg.inv(np.array(a['projection']).reshape(4,4).T)
    ray=world_ray(x+.5,y+.5,inverse,world)
    air=air_at(ray,np.array(a['atmosphere']['horizonRGB']))
    sigma=a['atmosphere']['extinction']
    clear=frame(path,'mid-resolved-clear')[y,x,:3]
    fogged=frame(path,'mid-resolved')[y,x,:3]
    T=(fogged-air)/(clear-air)
    if not np.all((T>0)&(T<=1)):raise ValueError('The diagnostic inverse is undefined on this pixel')
    return {'foggedRGB':fogged.tolist(),'clearRGB':clear.tolist(),'airlightRGB':air.tolist(),
            'sigmaPerMetre':sigma,'apparentMetres':(-np.log(T)/sigma).tolist()}

def triangle_geometry(spec,blob,mesh,k,size):
    a=spec['meshes'][mesh]['attributes'][k]
    return np.frombuffer(blob,'<f4',count=a['length'],offset=a['offset']).reshape(-1,3,size).astype('f8')

def sample_alpha(image,uv):
    h,w=image.shape
    U,V=uv%1
    px,py=U*w-.5,(1-V)*h-.5
    ix,iy=int(np.floor(px)),int(np.floor(py));b,a=py-iy,px-ix
    return (1-b)*((1-a)*image[iy%h,ix%w]+a*image[iy%h,(ix+1)%w])+b*((1-a)*image[(iy+1)%h,ix%w]+a*image[(iy+1)%h,(ix+1)%w])

def intersect(direction,vertices,origin):
    e=vertices[:,1]-vertices[:,0];f=vertices[:,2]-vertices[:,0]
    p=np.cross(direction,f);den=(e*p).sum(-1);inv=np.divide(1,den,out=np.zeros_like(den),where=abs(den)>1e-10)
    offset=origin-vertices[:,0];q=np.cross(offset,e)
    u=(offset*p).sum(-1)*inv;v=(q*direction).sum(-1)*inv;t=(f*q).sum(-1)*inv
    ids=np.flatnonzero((abs(den)>1e-10)&(u>=0)&(v>=0)&(u+v<=1)&(t>0))
    return [(float(t[i]),int(i),float(u[i]),float(v[i])) for i in ids]

current,prior=args.current,args.prior
peakRaw=current/'held-a/overcast'
if np.any(frame(peakRaw,'mid-without-leaves')[y,x]!=0):raise ValueError('Expected the native empty G-buffer behind this leaf')
table={};errors={}
pairs=[
 ('oldUniform',prior/'array-pair/native-baseline/overcast',prior/'array-pair/native-split/overcast'),
 ('oldSky512',prior/'sky-trial/native-baseline/overcast',prior/'sky-trial/native-split/overcast'),
 ('currentRepeat',current/'held-a/overcast',current/'held-b/overcast'),
 ('currentThird',current/'held-a/overcast',current/'live-sun/overcast')]
for name,left,right in pairs:
    ml,mr=[json_file(d/'native.json') for d in [left,right]]
    a,b=phase(ml),phase(mr)
    assert a['surfaceTransfer']['enabled']==b['surfaceTransfer']['enabled']==0
    for key in ['camera','projection','atmosphere','atmospherePhase','cascades']:assert a[key]==b[key]
    assert ml['source']==mr['source'] and ml['bundle']==mr['bundle']
    entry={'bundle':ml['bundle'],'heroSHA256':ml['hashes']['geometry.bin'],
           'settingsSHA256':[digest(d/'native.json') for d in [left,right]],
           'jitterStart':a['atmospherePhase']['initialJitter'],'giStart':a['atmospherePhase']['ssgiPhase'][0],
           'initial':apparent_distance(left),'repeat':apparent_distance(right),'channels':{}}
    for key in ['mid-opaque','mid-resolved-clear','mid-resolved']:
        fc=[frame(d,key)[tile] for d in [left,right]]
        entry['channels'][key]=same(*fc)
        entry['channels'][key]['sourceSHA256']=[digest(d/(key+'.f32')) for d in [left,right]]
        if key=='mid-resolved':errors[name]=(fc[0][:,:,:3]-fc[1][:,:,:3])@W
    table[name]=entry

firstEpoch={}
for material in ['bare','attached']:
    directory=prior/'shutter'/material;meta=json_file(directory/'receipt.json')
    held=[next(s for s in meta['events'] if s['label']==name) for name in ['start','repeat-start','returned-settled']]
    for key in ['t','weather','wind','sun','camera','weight','screen','solar']:
        assert held[0][key]==held[1][key]==held[2][key],(material,key)
    ordered=[next(m for m in meta['motionReceipt'] if m['label']==state['label']) for state in held]
    assert all(m['phaseFrames']==64 and m['jitterStart']==0 and m['jitterIndex']==2 for m in ordered)
    record={'sourceSHA256':digest(directory/'receipt.json'),'nativeFramesPerEpoch':64,'actualJitterIndexStart':0,'actualJitterIndexEnd':2,'channels':{}}
    for channel in ['albedo','opaque','diffuse','velocity','resolved']:
        images=[frame(directory,evt['label']+'-'+channel)[tile] for evt in held]
        record['channels'][channel]={'startToRepeat':same(images[0],images[1]),
            'repeatToSettledReturn':same(images[1],images[2]),
            'sourceSHA256':[digest(directory/(evt['label']+'-'+channel+'.f32')) for evt in held]}
    firstEpoch[material]=record

specDir=current/'registered/overcast';spec=json_file(specDir/'scene.json');blob=(specDir/'geometry.bin').read_bytes()
world=np.array(spec['camera']['world']).reshape(4,4).T
inverse=np.linalg.inv(np.array(spec['camera']['projection']).reshape(4,4).T)
elev=[np.degrees(np.arcsin(world_ray(i,j,inverse,world)[1])) for i in [263.5,296.5] for j in [55.5,88.5]]
vecs=args.three_traa.read_text(encoding='utf-8').split('const _JitterVectors = [',1)[1].split('];',1)[0]
jitter=np.array([[int(a.replace(' ','')),int(b.replace(' ',''))] for a,b in re.findall(r'\[\s*(-?\s*\d+)\s*,\s*(-?\s*\d+)\s*\]',vecs)])[:-1]/16
assert len(jitter)==31
wood=triangle_geometry(spec,blob,0,'position',3);leaves=triangle_geometry(spec,blob,1,'position',3);uv=triangle_geometry(spec,blob,1,'uv',2)
leafMat=spec['materials'][spec['meshes'][1]['material']];atlasSpec=spec['textures'][leafMat['maps']['map']]
assert atlasSpec['flipY'] and atlasSpec['matrix']==[1,0,0,0,1,0,0,0,1]
alpha=np.asarray(Image.open(specDir/atlasSpec['filename']).convert('RGBA'))[:,:,3]/255
primary=[];envelope=[];rawAlpha=[]
for dx,dy in [(0,0),*jitter.tolist()]:
    direct=world_ray(x+.5+dx,y+.5+dy,inverse,world)
    trunks=intersect(direct,wood,world[:3,3]);assert not trunks
    hits=sorted(intersect(direct,leaves,world[:3,3]))
    distance,face,u,v=hits[0]
    coord=(1-u-v)*uv[face,0]+u*uv[face,1]+v*uv[face,2]
    primary.append(distance);envelope.extend(d for d,_,_,_ in hits);rawAlpha.append(sample_alpha(alpha,coord))
oldCam=prior/'reference/overcast/full-16-17'
withproof=json_file(oldCam/'render.json')
assert withproof['geometrySHA256']==table['oldSky512']['heroSHA256']
ref=read_exr(oldCam/'reference.exr');surface=np.array([ref['transport.Position.'+c][y,x] for c in 'XYZ'])
assert ref['transport.Object Index.X'][y,x]==2
eye=world[:3,3][[0,2,1]]*[1,-1,1]
output={'sensorXY':[x,y],'tileElevationDegrees':[min(elev),max(elev)],'activeFog':'Eight fixed horizontal sky sectors and exponential extinction. All rays point upward.',
 'independent42s':{'object':'station oak leaves','positionXYZBlender':surface.tolist(),'cameraXYZBlender':eye.tolist(),
 'euclideanMetres':float(np.linalg.norm(surface-eye)),'forwardDepthMetres':float(ref['transport.Depth.Z'][y,x]),'referenceSHA256':digest(oldCam/'reference.exr'),'samples':withproof['samples'],'seed':withproof['seed']},
 'independent43s':{'heroSHA256':digest(specDir/'geometry.bin'),'nativeTRAASourceSHA256':digest(args.three_traa),'centerAndJitterDirections':len(primary),'firstGeometricSheetRangeMetres':[min(primary),max(primary)],'allGeometricSheetsRangeMetres':[min(envelope),max(envelope)],'baseAlphaRange':[float(min(rawAlpha)),float(max(rawAlpha))],'alphaTest':leafMat['alphaTest'],'alphaScope':'Base atlas bilinear. Hardware anisotropic and authored mip coverage are separate.'},
 'comparisons':table,'oldErrorFieldPearson':float(np.corrcoef(errors['oldUniform'].ravel(),errors['oldSky512'].ravel())[0,1]),
 'samePageOrder':firstEpoch,'limitations':'Apparent distance inverts an atmospheric color equation on temporally resolved RGB. It is a consistency check, not a read of the native depth attachment. The archived first and repeated epochs also bracket diagnostic draws.'}
args.output.parent.mkdir(parents=True,exist_ok=True)
args.output.write_text(json.dumps(output,indent=2)+'\n',encoding='utf-8')
