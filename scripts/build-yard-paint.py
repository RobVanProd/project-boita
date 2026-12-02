"""Register worn parking paint to the photographed asphalt and the existing drain/shell deposits."""
import argparse
import hashlib
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
from urllib.request import Request, urlopen

ROOT=Path(__file__).resolve().parents[1]
SOURCE='https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/asphalt_02/asphalt_02_disp_1k.jpg'
SOURCE_SHA='9e651a0fdb6f9749e9cd7a85b0f470b76c4b1a96837bd7ff30fb5f6bea92d3f1'
WIDTH,HEIGHT=384,3072
X0,Z0,X1,Z1=-67.8,-50.2,-61.8,6.3

def smooth(lo,hi,x):
    v=np.clip((x-lo)/(hi-lo),0,1)
    return v*v*(3-2*v)

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('height_scan',type=Path)
    args=parser.parse_args()
    if not args.height_scan.exists():
        args.height_scan.parent.mkdir(exist_ok=True,parents=True)
        with urlopen(Request(SOURCE,headers={'User-Agent':'BIOTA material preparation'}),timeout=60) as r:
            args.height_scan.write_bytes(r.read())
    checksum=hashlib.sha256(args.height_scan.read_bytes()).hexdigest()
    if checksum!=SOURCE_SHA: raise ValueError('Asphalt height fingerprint changed')
    height=np.asarray(Image.open(args.height_scan).convert('L'),dtype=float)/255
    yard=json.loads((ROOT/'assets/service-yard.json').read_text())
    deposit=np.asarray(Image.open(ROOT/yard['response']['path']),dtype=float)[:,:,3]/255
    bounds=yard['boundsXZ']
    shape=(HEIGHT,WIDTH)
    area=np.zeros(shape,dtype=float)
    dx=(X1-X0)/WIDTH;dz=(Z1-Z0)/HEIGHT
    starts=np.r_[np.arange(-49,-11,2.75),np.arange(-3,8,2.75)]
    blocks={}
    for k,center in enumerate(starts):
        a=(-64.8 if k<14 else -64.7);length=5.15 if k<14 else 5.10
        rows=np.flatnonzero(abs(Z1-(np.arange(HEIGHT)+.5)*dz-center)<.072)
        cols=np.arange(WIDTH)
        for oy in [.125,.375,.625,.875]:
            for ox in [.125,.375,.625,.875]:
                x,z=np.meshgrid(X0+(cols+ox)*dx,Z1-(rows+oy)*dz)
                h=map_coordinates(height,[-z/3*height.shape[0]-.5,x/3*height.shape[1]-.5],order=1,mode='grid-wrap')
                gravel=map_coordinates(deposit,[(bounds[3]-z)/(bounds[3]-bounds[1])*deposit.shape[0]-.5,(x-bounds[0])/(bounds[2]-bounds[0])*deposit.shape[1]-.5],order=1,mode='nearest')
                mineral=np.clip(2*gravel-1,0,1)
                # Wheels turn in from the aisle. Abrasion removes pigment on
                # high aggregate first; protected paint gathers loose shell.
                aisle=smooth(a-1,a+length*.45,x)
                contact=aisle*(.58+.24*np.sin(2.3*x+.66*k)+.18*np.sin(5.9*x-.4*k))
                retention=1-smooth(.63-.19*contact,.84-.18*contact,h)
                edge=.0425+.0038*np.sin(19*x+k)+.003*np.sin(37*x-.7*k)
                inside=(abs(z-center)<edge)&(abs(x-a)<length/2)
                area[rows]+=inside*retention*(1-.85*mineral)/16
    values=np.uint8(np.rint(np.clip(area,0,1)*255))
    out=ROOT/'public/assets/site-surfaces/service-yard-paint.png'
    Image.fromarray(values).save(out,optimize=True)
    iy,ix=np.nonzero(values)
    for x,z,w in zip(np.floor(X0+(ix+.5)*dx).astype(int),np.floor(Z1-(iy+.5)*dz).astype(int),values[iy,ix]/255*dx*dz):
        key=f'{x},{z}';blocks[key]=blocks.get(key,0.)+w
    data={'source':SOURCE,'sourceSha256':checksum,'license':'CC0-1.0','yardResponseSha256':yard['response']['sha256'],
          'boundsXZ':[X0,Z0,X1,Z1],'dimensions':[WIDTH,HEIGHT],'lineWidthMetres':.085,'centersZ':starts.tolist(),
          'maskSha256':hashlib.sha256(out.read_bytes()).hexdigest(),'binderSRGB':'e0dfca',
          'coveredAreaMetres2':float(area.sum()*dx*dz),'areaPerSquareMetre':{k:round(float(v),7) for k,v in sorted(blocks.items())}}
    (ROOT/'assets/service-yard-paint.json').write_text(json.dumps(data,indent=2)+'\n',encoding='utf8')
    print(len(starts),'lines;',data['coveredAreaMetres2'],'square metres of visible paint')

if __name__=='__main__':main()

