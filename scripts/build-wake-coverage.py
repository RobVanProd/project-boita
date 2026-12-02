"""Extract a repeatable bubble-coverage estimate from a photographed propeller wake.

The source and its cropped derivative are licensed CC BY 3.0 NL. Run with
the original Rijkswaterstaat JPEG as the first argument from the repo root.
"""
from io import BytesIO
from pathlib import Path
import hashlib
import sys

import numpy as np
from PIL import Image

EXPECTED = '3dcfd56a99e30671ef1b5fee861beb157d6890d99d0ff3953da3b02e0678ffa8'
source = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(source).hexdigest() != EXPECTED:
    raise ValueError('Expected original Rijkswaterstaat Propeller-wake.jpg')
photo = Image.open(BytesIO(source)).convert('RGB')
# Image-space quadrilateral ordered top-left, bottom-left, bottom-right, top-right.
# Restrict the sample to the water surface above the near handrail.
crop = photo.transform((768,384), Image.Transform.QUAD,
                       (2050,1070,2020,1310,3310,1340,3100,1070), Image.Resampling.BICUBIC)
rgb = np.asarray(crop, dtype=np.float32)/255
linear = np.where(rgb <= .04045, rgb/12.92, ((rgb+.055)/1.055)**2.4)
luma = linear @ np.array([.2126,.7152,.0722])
# The darkest and brightest resolved areas give empirical clear-water and
# bright-foam endpoints. The resulting scalar carries no photographed colour.
water, foam = np.quantile(luma,[.10,.975])
coverage = np.clip((luma-water)/(foam-water),0,1)
def tile_axis(img, length):
    w = .5-.5*np.cos(np.linspace(0,np.pi,length))
    strip = img[:,-length:]*(1-w)+img[:,:length]*w
    return np.concatenate((strip,img[:,length:-length]),axis=1)
tile = tile_axis(tile_axis(coverage,96).T,48).T
target = Path('public/assets/water/wake-coverage.png')
target.parent.mkdir(parents=True,exist_ok=True)
Image.fromarray(np.rint(tile*255).astype('uint8')).resize((512,256),Image.Resampling.LANCZOS).save(target,optimize=True)
print(target, 'linear endpoints', water, foam, 'mean coverage', tile.mean())
