"""Aggregate production skin channels by registered camera, time and weather."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("registration", type=Path)
p.add_argument("native", type=Path)
p.add_argument("output", type=Path)
a = p.parse_args()
recipe = json.loads(a.registration.read_text())
Y = np.asarray([.2126,.7152,.0722])
summary = []
bundle = set()
for pose in recipe["views"]:
    measured = [r for r in pose["receivers"] if r["visible"]]
    for weather in recipe["weather"]:
        label = f'{pose["id"]}-{pose["time"]}-{weather}'
        capture = json.loads((a.native/(label+".json")).read_text())
        if hashlib.sha256((a.native/(label+".png")).read_bytes()).hexdigest() != capture["frameSHA256"]:
            raise ValueError("Frame hash mismatch "+label)
        bundle.add(capture["bundle"])
        c = capture["samples"]
        if any([s["index"] for s in samples] != [r["index"] for r in measured] for samples in c.values()):
            raise ValueError("Sample identities changed")
        def values(channel):
            return np.asarray([s["rgba"][:3] for s in c[channel]])
        def normalized(v):
            return v / np.maximum(np.linalg.norm(v,axis=1)[:,None],1e-12)
        n = normalized(values("normals"))
        signed = normalized(np.asarray([r["nominalNormal"] for r in measured]))
        degrees = np.rad2deg(np.arccos(np.clip((n*signed).sum(axis=1), -1, 1)))
        groups = {}
        for group in ["all"] + list(dict.fromkeys(r["region"] for r in measured)):
            select = np.asarray([group=="all" or r["region"]==group for r in measured])
            g = {name:float((values(name)[select]@Y).mean()) for name in ["direct","indirect","reflections","beauty-opaque"]}
            g["indirectFraction"] = g["indirect"]/(g["direct"]+g["indirect"]+g["reflections"])
            g["samples"] = int(select.sum())
            groups[group]=g
        summary.append(dict(label=label, meanNormalErrorDegrees=float(degrees.mean()), maxNormalErrorDegrees=float(degrees.max()),
                            frameSHA256=capture["frameSHA256"], groups=groups))
if len(bundle)!=1:
    raise ValueError("Mixed production bundles")
a.output.write_text(json.dumps(dict(bundle=bundle.pop(),results=summary),indent=2)+"\n",encoding="utf8")
