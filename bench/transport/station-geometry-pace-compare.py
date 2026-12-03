"""Compare the two preregistered 1080p V2 station recordings; uses no GPU."""
import argparse
import gzip
import json
import math
from pathlib import Path

SOURCE = "d1c0706a343cef6be82ef2d7657b63ebb564c213"
BUNDLES = {
    "stock": "bf1200909a160a0e6830ea25c42dc7a1d1f18c96a5cdad7b4c58858cae7ab84b",
    "pilot": "04da299c85d93f524b95edd21a632ad664b6e9cb1ebb34403997bf39d7e0b33d",
}
MEDIA = Path(__file__).resolve().parents[2] / "docs/media/coastal-d1c0706"


def read(path):
    data = path.read_bytes()
    return json.loads(gzip.decompress(data) if path.suffix == ".gz" else data)


def percentile(values, quantile):
    return sorted(values)[math.ceil(quantile * len(values)) - 1]


def phase(rows):
    cpu = [row["update"] + row["submit"] for row in rows]
    return {"poses": len(cpu), "p50Ms": percentile(cpu, .5), "p95Ms": percentile(cpu, .95),
            "above33AndOneThirdMs": sum(v > 1000 / 30 for v in cpu)}


def score(raw, arm, witnesses):
    s = raw["settings"]
    assert raw["bundle"] == BUNDLES[arm] and s["commit"] == SOURCE
    assert raw["presentation"] == "foreground" and raw["variant"] == "first-playable" and raw["mode"] == "pace"
    assert raw["focused"] and raw["visibility"] == "visible" and not raw["focusChanges"]
    assert s["sourceDirty"] is False and s["backend"] == "webgpu" and s["adapter"]["architecture"] == "rdna-3"
    assert s["internalResolution"] == {"width": 1920, "height": 1080} and s["profile"] == "high"
    assert raw["witnesses"] == witnesses * 4
    runs = []
    for i in range(4):
        rows = [r for r in raw["frames"] if r["run"] == i]
        assert [r["frame"] for r in rows] == list(range(120))
        assert rows[0]["interval"] is None
        intervals = [r["interval"] for r in rows[1:]]
        p95, p99 = [percentile(intervals, q) for q in [.95, .99]]
        first_use = [{"pose": r["frame"], "intervalMs":r["interval"]} for r in rows[1:] if r["interval"] > 100 + 1e-8]
        runs.append({"index":i, "fps":119000/sum(intervals), "intervalP95Ms":p95, "intervalP99Ms":p99,
                     "maximumMs":max(intervals), "above100Ms":first_use,
                     "literalFrameGate":p95<=33.3+1e-8 and p99<=50+1e-8,
                     "frameGateWithAllowance":p95<=33.5+1e-8 and p99<=50.2+1e-8,
                     "cpuAll":phase(rows), "cpuMovingBeforeCabin":phase(rows[45:112])})
    return {"runs":runs,"readyToSamplerMs":raw["frames"][0]["start"]-s["firstPlayableReadyAt"],
            "idleP95Ms":percentile(raw["idle"]["frames"],.95),
            "allFrameGates":all(r["frameGateWithAllowance"] for r in runs)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stock",type=Path)
    parser.add_argument("pilot",type=Path,help="Pilot receipt, or - if the capture did not finish")
    parser.add_argument("out",type=Path)
    args = parser.parse_args()
    w = read(MEDIA / "station-casters/alias-control-trace-foreground.json.gz")["witnesses"]
    assert len(w)==120
    stock=score(read(args.stock), "stock", w)
    pilot=score(read(args.pilot), "pilot", w) if str(args.pilot)!="-" else None
    deltas = []
    for a,b in zip(stock["runs"],pilot["runs"] if pilot else []):
        row={"index":a["index"]}
        for name in ["cpuAll","cpuMovingBeforeCabin"]:
            row[name]={key:b[name][key]-a[name][key] for key in ["p50Ms","p95Ms","above33AndOneThirdMs"]}
        deltas.append(row)
    args.out.write_text(json.dumps({"source":SOURCE,"bundles":BUNDLES,"timerAllowanceMs":.2,"station":{
        "stock":stock, "pilot":pilot,"pilotMinusStock":deltas if pilot else None}},indent=2)+"\n")
