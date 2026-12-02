"""Check registration, covered radiance and reflected hit position before accepting cached draws."""
import argparse
import gzip
import json
from pathlib import Path
import numpy as np
from PIL import Image

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("control", type=Path)
parser.add_argument("candidate", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--inverse-empty-candidate", action="store_true")
args = parser.parse_args()
def manifest(folder):
    return json.loads((folder / "manifest.json").read_text())


a, b = manifest(args.control), manifest(args.candidate)
assert a["info"]["adapter"] == b["info"]["adapter"]
assert a["info"]["assets"] == b["info"]["assets"] and a["info"]["assets"]
if not args.inverse_empty_candidate:
    assert a["info"]["bundleCount"] == 0
assert b["info"]["bundleCount"] > 0
assert len(a["records"]) == len(b["records"]) == 10
rows = []
for ar, br in zip(a["records"], b["records"]):
    assert ar == br, "Registered camera, detail or donor state differs"
    assert ar["state"]["active"] and abs(ar["state"]["mirrorTime"] - ar["state"]["time"]) < 1e-7, "Stale mirror target"
    name = ar["label"]
    w, h = ar["width"], ar["height"]
    def load(folder, attachment):
        data = gzip.decompress((folder / f"{name}.{attachment}.rgba16f.gz").read_bytes())
        return np.frombuffer(data, dtype="<f2").reshape(h,w,4).astype(np.float32)
    def tex(kind):
        return [load(p, kind) for p in (args.control, args.candidate)]
    ra, rb = tex("radiance")
    ha, hb = tex("hit")
    assert np.isfinite(ra).all() and np.isfinite(rb).all()
    # The primary attachment clears to transparent black even on the older release.
    ma, mb = ra[...,3] > .001, rb[...,3] > .001
    decoded_a = ha[...,3]
    decoded_b = 1 - hb[...,3] if args.inverse_empty_candidate else hb[...,3]
    union, both = ma | mb, ma & mb
    assert union.any(), "Empty reflection cannot test a cached donor"
    differing = int((ma != mb).sum())
    color = np.max(np.abs(ra[union,:3] - rb[union,:3]), axis=1)
    world = np.linalg.norm(ha[both,:3]/ra[both,3:4] - hb[both,:3]/rb[both,3:4], axis=1)
    a8,b8 = [np.asarray(Image.open(p / (name+'.png')).convert('RGB'), dtype=np.int16) for p in (args.control,args.candidate)]
    beauty = np.abs(a8-b8).max(-1)
    row = dict(pose=name, unionPixels=int(union.sum()), visibleMismatch=differing,
               oldHitMaskErrors=int(np.count_nonzero(abs(decoded_a-ra[...,3]) > .001)),
               candidateHitMaskErrors=int(np.count_nonzero(abs(decoded_b-rb[...,3]) > .001)),
               radianceAbove001=int((color > .01).sum()), maxLinearRadiance=float(color.max()),
               worldAbove2cm=int((world > .02).sum()), maxWorldM=float(world.max(initial=0)),
               beautyAbove2=int((beauty > 2).sum()), beautyMax8bit=int(beauty.max()))
    row["accepted"] = differing / union.sum() <= .0001 and row["radianceAbove001"] / union.sum() <= .001 and row["worldAbove2cm"] / union.sum() <= .001
    if args.inverse_empty_candidate:
        row["accepted"] = row["accepted"] and row["candidateHitMaskErrors"] == 0
    rows.append(row)
result = dict(control=a["moduleSha"],candidate=b["moduleSha"],conditions=a["records"], rows=rows,
              accepted=all(item["accepted"] for item in rows))
args.output.parent.mkdir(parents=True,exist_ok=True)
args.output.write_text(json.dumps(result,indent=2,default=bool)+'\n')
print([(r['pose'],r['unionPixels'],r['visibleMismatch'],r['radianceAbove001'],r['worldAbove2cm'],r['accepted']) for r in rows])
