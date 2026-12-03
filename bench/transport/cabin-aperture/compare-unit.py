"""Compare registered unit-diffuse returns using scene-linear Rec.709 luminance."""
import argparse
import json
from pathlib import Path

import numpy as np


LUMA = np.array([.2126, .7152, .0722])


def native_channel(receipt, name):
    rgb = [sample["rgba"][:3] for sample in receipt["samples"][name]]
    return np.asarray(rgb) @ LUMA


def references(directory, component, view, count):
    reps = {}
    for file in sorted(directory.glob(f"street-{component}-*.json")):
        ref = json.loads(file.read_text())
        if ref["component"] != component:  # bounce and bounce-with-sun share a prefix
            continue
        rows = [r for r in ref["rows"] if r["id"].startswith(f"{view}/")]
        if [r["id"] for r in rows] != [f"{view}/{i}" for i in range(count)]:
            raise ValueError(f"Receiver mismatch in {file}")
        if ref["seed"] in reps:
            raise ValueError(f"Duplicate seed in {file}")
        reps[ref["seed"]] = np.array([row["rgb"] for row in rows]) @ LUMA
    return reps


def compare(native, reps):
    means = np.mean(list(reps.values()), axis=0)
    error = native - means
    result = {"referenceMean": float(means.mean()), "nativeMean": float(native.mean()),
              "replicateMeans": {s: float(r.mean()) for s, r in reps.items()},
              "positiveErrorCount": int((error > 0).sum())}
    if means.sum() > 1e-8:
        result.update(meanBias=float(error.sum() / means.sum()),
                      normalizedAbsoluteError=float(abs(error).sum() / means.sum()))
    return result


def paired(first, second, operation):
    if first.keys() != second.keys():
        raise ValueError(f"Seeds differ: {list(first)} vs {list(second)}")
    return {s: operation(first[s], second[s]) for s in first}


def score(view, directory, cycles):
    receipt = json.loads((directory / f"{view}-42-noon.json").read_text())
    sky = native_channel(receipt, "unitSky")
    indirect = native_channel(receipt, "unitIndirect")
    bounce = indirect - sky
    if bounce.min() < -.001:
        raise ValueError("Negative isolated bounce beyond half-float precision")
    record = dict(view=view, count=len(sky), bundle=receipt["bundle"],
                  skyMean=float(sky.mean()), bounceMean=float(bounce.mean()),
                  directMean=float(native_channel(receipt, "unitDirect").mean()),
                  indirectMean=float(indirect.mean()))
    if cycles is None:
        return record
    components = ["sky", "bounce-with-sun", "bounce", "leaf-transmission-off"]
    refs = {name: references(cycles, name, view, len(sky)) for name in components}
    if not all(refs.values()):
        raise ValueError(f"Incomplete matched daylight and vegetation controls in {cycles}")
    record["sky"] = compare(sky, refs["sky"])
    record["bounce-with-sun"] = compare(bounce, refs["bounce-with-sun"])
    total = paired(refs["sky"], refs["bounce-with-sun"], np.add)
    record["combinedDiffuseIndirect"] = compare(indirect, total)
    leaf = paired(refs["bounce"], refs["leaf-transmission-off"], np.subtract)
    record["skyDrivenBounceLeafTransmission"] = {
        "intactMeans": {s: float(r.mean()) for s, r in refs["bounce"].items()},
        "offMeans": {s: float(r.mean()) for s, r in refs["leaf-transmission-off"].items()},
        "pairedDifferenceMeans": {s: float(r.mean()) for s, r in leaf.items()},
        "differenceMean": float(np.mean(list(leaf.values()))),
    }
    return record


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("native", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--cycles", type=Path)
args = parser.parse_args()
scores = [score(view, args.native, args.cycles) for view in ["V5", "V7"]]
args.output.write_text(json.dumps(scores, indent=2) + "\n", encoding="utf8")
