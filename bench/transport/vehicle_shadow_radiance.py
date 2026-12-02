"""Compare fresh-boot A/A and A/B uncut 12-phase HDR readbacks on the same camera sensor."""

import argparse
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np


def load(root, weather):
    directory = root / weather
    meta = json.loads((directory / "metadata.json").read_text())
    w, h = meta["width"], meta["height"]
    raw = gzip.decompress((directory / "composite-rgba.f32.gz").read_bytes())
    rgba = np.frombuffer(raw, dtype="<f4").reshape(h, w, 4)
    if (
        meta["samples"] != 12
        or not np.isfinite(rgba).all()
        or rgba[:, :, :3].max() < 0.02
    ):
        raise ValueError(f"Invalid 12-phase readback: {directory}")
    return meta, hashlib.sha256(raw).hexdigest(), rgba


def difference(reference, candidate):
    delta = np.abs(candidate[:, :, :3] - reference[:, :, :3])
    peak = np.max(delta, axis=2)
    mean_sq = np.einsum("ijk,ijk->", delta, delta, dtype=np.float64) / delta.size
    power = (
        np.einsum(
            "ijk,ijk->", reference[:, :, :3], reference[:, :, :3], dtype=np.float64
        )
        / delta.size
    )
    return {
        "pixels": int(peak.size),
        "changed": int(np.count_nonzero(peak)),
        "rmsLinear": float(np.sqrt(mean_sq)),
        "normalizedRMS": float(np.sqrt(mean_sq / power)) if power else None,
        "meanAbsRGB": float(np.mean(delta, dtype=np.float64)),
        "meanMaxChannelAbs": float(np.mean(peak, dtype=np.float64)),
        "maxAbs": float(peak.max()),
        "p99Abs": float(np.percentile(peak, 99)),
        "p999Abs": float(np.percentile(peak, 99.9)),
        "pixelsAbove": {
            str(k): int(np.count_nonzero(peak > k)) for k in [1e-4, 1e-3, 1e-2, 0.1, 1]
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ["reference", "repeat", "candidate", "rois", "output"]:
        parser.add_argument(name, type=Path)
    parser.add_argument("--weather", nargs="+", default=["wet", "noon", "night"])
    args = parser.parse_args()
    rois = json.loads(args.rois.read_text())
    result = {}
    for weather in args.weather:
        data = [load(p, weather) for p in [args.reference, args.repeat, args.candidate]]
        (ref_meta, _, ref), (aa_meta, _, aa), (ab_meta, _, ab) = data
        for key in [
            "camera",
            "width",
            "height",
            "time",
            "weather",
            "preset",
            "seed",
            "scene",
            "donors",
            "space",
            "rowOrder",
        ]:
            if any(meta[key] != ref_meta[key] for meta, _, _ in data[1:]):
                raise ValueError(f"{weather} unmatched {key}")
        if (
            aa_meta["sha256"] != ref_meta["sha256"]
            or aa_meta["sha256"] == ab_meta["sha256"]
        ):
            raise ValueError("Wrong A/A or candidate bundle ID")
        item = {
            "captureSHA256": [d[1] for d in data],
            "bundleSHA256": [d[0]["sha256"] for d in data],
        }
        boxes = {
            "entire-frame": [0, 0, ref_meta["width"], ref_meta["height"]],
            **rois["V2-" + weather],
        }
        for label, (left, t, r, b) in boxes.items():
            extracted = [v[t:b, left:r] for v in [ref, aa, ab]]
            item[label] = {
                key: difference(extracted[0], v)
                for key, v in zip(["AA", "AB"], extracted[1:], strict=True)
            }
            # A/B can agree with the independent reference at a different
            # subset of very thin stochastic boundaries. Preserve all pairs.
            item[label]["repeatVsCandidate"] = difference(extracted[1], extracted[2])
        changed = [np.max(np.abs(ref[:, :, :3] - v[:, :, :3]), axis=2) > 0 for v in (aa, ab)]
        item["bothRunsDifferFromReferencePixels"] = int(np.count_nonzero(changed[0] & changed[1]))
        result[weather] = item
        print(weather, item["entire-frame"])
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
