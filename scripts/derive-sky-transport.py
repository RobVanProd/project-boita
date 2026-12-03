"""Derive cosine-integrated skylight, horizon radiance and a low-frequency cloud field
from the exact log-encoded upper hemispheres used for rendering. No camera/exposure fit."""
import json, math
from pathlib import Path
import numpy as np
from PIL import Image

root=Path(__file__).resolve().parents[1]
skies=json.loads((root/'assets/skies.json').read_text())
params={'noon':(.84,-.36),'sunset':(-.47,-.88),'wet':(-.62,-.69),'overcast':(-.38,-.44),'dusk':(-.42,-.90),'night':(-.65,.72)}
data={}


def downward_airlight(rgb, offset, irradiance):
    # Integrate a Henyey–Greenstein aerosol phase function over the decoded sky.
    # The uniform lower hemisphere is Lambertian ground with 15% reflectance.
    # Calibrate the extinction separately; this table is the in-scattered radiance.
    rows, cols = 32, 96
    y = (np.arange(rows) + .5) / rows
    azimuth = (np.arange(cols) + .5) * (2 * math.pi / cols)
    el = np.arccos(y) * 2 / math.pi
    h, w = rgb.shape[:2]
    row = np.minimum(h - 1, (el * h).astype(int))
    col = ((azimuth / (2 * math.pi) + offset) % 1 * w).astype(int)
    panorama = rgb[row[:,None], col[None,:]].reshape(-1,3)
    ground = np.broadcast_to(irradiance * .15 / math.pi, panorama.shape)
    radius = np.sqrt(1-y*y)[:,None]
    upper = np.stack([radius*np.cos(azimuth),np.broadcast_to(y[:,None],(rows,cols)),
                      radius*np.sin(azimuth)],axis=-1).reshape(-1,3)
    lower = upper * [1,-1,1]
    asymmetry = .65
    radiances = []
    for vertical in (0,.25,.5,.75,1.):
        direction = np.stack([np.sqrt(1-vertical*vertical)*np.cos(np.arange(8)*math.pi/4),
                              np.full(8,-vertical),
                              np.sqrt(1-vertical*vertical)*np.sin(np.arange(8)*math.pi/4)],axis=-1)
        def integrate(light, samples):
            phase = (1-asymmetry**2) / (1+asymmetry**2-2*asymmetry*(direction@samples.T))**1.5
            return phase @ light / (2*rows*cols)
        radiances.append((integrate(panorama,upper)+integrate(ground,lower)).round(6).tolist())
    return radiances


for name,p in skies.items():
    im=np.asarray(Image.open(root/p['path']).convert('RGB'),dtype=float)/255
    rgb=np.exp2(im*3)-1
    h,w=rgb.shape[:2]
    theta=(np.arange(h)+.5)*math.pi/(2*h)
    weights=np.sin(theta)*np.cos(theta)
    irradiance=(rgb.mean(axis=1)*weights[:,None]).sum(axis=0)*math.pi**2/h
    azimuth=math.atan2(params[name][1],params[name][0])
    offset=p['sunU']-azimuth/(2*math.pi)
    horizon=[]
    for sector in range(8):
        u=(sector/8+offset)%1
        cols=(np.arange(-w//32,w//32)+int(u*w))%w
        horizon.append(rgb[int(h*.92):int(h*.985),cols].mean(axis=(0,1)).round(5).tolist())
    # Chroma distinguishes blue openings from neutral cloud in a daylight photo.
    # This is a single thin layer at an assumed 1km, not recovered cloud depth.
    # Low-sun red light makes the cue unreliable, so use a uniform sheet there.
    cloud=np.ones((33,33))
    el=p['elevation']
    if name in ('noon','wet','overcast') and el>.24:
        b=rgb[:,:,2]; r=rgb[:,:,0]
        chroma=(b-r)/(b+r+.025)
        lo,hi=np.percentile(chroma[int(.12*h):int(.82*h)],[12,88])
        height=1000.
        for iz,z in enumerate(np.linspace(-1600,1600,33)):
            for ix,x in enumerate(np.linspace(-1600,1600,33)):
                sx=x+height*math.cos(azimuth)/math.tan(el); sz=z+height*math.sin(azimuth)/math.tan(el)
                u=(math.atan2(sz,sx)/(2*math.pi)+offset)%1
                v=math.atan2(math.hypot(sx,sz),height)*2/math.pi
                col=int(u*w);row=min(h-1,int(v*h))
                neighborhood=chroma[max(0,row-4):row+5,(np.arange(-5,6)+col)%w]
                cover=1-np.clip((np.median(neighborhood)-lo)/max(.01,hi-lo),0,1)
                cloud[iz,ix]=math.exp(-.60*cover)
        cloud/=cloud[16,16]
    data[name]={'skyIrradiance':irradiance.round(6).tolist(),'horizon':horizon,'downwardAirlight':downward_airlight(rgb,offset,irradiance),'cloudRatio':cloud.round(4).ravel().tolist()}
(root/'assets/sky-transport.json').write_text(json.dumps(data,separators=(',',':'))+'\n')
