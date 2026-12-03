"""Compare the registered shell/exterior estimate of direct upward sky to Cycles."""
import argparse
import gzip
import json
from pathlib import Path

import numpy as np

from cabin_sky import sha, sky


Y = np.array([.2126, .7152, .0722])


def measure(registered, evidence):
    scene = json.loads((registered / "street-registration.json").read_bytes())
    foliage = json.loads((evidence / "foliage-visibility.json").read_bytes())
    reference = json.loads((evidence / "closure.json").read_bytes())
    cfg = scene["weather"]["noon"]
    estimates = []
    for view in scene["views"]:
        if view["time"] != 42:
            continue
        name = view["id"]
        trace = view["exits"]
        path_bytes = gzip.decompress((registered / trace["filename"]).read_bytes())
        flags = gzip.decompress((registered / trace["rigidFlags"]["filename"]).read_bytes())
        if sha(path_bytes) != trace["rawSHA256"] or sha(flags) != trace["rigidFlags"]["rawSHA256"]:
            raise ValueError("Changed receiver paths or rigid-hit flags")
        rows = np.frombuffer(path_bytes, "<f4").reshape(-1, 12)
        active = (rows[:, 10] == 0) & (rows[:, 4] > 0)
        rays = rows[active]
        value = (sky(rays[:, 3:6], cfg) * rays[:, 6:9]) @ Y
        rigid = np.frombuffer(flags, "u1")[active] != 0
        launched = sum(item["launched"] for item in trace["summary"])
        source = next(r for r in foliage["results"] if r["view"] == name and r["time"] == 42 and r["weather"] == "noon")
        if len(rays) != source["rays"] or abs(value[rigid].sum() / value.sum() - source["rigid"]) > 1e-7:
            raise ValueError("Different paths than vegetation control")
        clear = value.sum() / launched
        cutout = clear * (1 - source["cutoutsPlusRigid"])
        ref = next(r for r in reference if r["view"] == name)
        estimates.append(dict(view=name, receivedRays=len(rays), launched=launched,
            shellAndGlassOnly=clear, plusRigid=value[~rigid].sum() / launched,
            opaqueLeafSheets=clear * (1 - source["allSheetsPlusRigid"]),
            actualLeafCutouts=cutout, referenceSky=ref["sky"]["referenceMean"],
            relativeDifference=cutout / ref["sky"]["referenceMean"] - 1,
            tracedRaySHA256=sha(path_bytes)))
    return dict(time=42, weather="noon", source=foliage["source"], donorSHA256=foliage["donorContentSHA256"],
        skySHA256=cfg["skySHA256"], foliageReceiptSHA256=sha((evidence / "foliage-visibility.json").read_bytes()),
        referenceReceiptSHA256=sha((evidence / "closure.json").read_bytes()), views=estimates)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("registered", type=Path)
    p.add_argument("evidence", type=Path)
    p.add_argument("output", type=Path)
    a = p.parse_args()
    data = measure(a.registered, a.evidence)
    a.output.write_text(json.dumps(data, indent=2) + "\n", encoding="utf8")
