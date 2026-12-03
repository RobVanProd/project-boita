"""Report independent convergence of the registered current street camera."""
import json,hashlib,sys,argparse
from pathlib import Path
import numpy as np
from PIL import Image
sys.path.insert(0,str(Path(__file__).resolve().parent))
from exr import read_exr,layer_rgb
p=argparse.ArgumentParser(description=__doc__);p.add_argument('run',type=Path);p.add_argument('--historical',type=Path);p.add_argument('--view',choices=['front','back','overcast'],default='front');args=p.parse_args();root=args.run;view=args.view
mask=np.asarray(Image.open(f'docs/media/oak-gate/registration/{view}-bark.png'))>0
proof=json.loads((root/f'{view}-aperture.json').read_text())
donors=json.loads((root/'donor-receipt.json').read_text())
assert proof['identical'] and len(proof['maxErrors'])==43
weights=np.array([.2126,.7152,.0722]);views=[]
for seed in [17,83]:
 dr=root/f'reference/{view}/wood-4096-{seed}';ref=json.loads((dr/'render.json').read_text());ga=json.loads((dr/'gray.json').read_text())
 assert ref['sourceManifestSHA256']==donors['sourceManifestSHA256'] and ref['sourceContentSHA256']==donors['contentSHA256']
 assert ref['seed']==seed and ref['samples']==4096 and ref['bounces']==8 and not ref['denoising'] and ref['spatialCloud'] and ref['sampleAperture']==proof['aperture']
 exr=read_exr(dr/'reference.exr');g=read_exr(dr/'gray.exr');assert np.all(exr['transport.Object Index.X'][mask]==1)
 assert g['transport.Object Index.X'].shape==(16,32) and np.all(g['transport.Object Index.X']==31000)
 views.append({'light':layer_rgb(exr,'Combined')@weights,'gray':(layer_rgb(g,'Combined')@weights).mean(),'graySHA':hashlib.sha256((dr/'gray.exr').read_bytes()).hexdigest(),
  'refSHA':hashlib.sha256((dr/'reference.exr').read_bytes()).hexdigest(),'s':ref['seconds']})
a,b=[v['light'] for v in views];gray=np.mean([v['gray'] for v in views]);mean=(a+b)/2
report={'source':donors['source']['commit'],'nativeSourceRegistration':json.loads((root/'registration.json').read_text())[view]['files']['geometry.bin'],'sourceManifestSHA256':donors['sourceManifestSHA256'],'sceneContentSHA256':donors['contentSHA256'],'fieldSHA256':donors['field']['decodedSHA256'],'aperture':proof['aperture'],'grayMean':gray,'grayRelativeSeedMeanDifference':abs(views[0]['gray']-views[1]['gray'])/gray,
 'seeds':[{k:v for k,v in row.items() if k!='light'} for row in views],'regions':{}}
for name,sel in [('whole',mask),('upper',mask&(np.arange(180)[:,None]<90)),('lower',mask&(np.arange(180)[:,None]>=90))]:
 y=mean[sel].mean();den=max(y,.01*gray);delta=(a-b)[sel]/den
 report['regions'][name]={'pixels':int(sel.sum()),'meanReferenceY':y,'seedMeanRelative':abs(delta.mean()),'seedNMAE':abs(delta).mean(),'converged':bool(abs(delta.mean())<.01 and abs(delta).mean()<.05)}
if args.historical:
    def terms(folder):
        x=read_exr(folder/'reference.exr')
        rgb=lambda name:layer_rgb(x,name)
        return {k:(rgb(kind+' Color')*rgb(kind+' '+how))@weights for k,kind,how in [
          ('diffuseDirect','Diffuse','Direct'),('diffuseIndirect','Diffuse','Indirect'),('glossyDirect','Glossy','Direct'),('glossyIndirect','Glossy','Indirect')]}|{'combined':rgb('Combined')@weights}
    old=[terms(args.historical/f'full-1024-{seed}') for seed in [17,83]]
    new=[terms(root/f'reference/{view}/wood-4096-{seed}') for seed in [17,83]]
    rows={}
    for name,sel in [('whole',mask),('upper',mask&(np.arange(180)[:,None]<90)),('lower',mask&(np.arange(180)[:,None]>=90))]:
        rows[name]={}
        for key in old[0]:
            h=float(np.mean([s[key][sel].mean() for s in old]));c=float(np.mean([s[key][sel].mean() for s in new]))
            rows[name][key]={'old':h,'current':c,'change':c-h}
    report['historicalChange']=rows
(root/f'{view}-reference-4096.json').write_text(json.dumps(report,indent=2)+'\n')
print(report['regions'])
