"""Compare corresponding production GPU shadow readbacks, including occupied texels and ray-depth drift."""

import argparse
import gzip
import hashlib
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image

BUFFER = re.compile(
    r"^(?P<case>.+)-(?P<kind>camera-depth|cascade-[0-9]+-(?:depth|rgba8))-(?P<w>[0-9]+)x(?P<h>[0-9]+)\.gz$"
)


def summary(x):
    x = np.asarray(x)
    if x.size == 0:
        return {"count": 0}
    qq = np.percentile(x, [50, 95, 99.9])
    return {
        "count": x.size,
        "max": float(x.max()),
        "mean": float(x.mean(dtype=np.float64)),
        "rms": float(np.sqrt(np.mean(x.astype(np.float64) ** 2))),
        "p50": float(qq[0]),
        "p95": float(qq[1]),
        "p99_9": float(qq[2]),
    }


def bbox(mask):
    y, x = np.where(mask)
    return (
        [int(x.min()), int(y.min()), int(x.max() + 1), int(y.max() + 1)]
        if x.size
        else None
    )


def color_diff(a, b):
    delta = np.abs(a.astype(np.int16) - b.astype(np.int16))
    by_pixel = delta.max(axis=-1)
    changed = by_pixel > 0
    return {
        "pixels": int(changed.size),
        "changedPixels": int(changed.sum()),
        "bbox": bbox(changed),
        "channelChanges": np.count_nonzero(delta, axis=(0, 1)).tolist(),
        "maxChannelDifference": int(delta.max()),
        "byteThresholdPixels": {
            str(t): int((by_pixel > t).sum()) for t in [1, 2, 4, 8, 16]
        },
        "pixelMaxDifference": summary(by_pixel[changed]),
    }


def depth_diff(a, b):
    if not (np.isfinite(a).all() and np.isfinite(b).all()):
        raise ValueError("Nonfinite camera or cascade depth")
    if min(a.min(), b.min()) < 0 or max(a.max(), b.max()) > 1:
        raise ValueError("Depth outside normalized range")
    # Determine the clear value from the dominant exact endpoint. Shadows in this
    # renderer use forward depth, but the raw comparison also handles reverse-Z.
    clear = 1.0 if np.count_nonzero(a == 1) >= np.count_nonzero(a == 0) else 0.0
    aa = a != clear
    bb = b != clear
    both = aa & bb
    changed = a.view("u4") != b.view("u4")
    delta = np.abs(a - b)
    ulp = np.maximum(a[both].view("u4"), b[both].view("u4")) - np.minimum(
        a[both].view("u4"), b[both].view("u4")
    )
    return {
        "pixels": int(a.size),
        "clearValue": clear,
        "referenceOccupied": int(aa.sum()),
        "candidateOccupied": int(bb.sum()),
        "occupancyGains": int((bb & ~aa).sum()),
        "occupancyLosses": int((aa & ~bb).sum()),
        "bitChangedPixels": int(changed.sum()),
        "bbox": bbox(changed),
        "normalizedDepthRangeReference": [float(a.min()), float(a.max())],
        "normalizedDepthRangeCandidate": [float(b.min()), float(b.max())],
        "absoluteDifferenceAll": summary(delta),
        "absoluteDifferenceChanged": summary(delta[changed]),
        "occupiedDeltaThresholds": {
            str(t): int(np.sum(both & (delta > t)))
            for t in (1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 0.01)
        },
        "occupiedULPThresholds": {
            str(t): int((ulp > t).sum()) for t in (0, 1, 2, 4, 8, 16, 256)
        },
        "maxULPBothOccupied": int(ulp.max(initial=0)),
    }


