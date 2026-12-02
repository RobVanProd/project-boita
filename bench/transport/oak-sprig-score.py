"""Compare registered opaque interiors of individual photographed sprigs in scene-linear radiance."""
import argparse
import csv
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import binary_erosion, label

from exr import layer_rgb, read_exr
from review import display


def on_triangle(blender_position, triangle):
    world = blender_position[..., [0, 2, 1]].copy()
    world[..., 2] *= -1
    offset = world - triangle[0]
    u, v = triangle[1:] - triangle[0]
    n = np.cross(u, v)
    n /= np.linalg.norm(n)
    gram = np.array([[u @ u, u @ v], [u @ v, v @ v]])
    barycentric = np.stack((offset @ u, offset @ v), -1) @ np.linalg.inv(gram)
    return ((abs(offset @ n) < .0007) & (barycentric.min(-1) >= -.005)
            & (barycentric.sum(-1) <= 1.005))


def camera_registration(native, leaf):
    receipt = json.loads((native / "back/native.json").read_text(encoding="utf8"))
    entry = next(v for v in receipt["settings"] if v["name"] == leaf["name"])
    for field, expected in (("camera", "world"), ("projection", "projection")):
        np.testing.assert_allclose(entry[field], leaf["camera"][expected], atol=1e-12, rtol=0)


def interior_at_center(mask):
    # Four central pixels straddle the optical axis of an even-size image.
    components, _ = label(binary_erosion(mask, iterations=2))
    h, w = mask.shape
    center = np.unique(components[h//2-1:h//2+1, w//2-1:w//2+1])
    center = center[center != 0]
    if center.size == 0:
        return np.zeros_like(mask)
    sizes = np.bincount(components.ravel())
    return components == center[np.argmax(sizes[center])]


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("registration", type=Path)
parser.add_argument("references", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("native", nargs="+", type=Path)
parser.add_argument("--samples",nargs=3,type=int,metavar=("FIRST","SECOND","THIRD"),default=[256,256,256])
parser.add_argument("--frozen-masks",type=Path,help="Require the mask originally registered on the two 256-spp seeds")
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
sources = {f.name: f for f in args.native}
if len(sources) != len(args.native):
    parser.error("Capture folder names must distinguish the variants")
rec709 = np.array([.2126, .7152, .0722])
rows = []
scene = Image.new("RGB",(320*(len(sources)+2),640),"#172320")
pen = ImageDraw.Draw(scene)
font = ImageFont.load_default(size=15)
for i,title in enumerate([*sources.keys(),"Cycles, two seeds","Registered tissue"]):
    pen.text((i*320+6,7),title,font=font)
for index,sprig in enumerate(json.loads(args.registration.read_text())):
    name = sprig["name"]
    registered = [read_exr(args.references / name / f"full-256-{seed}/reference.exr") for seed in (17, 83)]
    samples=args.samples[index]
    refs = registered if samples==256 else [read_exr(args.references/name/f"full-{samples}-{seed}/reference.exr") for seed in (17,83)]
    triangle = np.array(sprig["triangles"][0])
    mask = np.ones((180, 320), dtype=bool)
    for ref in registered:
        mask &= ref["transport.Material Index.X"] == 2
        mask &= on_triangle(layer_rgb(ref, "Position"), triangle)

    def native_buffer(folder, channel):
        return np.fromfile(folder / "back" / f"{name}-{channel}.f32", "<f4").reshape(180,320,4)[...,:3]

    for folder in sources.values():
        camera_registration(folder, sprig)
        mask &= np.abs(native_buffer(folder, "albedo") - native_buffer(folder, "selected")).max(-1) < .002
    mask = interior_at_center(mask)
    if args.frozen_masks is not None:
        frozen=np.asarray(Image.open(args.frozen_masks/(name+'-mask.png')))>0
        if not np.array_equal(mask,frozen):
            raise ValueError('The new capture changed the registered opaque interior of '+name)
    Image.fromarray(np.uint8(mask)*255).save(args.output / (name+"-mask.png"))
    ref_rgb = [layer_rgb(ref, "Combined")[mask] for ref in refs]
    target = np.mean(ref_rgb, axis=0)
    y=34+index*201
    pen.text((6,y),f"{name}    {int(mask.sum()):,} shared opaque pixels",font=font)
    expected=np.mean([layer_rgb(ref,"Combined") for ref in refs],axis=0)
    marker=expected*.12
    marker[mask] = [.85,.46,.12]
    images=[native_buffer(folder,"composite") for folder in sources.values()]+[expected,marker]
    for column,img in enumerate(images):
        scene.paste(Image.fromarray(np.uint8(255*np.clip(display(img,.92),0,1)+.5)),(320*column,y+19))
    for variant, folder in sources.items():
        row = dict(leaf=name, variant=variant, samplesPerSeed=samples, pixels=int(mask.sum()), texel=sprig["texel"],
                   seedNMAE=None, nativeY=None, cyclesY=None, bias=None, nmae=None,
                   nativeLinearRGB=None, cyclesLinearRGB=None)
        if mask.any():
            rgb = native_buffer(folder,"composite")[mask]
            delta = (rgb-target) @ rec709
            norm = np.mean(target @ rec709)
            row.update(seedNMAE=float(np.abs((ref_rgb[0]-ref_rgb[1]) @ rec709).mean()/norm),
                       nativeY=float(np.mean(rgb @ rec709)), cyclesY=float(norm),
                       bias=float(delta.mean()/norm), nmae=float(abs(delta).mean()/norm),
                       nativeLinearRGB=rgb.mean(axis=0).tolist(), cyclesLinearRGB=target.mean(axis=0).tolist())
        rows.append(row)
        print(row, flush=True)
with (args.output / "leaves.csv").open("w", newline="") as output:
    writer = csv.DictWriter(output, fieldnames=rows[0])
    writer.writeheader()
    writer.writerows(rows)
scene.save(args.output/"resolved-leaves.jpg",quality=94,subsampling=0)
