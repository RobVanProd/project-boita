"""Verify split-solar coefficients, dark pixels, UV identity and current source provenance."""
import argparse,gzip,hashlib,json
from pathlib import Path
import numpy as np
from scipy.ndimage import map_coordinates
p=argparse.ArgumentParser(description=__doc__);p.add_argument('run',type=Path);p.add_argument('--view',choices=['front','back','overcast'],default='front');a=p.parse_args();r=a.run
read=lambda d:json.loads(d.read_text())
sha=lambda b:hashlib.sha256(b).hexdigest();Y=np.array([.2126,.7152,.0722])
full=read(r/'chart/lightmap.json');base=read(r/'uniform/manifest.json');split=read(r/'split/manifest.json');ref=read(r/f'{a.view}-reference-4096.json')
assert all(x['worldDonors']['sourceManifestSHA256']==ref['sourceManifestSHA256'] for x in [full,base,split])
assert all(x['worldDonors']['provenance']['fieldSHA256']==ref['fieldSHA256'] for x in [full,base,split])
assert base['geometrySHA256']==split['geometrySHA256']==ref['nativeSourceRegistration']['currentSHA256']
uv=(r/'chart/wood-uv.f32').read_bytes();assert sha(uv)==full['uvSHA256']==base['uvSHA256']==split['uvSHA256']
for tag in ('uniform','split'):assert gzip.decompress((r/tag/'uv.f32.gz').read_bytes())==uv
N=1024;src=np.memmap(r/'chart/wood-solar.f16',mode='r',dtype='<f2',shape=(2048,2048,3)).reshape(N,2,N,2,3).mean((1,3),dtype='f4')
light=src@Y;nx=np.indices((N,N),dtype='f4');coords=(nx+.5)*.25-.5
def decode(k):
 ch=split['channels'][k];buff=gzip.decompress((r/'split'/ch['file']).read_bytes());assert sha(buff)==ch['rawSHA256']
 if k=='solarEnergy':return np.frombuffer(buff,'<f2').reshape(N,N).astype('f4')
 packed=np.frombuffer(buff,'<u4').reshape(256,256);exponent=(packed>>27).astype('i4')-24
 raw=np.stack([((packed>>x)&511)*np.exp2(exponent) for x in [0,9,18]],-1)+ch['offset']
 return np.stack([map_coordinates(raw[:,:,i],coords,order=1,mode='nearest') for i in range(3)],-1)
energy=decode('solarEnergy');coarse=decode('solar');lo=coarse@Y
color=np.divide(coarse,lo[:,:,None],out=np.zeros_like(coarse),where=lo[:,:,None]>0)
color[lo==0]=split['zeroEnergyHue'];recon=color*energy[:,:,None]
black=light==0;nonzero=~black
def spectrum(mask):
 if not mask.any():return {'count':0}
 diff=recon[mask]-src[mask];return {'count':int(mask.sum()),'meanAbsoluteRGB':abs(diff).mean(axis=0).tolist(),'maxAbsoluteRGB':float(abs(diff).max()),'meanSignedY':float((diff@Y).mean())}
def budget(d,j):
 channels=j['channels'];files=[r/d/k.get('file',tag+'.rgb9e5.gz') for tag,k in channels.items()]
 return {'samplingTextures':len(files),'rawCoefficientBytes':sum(len(gzip.decompress(q.read_bytes())) for q in files),'gzipCoefficientBytes':sum(q.stat().st_size for q in files),'uvGzipBytes':(r/d/'uv.f32.gz').stat().st_size,'manifestBytes':(r/d/'manifest.json').stat().st_size,'totalPackageBytes':sum(f.stat().st_size for f in (r/d).iterdir() if f.is_file())}
proof={'source':ref['source'],'sourceManifestSHA256':ref['sourceManifestSHA256'],'streetContentSHA256':ref['sceneContentSHA256'],'decodedFieldSHA256':ref['fieldSHA256'],'geometrySHA256':base['geometrySHA256'],'chartUVSHA256':sha(uv),'cornerCount':len(uv)//8,
 'samples':full['samples'],'sourceMapSHA256':{k:sha((r/'chart'/f'wood-{k}.f16').read_bytes()) for k in ['sky','bounce','solar']},
 'areaFilter':{'source':2048,'lowEdge':256,'solarEnergyEdge':1024},'allSourceTexels':N*N,'darkExact':spectrum(black),'lit':spectrum(nonzero),
 'falseNonzeroDarkReturns':int(np.count_nonzero(np.any(recon[black]!=0,axis=1))),'nonzeroSourceRoundedToZero':int(np.count_nonzero(nonzero&(energy==0))),'maxVanishedSourceY':float(light[nonzero&(energy==0)].max(initial=0)),'fractionOfSourceEnergyVanished':float(light[nonzero&(energy==0)].sum()/light.sum()),'maxFallbackY':float(energy[(energy>0)&(lo==0)].max(initial=0)),'positiveEnergyWithoutCoarseHue':int(np.count_nonzero((energy>0)&(lo==0))),
 'maxNormalizationError':float(np.max(abs(recon@Y-energy))),'uniform':budget('uniform',base),'split':budget('split',split)}
assert proof['falseNonzeroDarkReturns']==0 and proof['maxNormalizationError']<1e-6
(r/'packed-receipt.json').write_text(json.dumps(proof,indent=2)+'\n')
print(json.dumps(proof))
