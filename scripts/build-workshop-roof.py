"""Recover the roof's corrugation in metres and express the captured normals in that curved frame."""
import argparse
import hashlib
import json
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter1d

ROOT=Path(__file__).resolve().parents[1]
ASSET='worn_corrugated_iron'
WIDTH=1.8
COUNT=128
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache',type=Path)
    cache=parser.parse_args().cache
    cache.mkdir(exist_ok=True,parents=True)
    def request(url):
        req=urllib.request.Request(url,headers={'User-Agent':'BIOTA coastal materials'})
        return urllib.request.urlopen(req,timeout=60).read()
    urls=json.loads(request('https://api.polyhaven.com/files/'+ASSET))
    out=ROOT/'public/assets/workshop/roof'
    out.mkdir(parents=True,exist_ok=True)
    inputs={}
    for name in ['Diffuse','nor_gl','arm']:
        src=urls[name]['1k']['jpg']
        p=cache/(name+'.jpg')
        if not p.is_file():p.write_bytes(request(src['url']))
        b=p.read_bytes()
        if hashlib.md5(b).hexdigest()!=src['md5']:raise ValueError('Source checksum mismatch: '+name)
        inputs[name]={'url':src['url'],'providerMD5':src['md5'],'sha256':hashlib.sha256(b).hexdigest()}
    for source,filename in [('Diffuse','pigment.jpg'),('arm','response.jpg')]:
        (out/filename).write_bytes((cache/(source+'.jpg')).read_bytes())
    n=np.asarray(Image.open(cache/'nor_gl.jpg').convert('RGB')).astype(float)/127.5-1
    q=np.median(-n[:,:,0]/np.maximum(n[:,:,2],.12),axis=0)
    step=WIDTH/len(q)
    h=np.cumsum(q-q.mean())*step
    # Retain the across-sheet folds, removing metre-scale acquisition drift.
    h-=gaussian_filter1d(h,46,mode='wrap')
    x=np.arange(COUNT)*len(q)/COUNT
    height=np.interp(x-.5,np.arange(len(q)),h,period=len(q))
    slope=(np.roll(height,-1)-np.roll(height,1))/(2*WIDTH/COUNT)
    dq=np.interp(np.arange(len(q))+.5,x,slope,period=len(q))
    cos=1/np.sqrt(1+dq*dq)
    residual=np.stack([(n[:,:,0]+dq*n[:,:,2])*cos,n[:,:,1],(n[:,:,2]-dq*n[:,:,0])*cos],axis=2)
    residual/=np.linalg.norm(residual,axis=2,keepdims=True)
    rgb=np.uint8(np.clip(np.rint((residual+1)*127.5),0,255))
    Image.fromarray(rgb).save(out/'normal.png',compress_level=7)
    data={'asset':ASSET,'source':'https://polyhaven.com/a/'+ASSET,'license':'CC0-1.0','authors':['Jenelle van Heerden','Dimitrios Savva'],
          'widthMetres':WIDTH,'heightMetres':height.round(7).tolist(),'inputs':inputs,
          'textures':{p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(out.iterdir()) if p.is_file()}}
    (ROOT/'assets/workshop-roof.json').write_text(json.dumps(data,indent=2)+'\n',encoding='utf8')
if __name__=='__main__':main()
