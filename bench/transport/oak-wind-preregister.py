import argparse
from pathlib import Path
import json,hashlib,numpy as np
from PIL import Image
parser=argparse.ArgumentParser(description='Register the 43 s oak before reading its native export.')
parser.add_argument('prior',type=Path)
parser.add_argument('output',type=Path)
parser.add_argument('--mask',type=Path,default=Path('docs/media/oak-gate/registration/overcast-bark.png'))
args=parser.parse_args()
r=args.prior;out=args.output;out.mkdir(exist_ok=True,parents=True);f=r/'registered/overcast';don=r/'donors/overcast-posed'
d=json.loads((don/'donors.json').read_text());doc=json.loads((f/'scene.json').read_text());blob=bytearray((f/'geometry.bin').read_bytes())
sha=lambda b:hashlib.sha256(b).hexdigest()
expected={'source':d['provenance']['commit'],'field':d['provenance']['fieldSHA256'],'weather':'overcast','sourceTime':42,'targetTime':43,'worldTimeSeconds':43,'wind':d['wind'],'previousEqualsCurrent':True,'geometry42':sha(blob),'parts':{}}
for j,key in enumerate(['wood','leaves']):
    obj=next(o for o in d['objects'] if o.get('stationPart')==key);g=d['geometries'][obj['geometry']]
    def attr(k):
        v=g['attrs'][k];return np.fromfile(don/v['file'],'<f4').reshape(-1,v['size'])
    ids=np.fromfile(don/g['indices'],'<u4');M=np.array(obj['world']).reshape(4,4).T@np.fromfile(don/obj['instances'],'<f4').reshape(4,4).T
    xyz=(attr('position')@M[:3,:3].T+M[:3,3]).astype('<f4').astype('f8')
    x,y,z=xyz.T;bend=attr('bend')[:,0].astype('f8');along=-.92*x+.38*z;across=.38*x+.92*z
    def pose(t):
        gust=.36*np.sin(along*.16-t*.91)+.22*np.sin(along*.053+across*.073-t*.36)+.48
        delta=(gust*bend*bend*.245+np.sin(along*1.35+y*.7-t*3.4)*bend*.026)*d['wind']
        return (xyz+delta[:,None]*[-.92,0,.38]).astype('<f4')[ids]
    a=doc['meshes'][j]['attributes']['position'];original=np.frombuffer(blob,'<f4',count=a['length'],offset=a['offset']).reshape(-1,3)
    assert np.array_equal(pose(42),original);nextpose=pose(43);delta=np.linalg.norm(nextpose-original,axis=1)
    expected['parts'][key]={'corners':len(original),'p50Metres':float(np.median(delta)),'p95Metres':float(np.quantile(delta,.95)),'maxMetres':float(delta.max())}
    original[:]=nextpose
expected['geometry43']=sha(blob)
mask_path=args.mask
mask=np.asarray(Image.open(mask_path))>0;roi=np.zeros_like(mask);roi[56:88,264:296]=True
Image.fromarray((roi*255).astype('u1')).save(out/'shutter-roi.png')
expected['fixedMask']={'sha256':sha(mask_path.read_bytes()),'pixels':int(mask.sum()),'upper':int(mask[:90].sum()),'lower':int(mask[90:].sum())}
expected['priorShutter']={'camera':'registered overcast','columns':'[264,296)','rows':'[56,88)','allPixels':1024,'originalWoodPixels':int((roi&mask).sum()),'sha256':sha((out/'shutter-roi.png').read_bytes())}
expected['physicalTarget']={'samplesPerSeed':4096,'independentSeeds':[17,83],'bounces':8,'denoise':False,'maxSeedMeanDifference':.01,'maxSeedNMAE':.05,'maxMeanBias':.10,'maxNMAE':.15,'normalizer':'max(mean reference scene-linear Rec.709 Y on exact fixed region, .01 * mean gray Y)'}
expected['coverageAccounting']='Primary whole/upper/lower retain all old sensor samples, including those changing object ID. Secondary breakdown uses the pre-score current Cycles and native wood masks, and reports vacated and entered pixels separately.'
(out/'preregistration.json').write_text(json.dumps(expected,indent=2)+'\n');print(expected['geometry43'],expected['priorShutter'])
