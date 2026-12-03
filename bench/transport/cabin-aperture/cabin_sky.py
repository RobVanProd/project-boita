"""Decode the frozen BIOTA upper-hemisphere sky and sample its cutout charts."""
import hashlib
from pathlib import Path

import numpy as np
from PIL import Image


def sha(b):
    return hashlib.sha256(b).hexdigest()


def texels(image, uv, t, nearest=False):
    m = np.asarray(t["matrix"]).reshape(3,3).T
    uv = uv @ m[:2,:2].T + m[:2,2]
    uv[:,1] = 1-uv[:,1] if t["flipY"] else uv[:,1]
    height,width = image.shape[:2]
    xy = uv * [width,height] - .5
    ij = np.floor(xy).astype(int)
    def address(v,n,mode):
        if mode==1000:return v%n
        if mode==1001:return np.clip(v,0,n-1)
        if mode==1002:return np.minimum(v%(2*n),2*n-1-v%(2*n))
        raise ValueError("Unknown texture wrap "+str(mode))
    def tap(dx,dy):
        return image[address(ij[:,1]+dy,height,t["wrapT"]),address(ij[:,0]+dx,width,t["wrapS"])]
    u,v=(xy-ij).T
    if nearest:return tap((u>=.5).astype(int),(v>=.5).astype(int))
    return ((1-u)*tap(0,0)+u*tap(1,0))*(1-v)+((1-u)*tap(0,1)+u*tap(1,1))*v


def sky(direction, cfg):
    f=Path("public"+cfg["skyFile"])
    if sha(f.read_bytes())!=cfg["skySHA256"]:raise ValueError("Mismatched HDR")
    im=np.asarray(Image.open(f).convert("RGB"),dtype=float)/255
    u=np.arctan2(direction[:,2],direction[:,0])/(2*np.pi)+cfg["azimuthTurns"]
    v=2*np.arccos(np.clip(direction[:,1],-1,1))/np.pi
    uv=np.stack((u,v),axis=1)
    t=dict(matrix=[1,0,0,0,1,0,0,0,1],flipY=False,wrapS=1000,wrapT=1001)
    e=np.stack([texels(im[:,:,k],uv,t) for k in range(3)],axis=1)
    return np.expm1(3*np.log(2)*e)*cfg["skyRadiance"]
