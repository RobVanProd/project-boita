"""Integrate the thresholded original alpha into one coverage value per source texel."""
import argparse
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("source",type=Path)
p.add_argument("output",type=Path)
p.add_argument("--threshold",type=float,default=.28)
p.add_argument("--quadrature",type=int,default=8)
a=p.parse_args()
alpha=np.asarray(Image.open(a.source).convert("RGBA"))[...,3].astype(np.float32)/255
coverage=np.zeros_like(alpha)
rows,cols=np.indices(alpha.shape,dtype=np.float32)
offsets=(np.arange(a.quadrature,dtype=np.float32)+.5)/a.quadrature-.5
for y in offsets:
    for x in offsets:
        coverage+=map_coordinates(alpha,[rows+y,cols+x],order=1,mode="grid-wrap")>a.threshold
coverage/=a.quadrature**2
a.output.parent.mkdir(parents=True,exist_ok=True)
Image.fromarray(np.round(255*coverage).astype(np.uint8)).save(a.output)
print(alpha.shape,float(coverage.mean()))
