"""Supersample the captured oak geometry and raw alpha-cutout texture to localize mixed pixels."""
import argparse
import gzip
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates


def coverage(fixture, samples):
    document=json.loads((fixture/'scene.json').read_text())
    geometry=(fixture/'geometry.bin').read_bytes()
    width,height=320*samples,180*samples
    depth=np.full((height,width),np.inf,dtype='f4')
    target=np.zeros((height,width),dtype='u1')
    c=document['camera']
    transform=np.array(c['projection']).reshape(4,4).T@np.linalg.inv(np.array(c['world']).reshape(4,4).T)
    def attr(mesh,name):
        a=mesh['attributes'][name]
        return np.frombuffer(geometry,dtype='<f4',count=a['length'],offset=a['offset']).reshape(-1,a['itemSize'])
    for part,mesh in enumerate(document['meshes'][:2],start=1):
        pos=attr(mesh,'position')
        clip=pos@transform[:,:3].T+transform[:,3]
        screen=clip[:,:2]/clip[:,3,None]*[width/2,-height/2]+[width/2,height/2]
        mat=document['materials'][mesh['material']]
        uv=attr(mesh,'uv')
        if part==2:
            tex=document['textures'][mat['maps']['map']]
            alpha=np.asarray(Image.open(fixture/tex['filename']).convert('RGBA'))[:,:,3].astype('f4')/255
            assert tex['flipY'] and tex['matrix']==[1,0,0,0,1,0,0,0,1]
        for tri in np.arange(len(pos)).reshape(-1,3):
            pts=screen[tri];w=clip[tri,3]
            if w.min()<=0: continue
            x0,y0=np.maximum([0,0],np.floor(pts.min(0))).astype(int)
            x1,y1=np.minimum([width,height],np.ceil(pts.max(0))).astype(int)
            if x0>=x1 or y0>=y1:continue
            axes=(pts[1:]-pts[0]).T
            det=np.linalg.det(axes)
            if abs(det)<1e-9 or (part==1 and det>=0):continue
            yy,xx=np.mgrid[y0:y1,x0:x1]
            local=(np.stack([xx+.5,yy+.5],-1)-pts[0])@np.linalg.inv(axes).T
            b=np.concatenate([1-local.sum(-1,keepdims=True),local],-1)
            q=b/w
            z=1/np.maximum(q.sum(-1),1e-18)
            prev=depth[y0:y1,x0:x1]
            use=(b.min(-1)>=0)&(z<prev)
            if not np.any(use):continue
            if part==2:
                coords=(q[use]*z[use,None])@uv[tri]
                xx_uv=coords[:,0]*alpha.shape[1]-.5
                yy_uv=(1-coords[:,1])*alpha.shape[0]-.5
                passed=map_coordinates(alpha,[yy_uv,xx_uv],order=1,mode='grid-wrap',prefilter=False)>=mat['alphaTest']
                use[use]=passed
            prev[use]=z[use]
            target[y0:y1,x0:x1][use]=part
    return np.mean((target==1).reshape(180,samples,320,samples),axis=(1,3))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('run',type=Path);parser.add_argument('mask',type=Path);parser.add_argument('native_csv',type=Path);parser.add_argument('output',type=Path)
    args=parser.parse_args()
    fraction=coverage(args.run/'registered/overcast',8)
    mask=np.asarray(Image.open(args.mask))>0
    upper=mask&(np.arange(180)[:,None]<90)
    data=np.genfromtxt(gzip.open(args.native_csv,'rt'),delimiter=',',names=True)
    y=data['y'].astype(int);x=data['x'].astype(int)
    yref=np.zeros((180,320));yref[y,x]=data['reference']
    ysplit=np.zeros((180,320));ysplit[y,x]=data['splitresolvedclear']
    denominator=yref[upper].mean()
    out={'samplesPerPixel':64,'samples':'regular 8 x 8 centers; bark front faces, double-sided sprigs, top-mip bilinear photographic alpha, registered camera'}
    for name,cond in [('fullTreeWoodFootprint',fraction==1),('partialTreeWoodFootprint',(fraction>0)&(fraction<1)),('noTreeWoodFootprint',fraction==0)]:
        s=upper&cond
        out[name]={'pixels':int(s.sum()),'meanFraction':float(fraction[s].mean()) if s.any() else None,'resolvedNMAEOverWholeUpper':float(abs(ysplit-yref)[s].mean()/denominator) if s.any() else None}
    args.output.write_text(json.dumps(out,indent=2)+'\n')
