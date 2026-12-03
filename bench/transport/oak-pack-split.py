"""Pack signed ambient inputs and distinct solar chromaticity/energy scales. No renderer."""
import argparse,gzip,hashlib,json,shutil
from pathlib import Path
import numpy as np
Y=np.array([.2126,.7152,.0722],dtype=np.float32)
def rgb9(data):
    if not np.isfinite(data).all(): raise ValueError("Undefined coefficient")
    offset=np.minimum(data.min(axis=(0,1)),0)
    x=data-offset
    if x.max()>65408:raise ValueError("RGB9E5 coefficient exceeds available range")
    e=np.maximum(0,np.floor(np.log2(np.maximum(x.max(-1),2.0**-24)))+16).astype(np.int32)
    e=np.minimum(31,e+(np.floor(x.max(-1)*np.exp2(24-e)+.5)>=512))
    m=np.floor(x*np.exp2(24-e[...,None])+.5).clip(0,511).astype('<u4')
    encoded=m[:,:,0]|(m[:,:,1]<<9)|(m[:,:,2]<<18)|(e.astype('<u4')<<27)
    back=(m*np.exp2(e[...,None]-24)+offset).astype('<f4')
    return encoded,back,offset
def raw(d):return hashlib.sha256(d).hexdigest()
def levels(source,side):
    w=source.shape[0]
    return source.reshape(side,w//side,side,w//side,3).mean((1,3),dtype='float32')
def pack(source,fixture,field,out,sky_size=256):
    out.mkdir(parents=True,exist_ok=True)
    j=json.loads((source/'lightmap.json').read_text());orig=j['size'];assert orig==2048
    content=gzip.decompress(field.read_bytes());fd=raw(content)
    if j['worldDonors']['provenance']['fieldSHA256']!=fd:raise ValueError('The surface transport was baked against a different street field')
    geometry=(fixture/'geometry.bin').read_bytes();uv=(source/'wood-uv.f32').read_bytes()
    assert raw(uv)==j['uvSHA256']
    info=json.loads((fixture/'scene.json').read_text())
    if sky_size!=256 and info['lighting']['weather']!='overcast':raise ValueError('The larger sky control is registered for overcast only')
    sun=np.asarray(info['lighting']['sun']['color']);sun/=sun@Y
    j.update(size=256,sourceSize=orig,mipLevel=3,encoding='solar-r16f-1024-low-rgb9e5-256',geometrySHA256=raw(geometry),fieldSHA256=fd,zeroEnergyHue=sun.tolist(),channels={})
    if sky_size!=256:j['encoding']='solar-r16f-1024-low-rgb9e5-256-scales'
    for name in ['sky','bounce','solar']:
        a=np.memmap(source/('wood-'+name+'.f16'),mode='r',dtype='<f2',shape=(orig,orig,3))
        v=levels(a,sky_size if name=='sky' else 256)
        encoded,decoded,offset=rgb9(v)
        def save(key,file,data,ref,result,bias):
            diff=result-ref
            payload=data.tobytes();compress=gzip.compress(payload,compresslevel=5,mtime=0)
            (out/file).write_bytes(compress)
            return {'file':file,'rawSHA256':raw(payload),'sha256':raw(compress),'rawBytes':len(payload),'compressedBytes':len(compress),'size':ref.shape[0],
                'maxAbsoluteError':float(abs(diff).max()),'meanSignedError':float(diff.mean()),'meanAbsoluteError':float(abs(diff).mean()),'offset':bias,'sourceSHA256':raw((source/('wood-'+name+'.f16')).read_bytes())}
        j['channels'][name]=save(name,name+'.rgb9e5.gz',encoded,v,decoded,offset.tolist())
        if name=='solar':
            energy=levels(a,1024)@Y;half=energy.astype('<f2')
            j['channels']['solarEnergy']=save('solarEnergy','solar-energy.r16f.gz',half,energy,half.astype('f4'),0)
    (out/'uv.f32.gz').write_bytes(gzip.compress(uv,compresslevel=5,mtime=0))
    j['sizeReceipt']={'coefficientsRawBytes':sum(k['rawBytes'] for k in j['channels'].values()),'coefficientsGzipBytes':sum(k['compressedBytes'] for k in j['channels'].values()),'uvRawBytes':len(uv),'uvGzipBytes':(out/'uv.f32.gz').stat().st_size}
    (out/'manifest.json').write_text(json.dumps(j,indent=2)+'\n')
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for arg in ('source','fixture','field','out'):p.add_argument(arg,type=Path)
    p.add_argument('--sky-size',type=int,choices=(256,512,1024),default=256)
    a=p.parse_args();pack(a.source,a.fixture,a.field,a.out,a.sky_size)
