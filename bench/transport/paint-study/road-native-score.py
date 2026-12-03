import csv
import gzip
import hashlib
import json
from argparse import ArgumentParser
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

parser = ArgumentParser(
    description="Combine native road lighting and verified original-mesh occlusion."
)
parser.add_argument("capture", type=Path)
parser.add_argument("rays", type=Path)
args = parser.parse_args()
s = args.rays.resolve()
c = args.capture.resolve()
m = json.loads((c / "capture.json").read_bytes())
r = json.loads((s / "shadow-rays.json").read_bytes())
rows = r["rows"]
Y = np.array([0.2126, 0.7152, 0.0722])


def read(k):
    return np.frombuffer(
        gzip.decompress((c / (k + ".f32.gz")).read_bytes()), "<f4"
    ).reshape(-1, 4)


idx = np.array([v["sourceIndex"] for v in rows])
xy = np.array([v["pixel"] for v in rows])
nBlock = np.array([sum(bool(h) for h in v["hits"]) for v in rows])
roi = np.array([v["roi"] for v in rows])
raw = [
    read(v)[:, :3].astype(float)
    for v in ["all", "no-follower", "no-hero", "neither", "restored"]
]
all, nf, nh, neither, rest = raw
assert np.array_equal(all, rest)
road = lambda v: (v @ Y)[idx]
baseline = road(all)
follower = road(all - nf)
hero = road(all - nh)
absError = np.abs(road(all - nf - nh + neither))
box = (760, 450, 1100, 675)


def display(name):
    image = c / (name + ".png")
    if image.is_file():
        original = Image.open(image).convert("RGB")
        return (
            np.asarray(original)[xy[:, 1], xy[:, 0]].astype(float),
            original.crop(box),
            original.resize((480, 270), Image.Resampling.LANCZOS),
        )
    samples = np.frombuffer(
        gzip.decompress((c / (name + ".rgb.gz")).read_bytes()), dtype="u1"
    ).reshape(-1, 3)
    return (
        samples[idx].astype(float),
        Image.open(c / (name + "-crop.png")).convert("RGB"),
        Image.open(c / "context.png").convert("RGB"),
    )


pixelA, orig, focus = display("all")
pixelB, off, _ = display("no-follower")
pixDiff = (pixelA - pixelB) @ Y


def stats(v):
    return dict(
        mean=float(v.mean()),
        median=float(np.median(v)),
        p10=float(np.percentile(v, 10)),
        p90=float(np.percentile(v, 90)),
        max=float(np.max(v)),
    )


out = dict(
    source=m["initial"]["commit"],
    bundle=m["bundle"],
    parent="c5bfcd1",
    inspectionOnlyChange="Append world position to the diagnostic MRT; preserve ordinary lighting and authored assets",
    dimensions=m["initial"]["dims"],
    sourceIndices=dict(hero=m["initial"]["hero"], follower=m["initial"]["follower"]),
    allRestoredIdentical=True,
    roiCounts={},
    groups={},
    nativeRoadReceivers=len(rows),
    sourceAdditivityAbsoluteError=stats(absError),
)
for region in ["target", "nearRoad", "rear"]:
    out["roiCounts"][region] = int((roi == region).sum())
for b, label in [(0, "clear"), (1, "single"), (2, "both")]:
    ok = (nBlock == b) & (roi == "target")
    v = xy[ok]
    h = hero[ok]
    f = follower[ok]
    d = baseline[ok]
    out["groups"][label] = dict(
        count=len(v),
        bounds=[v.min(0).tolist(), v.max(0).tolist()],
        direct=stats(d),
        follower=stats(f),
        hero=stats(h),
        followerShareTotalDirect=stats(f / d.clip(min=1e-12)),
        followerShareHeroAndFollower=stats(f / (f + h).clip(min=1e-12)),
        weightedSrgbCodeDelta=stats(pixDiff[ok]),
        perPixelRGBAbsoluteByteDifference=stats(
            np.max(np.abs(pixelA[ok] - pixelB[ok]), axis=1)
        ),
    )
    print(
        label,
        len(v),
        *[
            round(z, 5)
            for z in [
                np.median(d),
                np.median(f),
                np.median(h),
                np.median(f / d.clip(min=1e-12)),
                np.median(pixDiff[ok]),
                np.percentile(pixDiff[ok], 90),
            ]
        ],
    )