def inventory(folder):
    out = {}
    for file in folder.iterdir():
        m = BUFFER.match(file.name)
        if m:
            out[(m["case"], m["kind"])] = (file, int(m["w"]), int(m["h"]))
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for n in ("reference", "candidate", "output"):
        parser.add_argument(n, type=Path)
    parser.add_argument(
        "--rois",
        type=Path,
        help="JSON mapping case -> label -> top-down pixel rectangle [x0,y0,x1,y1].",
    )
    parser.add_argument(
        "--close-cases",
        nargs="*",
        default=[],
        help="Named street cases with the near cascade only.",
    )
    args = parser.parse_args()
    before, after = inventory(args.reference), inventory(args.candidate)
    if not before or before.keys() != after.keys():
        raise ValueError(
            "Missing or unmatched full GPU readbacks: " + str(set(before) ^ set(after))
        )
    rois = json.loads(args.rois.read_text()) if args.rois else {}
    out = {
        "reference": str(args.reference.resolve()),
        "candidate": str(args.candidate.resolve()),
        "cases": {},
    }
    for case, kind in sorted(before):
        orig, w, h = before[(case, kind)]
        revised, cw, ch = after[(case, kind)]
        if (w, h) != (cw, ch):
            raise ValueError("Capture dimensions changed")
        a, b = [gzip.decompress(p.read_bytes()) for p in [orig, revised]]
        n = w * h * 4
        if len(a) != n or len(b) != n:
            raise ValueError("Unexpected GPU readback byte length")
        if kind.endswith("rgba8"):
            aa, bb = [np.frombuffer(v, dtype="u1").reshape(h, w, 4) for v in [a, b]]
            metrics = color_diff(aa, bb)
        else:
            aa, bb = [np.frombuffer(v, dtype="<f4").reshape(h, w) for v in [a, b]]
            metrics = depth_diff(aa, bb)
        metrics.update(
            {
                "width": w,
                "height": h,
                "referenceSHA256": hashlib.sha256(a).hexdigest(),
                "candidateSHA256": hashlib.sha256(b).hexdigest(),
            }
        )
        item = out["cases"].setdefault(case, {"buffers": {}})
        item["buffers"][kind] = metrics
        if kind == "camera-depth" and case in rois:
            for label, (left, t, r, d) in rois[case].items():
                if not (0 <= left < r <= w and 0 <= t < d <= h):
                    raise ValueError("ROI lies outside camera sensor")
                item.setdefault("cameraDepthRegions", {})[label] = depth_diff(
                    aa[t:d, left:r], bb[t:d, left:r]
                )
    for case, item in out["cases"].items():
        cascade_count = 1 if case in args.close_cases else 3
        expected = {
            "camera-depth",
            *(
                f"cascade-{i}-{t}"
                for i in range(cascade_count)
                for t in ["depth", "rgba8"]
            ),
        }
        if set(item["buffers"]) != expected:
            raise ValueError(f"Incomplete {cascade_count}-cascade capture at {case}")
        pose_files = [
            d / (case + "-pose.json") for d in (args.reference, args.candidate)
        ]
        if case in args.close_cases or all(f.exists() for f in pose_files):
            poses = [json.loads(f.read_text()) for f in pose_files]
            for key in [
                "width",
                "height",
                "weather",
                "preset",
                "worldSeconds",
                "sceneCamera",
                "cascades",
            ]:
                if poses[0][key] != poses[1][key]:
                    raise ValueError(f"{case} {key} was not held fixed")
            item["poseMatch"] = True
            item["weather"] = poses[0]["weather"]
        files = [d / (case + "-beauty.png") for d in (args.reference, args.candidate)]
        images = [np.asarray(Image.open(f).convert("RGB")) for f in files]
        if images[0].shape != images[1].shape:
            raise ValueError("Unmatched beauty sensors")
        item["beauty"] = color_diff(*images)
        for label, (left, t, r, d) in rois.get(case, {}).items():
            item.setdefault("beautyRegions", {})[label] = color_diff(
                *(v[t:d, left:r] for v in images)
            )
        print(
            case,
            "beauty changed",
            item["beauty"]["changedPixels"],
            "camera depth changed",
            item["buffers"]["camera-depth"]["bitChangedPixels"],
            "cascade occupancy changes",
            [
                item["buffers"][f"cascade-{i}-depth"]["occupancyGains"]
                + item["buffers"][f"cascade-{i}-depth"]["occupancyLosses"]
                for i in range(cascade_count)
            ],
        )
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
