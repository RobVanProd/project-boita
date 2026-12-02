"""Pack camera-independent irradiance for the filterable WebGPU RGB9E5 format."""
import argparse,gzip,hashlib,json
from pathlib import Path
import numpy as np

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("source",type=Path)
p.add_argument("fixture",type=Path)
p.add_argument("out",type=Path)
p.add_argument("--mip-level",type=int,choices=(0,1,2,3),default=0,help="Box-filter the linear source radiance before RGB9E5 quantization")
a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
meta=json.loads((a.source/'lightmap.json').read_text())
meta['geometrySHA256']=hashlib.sha256((a.fixture/'geometry.bin').read_bytes()).hexdigest()
meta['channels']={}
source_size=meta['size']
meta.update(sourceSize=source_size,size=source_size//(2**a.mip_level),mipLevel=a.mip_level)
for k in ('sky','bounce','solar'):
    x=np.fromfile(a.source/f'wood-{k}.f16','<f2').reshape(source_size,source_size,3).astype('f4')
    for _ in range(a.mip_level):
        h=x.shape[0]//2
        x=x.reshape(h,2,h,2,3).mean(axis=(1,3))
    x=x.reshape(-1,3)
    if not np.isfinite(x).all() or x.min()<0 or x.max()>65408:raise ValueError(k)
    top=x.max(-1)
    exponent=np.floor(np.log2(np.maximum(top,2**-24))).astype(int)+16
    exponent=exponent.clip(0,31)
    exponent=np.minimum(31,exponent+(np.floor(top*np.exp2(24-exponent)+.5)>=512))
    mantissa=np.floor(x*np.exp2(24-exponent[:,None])+.5).clip(0,511).astype('<u4')
    encoded=mantissa[:,0]|(mantissa[:,1]<<9)|(mantissa[:,2]<<18)|(exponent.astype('<u4')<<27)
    decoded=mantissa*np.exp2(exponent[:,None]-24)
    error=float(np.max(np.abs(decoded-x)/np.maximum(x.max(1)[:,None],1e-5)))
    if error>.006:raise ValueError(f'RGB9E5 roundtrip {k}: {error}')
    data=gzip.compress(encoded.astype('<u4').tobytes(),compresslevel=5,mtime=0)
    (a.out/(k+'.rgb9e5.gz')).write_bytes(data)
    meta['channels'][k]={'compressedBytes':len(data),'maxRelativeChannelError':error,'sha256':hashlib.sha256(data).hexdigest(),
                         'rawSHA256':hashlib.sha256(encoded.astype('<u4').tobytes()).hexdigest()}
uv=(a.source/'wood-uv.f32').read_bytes()
(a.out/'uv.f32.gz').write_bytes(gzip.compress(uv,compresslevel=5,mtime=0))
meta['uvSHA256']=hashlib.sha256(uv).hexdigest()
(a.out/'manifest.json').write_text(json.dumps(meta,indent=2)+'\n',encoding='utf8')
print(meta['channels'])
