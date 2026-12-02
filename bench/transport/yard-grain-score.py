"""Trace fixed bay pixels to the service-yard plane and compare their high frequencies with scanned aggregate."""
import argparse, hashlib, json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('control',type=Path);p.add_argument('candidate',type=Path);p.add_argument('out',type=Path)
a=p.parse_args()
root=Path(__file__).resolve().parents[2]
def linear(x):
    return np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)
def luminance(img):
    return linear(np.asarray(img.convert('RGB'),dtype=float)/255)@np.array([.2126,.7152,.0722])
photo=root/'public/assets/pbr/asphalt_02_diff_1k.jpg'
pigment=luminance(Image.open(photo))
pigment/=gaussian_filter(pigment,.025*pigment.shape[1]/3,mode='wrap')
pigment/=pigment.mean()
paint=json.loads((root/'assets/service-yard-paint.json').read_text())
controls=[json.loads((x/'holdouts.json').read_text()) for x in [a.control,a.candidate]]
out={'source':hashlib.sha256(photo.read_bytes()).hexdigest(),'bundles':[c['bundle'] for c in controls],'patch':{'x':[-65.3,-61.8],'z':[-21,-14],'excludePaintDistanceM':.24,'screenBorder':16,'detailFilterSigmaPixels':5},'views':{}}
for key in ['bay-edge-noon','bay-edge-wet']:
    states=[doc['poses'][key] for doc in controls]
    for field in ['camera','projection','sky','sun','wind','wetness','exposure','toneMapping','outputSpace']:
        if states[0][field]!=states[1][field]:raise ValueError('Mismatched '+field)
    imgs=[luminance(Image.open(x/(key+'.png'))) for x in [a.control,a.candidate]]
    h,w=imgs[0].shape
    yy,xx=np.mgrid[0:h,0:w];m=np.asarray(states[0]['camera']).reshape(4,4).T
    proj=np.asarray(states[0]['projection']).reshape(4,4).T
    # Unproject pixel centres; the production lot surface is an exact 2.69 m plane.
    view=np.stack((((xx+.5)/w*2-1)/proj[0,0],(1-2*(yy+.5)/h)/proj[1,1],-np.ones_like(xx)),axis=-1)
    ray=view@m[:3,:3].T;t=np.divide(2.69-m[1,3],ray[:,:,1],out=np.zeros_like(xx,dtype=float),where=abs(ray[:,:,1])>1e-10)
    x=m[0,3]+t*ray[:,:,0];z=m[2,3]+t*ray[:,:,2]
    mask=(t>0)&(x>-65.3)&(x< -61.8)&(z>-21)&(z< -14)&(yy>h*.58)&(xx>16)&(xx<w-16)&(yy<h-16)
    for center in paint['centersZ']:mask &= abs(z-center)>.24
    # Invert the texture upload's vertical flip in file coordinates.
    src=map_coordinates(pigment,[(-z/3%1)*pigment.shape[0]-.5,(x/3%1)*pigment.shape[1]-.5],order=1,mode='grid-wrap')
    def detail(values):
        logs=np.log(np.maximum(values,1e-4))
        return (logs-gaussian_filter(logs,5))[mask]
    grain=detail(src);results=[]
    for pixels in imgs:
        d=detail(pixels);results.append({'meanDisplayLinearLuma':pixels[mask].mean(),'detailRMS':(d@d/len(d))**.5,'correlationToScannedDetail':np.corrcoef(d,grain)[0,1]})
    out['views'][key]={'samples':int(mask.sum()),'control':results[0],'candidate':results[1]}
a.out.write_text(json.dumps(out,indent=2)+'\n')