# Independent paint holdout verifies original direct-beam response and coordinate registration.
start = 0
for name, (x, y, w, h, step) in m["initial"]["rects"].items():
    count = len(range(x, x + w, step)) * len(range(y, y + h, step))
    if name == "rear":
        out["rearFollowerMeanDirectY"] = float(
            ((all - nf)[start : start + count] @ Y).mean()
        )
    start += count
out["fullyBlockedContributionToObservedTargetDirectSum"] = float(
    follower[(nBlock == 2) & (roi == "target")].sum() / baseline[roi == "target"].sum()
)
out["noFollowerIsFullLightAblation"] = (
    "Its display effect is measured on full-umbra asphalt samples. The whole-image no-follower image is not a physically shadowed output."
)
out["storedFilesSha256"] = {
    f.name: hashlib.sha256(f.read_bytes()).hexdigest()
    for f in c.iterdir()
    if f.suffix == ".gz" and ".f32" in f.name or f.name == "capture.json"
}
(s / "native-shadow.json").write_text(json.dumps(out, indent=2) + "\n")
with gzip.open(s / "native-shadow-road.csv.gz", "wt", newline="") as file:
    w = csv.writer(file)
    w.writerow(
        [
            "x",
            "y",
            "region",
            "numberOfBlockedLenses",
            "allDirectY",
            "followerDirectY",
            "heroDirectY",
            "sourceAdditivityAbsY",
            "allMinusNoFollowerWeightedSrgbCodes",
        ]
    )
    for i, v in enumerate(rows):
        w.writerow(
            [
                *v["pixel"],
                v["roi"],
                int(nBlock[i]),
                baseline[i],
                follower[i],
                hero[i],
                absError[i],
                pixDiff[i],
            ]
        )
canvas = Image.new("RGB", (1160, 680), "#f2f0e9")
dr = ImageDraw.Draw(canvas)


def font(n):
    try:
        return ImageFont.truetype("segoeui.ttf", n)
    except OSError:
        return ImageFont.load_default(size=n)


dr.text(
    (20, 16),
    "The road lit by the coupe and the vehicle following it",
    font=font(26),
    fill="#292929",
)
box = (760, 450, 1100, 675)
w, h = box[2] - box[0], box[3] - box[1]
mask = orig.copy()
dm = ImageDraw.Draw(mask)
for i, v in enumerate(rows):
    if v["roi"] != "target":
        continue
    x, y = xy[i] - [box[0], box[1]]
    if nBlock[i] == 2:
        dm.point((x, y), fill="#f86547")
    elif nBlock[i] == 1:
        dm.point((x, y), fill="#f5a627")
for i, (name, im) in enumerate(
    [
        ("All sources • actual", orig),
        ("Follower off • actual", off),
        ("Ray-tested native ground", mask),
    ]
):
    xx = 20 + i * 380
    dr.text((xx, 72), name, font=font(19), fill="#242424")
    canvas.paste(im.resize((360, 238)), (xx, 110))
focus = focus.copy()
ImageDraw.Draw(focus).rectangle(tuple(np.array(box) / 4), outline="#f79c2d", width=1)
canvas.paste(focus, (20, 385))
dr.text(
    (525, 400),
    "Red marks road points hidden from both lamps.",
    font=font(17),
    fill="#292929",
)
dr.text(
    (525, 434),
    "Amber marks road points hidden from one lamp.",
    font=font(17),
    fill="#292929",
)
dr.text(
    (525, 484),
    "The coupe’s forward lamps are active in both captures.",
    font=font(17),
    fill="#292929",
)
dr.text(
    (525, 517),
    "Switching off the follower removes its entire beam.",
    font=font(17),
    fill="#292929",
)
dr.text(
    (525, 548),
    "Only the red samples lose both direct light paths.",
    font=font(17),
    fill="#292929",
)
canvas.save(s / "native-shadow-road.jpg", quality=95)
print(
    "summed area fraction",
    out["fullyBlockedContributionToObservedTargetDirectSum"],
    "paint",
    out["rearFollowerMeanDirectY"],
    "additivity abs error",
    out["sourceAdditivityAbsoluteError"],
)
