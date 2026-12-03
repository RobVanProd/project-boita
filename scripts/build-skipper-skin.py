"""Bake close-cropped hair into the attributed Lee Perry-Smith scalp UVs.

Run from the repository root. The lossless output retains the decoded facial
photograph outside the hair mask, including the eyebrows, ear and beard.
"""
from pathlib import Path
import json
import struct

import numpy as np
from PIL import Image

assets = Path("public/assets/driver")
glb = (assets / "LeePerrySmith.glb").read_bytes()
size = struct.unpack_from("<I", glb, 12)[0]
model = json.loads(glb[20 : 20 + size])
binary = glb[28 + size :]


def accessor(index):
    field = model["accessors"][index]
    view = model["bufferViews"][field["bufferView"]]
    width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[field["type"]]
    dtype = np.dtype({5123: "<u2", 5126: "<f4"}[field["componentType"]])
    return np.ndarray(
        (field["count"], width), dtype, binary,
        view.get("byteOffset", 0) + field.get("byteOffset", 0),
        (view.get("byteStride", width * dtype.itemsize), dtype.itemsize),
    )


primitive = model["meshes"][0]["primitives"][0]
positions = accessor(primitive["attributes"]["POSITION"]) * .047 + [.003, -.071, -.009]
uvs = accessor(primitive["attributes"]["TEXCOORD_0"]).copy()
faces = accessor(primitive["indices"]).reshape(-1, 3)
base = np.asarray(Image.open(assets / "Map-COL.jpg").convert("RGB"))
height, width = base.shape[:2]
uvs[:, 0] *= width - 1
uvs[:, 1] = (1 - uvs[:, 1]) * (height - 1)
mask = np.zeros((height, width), np.float32)
temple = np.zeros_like(mask)
covered = np.zeros(mask.shape,dtype=bool)
for indices in faces:
    xyz, uv = positions[indices], uvs[indices]
    x0, y0 = np.maximum(0, np.floor(uv.min(axis=0)).astype(int) - 1)
    x1, y1 = np.minimum([width, height], np.ceil(uv.max(axis=0)).astype(int) + 2)
    yy, xx = np.mgrid[y0:y1, x0:x1]
    a, b = uv[1] - uv[0], uv[2] - uv[0]
    det = a[0]*b[1] - a[1]*b[0]
    if abs(det) < .001 or xx.size == 0:
        continue
    dx, dy = xx-uv[0, 0], yy-uv[0, 1]
    v = (dx*b[1]-dy*b[0])/det
    w = (a[0]*dy-a[1]*dx)/det
    inside = (v >= 0) & (w >= 0) & (v+w <= 1)
    if not np.any(inside):
        continue
    covered[y0:y1,x0:x1] |= inside
    if xyz[:,1].max() < -.069:
        continue
    x,y,z = (xyz[0] + v[...,None]*(xyz[1]-xyz[0]) + w[...,None]*(xyz[2]-xyz[0])).transpose(2,0,1)
    angle = np.arctan2(x-.003,z+.006)
    front = (1+np.cos(angle))*.5
    sideburn = .014*np.exp(-((np.abs(angle)-1.20)/.18)**2)
    hairline = -.061+.140*front**1.65-sideburn + .0014*np.sin(16*angle)
    coverage = np.clip((y-hairline)/.014,0,1)
    ear = np.clip((np.abs(x-.003)-.071)/.009,0,1)*np.clip((.023-y)/.008,0,1)*np.clip((.043-np.abs(z+.005))/.012,0,1)
    coverage *= 1-ear
    mask[y0:y1,x0:x1][inside] = coverage[inside]
    temple[y0:y1,x0:x1][inside] = (1-np.abs(np.cos(angle)))[inside]

# The back of the head crosses a UV island boundary. Extend only into the
# unused atlas gutter so bilinear filtering and generated mips sample the cut.
for _ in range(14):
    prev = covered.copy()
    for dy, dx in [(0,-1), (0,1), (-1,0), (1,0)]:
        neighbour = np.roll(prev,(dy,dx),(0,1))
        if dy==1: neighbour[0,:]=False
        if dy==-1: neighbour[-1,:]=False
        if dx==1: neighbour[:,0]=False
        if dx==-1: neighbour[:,-1]=False
        add = neighbour & ~covered
        mask[add] = np.roll(mask,(dy,dx),(0,1))[add]
        temple[add] = np.roll(temple,(dy,dx),(0,1))[add]
        covered[add] = True

rng = np.random.default_rng(64181)
# A short salt-and-pepper cut under the cap. Preserve the source scalp variation
# within the cut. Individual lighter roots become more frequent at the temples.
noise = rng.random((height,width))
silver = noise > (.951-.075*temple)
fibres = noise*12 + silver*(19+noise*11)
lum = base[:,:,0]*.213 + base[:,:,1]*.715 + base[:,:,2]*.072
hair = np.stack([28+.14*lum+fibres, 24+.13*lum+fibres, 21+.126*lum+fibres], axis=2)
alpha = (mask*mask*(3-2*mask) * (.87+.12*noise))[...,None]
result = np.clip(np.rint(base + (hair-base)*alpha),0,255).astype(np.uint8)
assert np.array_equal(result[mask==0],base[mask==0])
out = assets/"skipper-skin.webp"
Image.fromarray(result).save(out,lossless=True,method=5)
print(f"{out} · {int(np.count_nonzero(mask))} scalp texels")
