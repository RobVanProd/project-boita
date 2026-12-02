"""Freeze original bark masks before material or lighting candidates and score raw linear buffers."""
import argparse
import csv
import hashlib
import json
from pathlib import Path
import numpy as np
from PIL import Image
from exr import read_exr, layer_rgb

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("frozen", type=Path)
p.add_argument("original", type=Path)
p.add_argument("candidate", type=Path)
p.add_argument("references", type=Path)
p.add_argument("registration", type=Path)
p.add_argument("output", type=Path)
p.add_argument("--samples", type=int, default=256)
p.add_argument("--converged", action="store_true", help="2048 spp in backlight and overcast, 1024 front-lit")
p.add_argument("--register", action="store_true")
p.add_argument("--prefix", default="mid")
p.add_argument("--lights",nargs="+",choices=("back","front","overcast"),default=["back","front","overcast"])
p.add_argument("--channel", choices=("composite","opaque","resolved"), default="composite")
a = p.parse_args()
a.registration.mkdir(parents=True, exist_ok=True)
a.output.mkdir(parents=True, exist_ok=True)
Y = np.array([.2126,.7152,.0722])
def raw(folder, name):
    return np.fromfile(folder / (name + ".f32"), "<f4").reshape(180,320,4)[...,:3]
def exr_y(path):
    return layer_rgb(read_exr(path), "Combined") @ Y
def maskfile(name, value):
    path = a.registration / (name + ".png")
    if not path.exists():
        if not a.register: raise ValueError("Missing frozen mask " + str(path))
        Image.fromarray(value.astype(np.uint8)*255).save(path)
    actual = np.asarray(Image.open(path)) > 0
    if not np.array_equal(actual,value): raise ValueError("Registration changed: " + str(path))
    return actual
rows = []
for light in a.lights:
    f = a.frozen / light
    o = a.original / light
    c = a.candidate / light
    ref = a.references / light
    base = lambda seed: f / f"cycles-{seed}/reference.exr"
    prev = [read_exr(base(seed)) for seed in (17,83)]
    ids = [r["transport.Material Index.X"] for r in prev]
    bark = (raw(o,"mid-albedo") != raw(o,"mid-without-wood")).any(-1) & (ids[0]==1) & (ids[1]==1)
    for axis in (0,1):
        for off in (-1,1): bark &= ids[0] == np.roll(ids[0],off,axis=axis)
    bark = maskfile(light + "-bark", bark)
    gray = np.zeros_like(bark)
    gray[143:159,16:48] = 1
    gray = maskfile(light + "-gray", gray & (ids[0]==3) & (ids[1]==3))
    if not gray.any(): raise ValueError("Registered gray patch empty under "+light)
    samples=(1024 if light=="front" else 2048) if a.converged else a.samples
    target = [layer_rgb(r,"Combined") @ Y for r in prev] if samples == 64 else [
        exr_y(ref / f"full-{samples}-{seed}/reference.exr") for seed in (17,83)]
    expected = np.mean(target,axis=0)
    native = raw(c,a.prefix+"-"+a.channel) @ Y
    for region,mask in [("wood",bark),("wood-upper",bark & (np.arange(180)[:,None]<90)),
                        ("wood-lower",bark & (np.arange(180)[:,None]>=90))]:
        if not mask.any(): raise ValueError("Empty bark region "+region)
        r = expected[mask]; n=native[mask]; g=float(expected[gray].mean()); scale=max(r.mean(),.01*g)
        rows.append(dict(light=light,region=region,samplesPerSeed=samples,pixels=int(mask.sum()),grayPixels=int(gray.sum()),grayY=g,
            refY=float(r.mean()),nativeY=float(n.mean()),bias=float(np.mean(n-r)/scale),
            nmae=float(np.mean(abs(n-r))/scale),seedAbsBias=float(abs((target[0]-target[1])[mask].mean())/scale),
            seedNMAE=float(abs(target[0]-target[1])[mask].mean()/scale)))
with (a.output / "bark.csv").open("w",newline="") as file:
    w=csv.DictWriter(file,fieldnames=rows[0]);w.writeheader();w.writerows(rows)
for row in rows:
    print(row["light"],row["region"],row["pixels"],round(row["grayY"],4),
          *[round(100*row[k],1) for k in ("bias","nmae","seedNMAE")])
(a.output/"registration.json").write_text(json.dumps({f.name:hashlib.sha256(f.read_bytes()).hexdigest()
    for f in sorted(a.registration.glob("*.png"))},indent=2)+"\n",encoding="utf8")
