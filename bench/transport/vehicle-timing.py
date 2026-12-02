"""Compare uninterrupted native V6 traversals, including CPU submission and long intervals."""

import argparse
import json
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit


def load(path):
    d = json.loads((path / "sustained-runtime.json").read_text(encoding="utf8"))
    if d["errors"]:
        raise ValueError(d["errors"])
    return d


def summarize(d):
    frames = d["diagnostics"]["telemetry"]["frames"]
    ms = [r["intervalMs"] for r in frames]
    s = d["summary"]
    return dict(
        sha256=d["sha256"],
        frames=len(frames),
        seconds=s["elapsedMs"] / 1000,
        mean=s["interval"]["mean"],
        p95=s["interval"]["p95"],
        cpuSubmit50=s["submit"]["p50"],
        cpuSubmit95=s["submit"]["p95"],
        over33_3=sum(v > 33.3 for v in ms) / len(ms),
        atLeast42=sum(v >= 42 for v in ms) / len(ms),
        peakAt33_5=max(
            r["intervalMs"]
            for r in frames
            if 33 <= (r["timestampMs"] - frames[0]["timestampMs"]) / 1000 < 34
        ),
        slowFrames=s["stallsOver100"],
        max=s["interval"]["max"],
        phase=s["phase"],
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("reference", type=Path)
    p.add_argument("candidate", type=Path)
    a = p.parse_args()
    ref = load(a.reference)
    trial = load(a.candidate)
    for k in ("width", "height", "weather", "quality", "adapter", "warmupSeconds"):
        if ref[k] != trial[k]:
            raise ValueError(f"different world control: {k}")
    if dict(parse_qsl(urlsplit(ref["url"]).query)) != dict(
        parse_qsl(urlsplit(trial["url"]).query)
    ):
        raise ValueError("different startup query")
    out = {k: summarize(d) for k, d in (("reference", ref), ("candidate", trial))}
    (a.candidate / "sustained-comparison.json").write_text(
        json.dumps(out, indent=2), encoding="utf8"
    )
    for label, s in out.items():
        print(label, {k: v for k, v in s.items() if k not in ("phase", "slowFrames")})
