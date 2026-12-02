"""Compare nearest-cascade shadow controls with receiver-shadow removal at fixed pixels."""

import argparse, gzip, json
from pathlib import Path
import numpy as np
from scipy.ndimage import binary_erosion, distance_transform_edt
from PIL import Image, ImageDraw, ImageFont

p = argparse.ArgumentParser()
p.add_argument("native", type=Path)
p.add_argument("out", type=Path)
p.add_argument("--linear", type=Path)
p.add_argument("--reference", type=Path)
p.add_argument("--local", type=Path, help="Optional bounded cabin sun source")
p.add_argument("--close", type=Path, help="Optional driver-only close cascade")
arg = p.parse_args()
arg.out.mkdir(exist_ok=True, parents=True)
cap = json.loads((arg.native / "capture.json").read_text())
report = {k: cap["info"][k] for k in ["shadowState", "cameras", "revision", "adapter"]}
report["bundle"] = cap["bundle"]
report["results"] = {}
for view, (x, y, w, h) in cap["crops"].items():

    def load(mode, channel, root=None):
        return np.frombuffer(
            gzip.open(
                (root or arg.native) / (f"{view}-{mode}-{channel}.f32.gz")
            ).read(),
            dtype="<f4",
        ).reshape(h, w, 3)

    if arg.linear:
        if not arg.reference:
            raise ValueError(
                "The paired comparison requires a separate resolution control"
            )
        roots = {
            "original": arg.native,
            "filter-linear": arg.linear,
            "reference": arg.reference,
        }
        if arg.local:
            roots["cabin-local"] = arg.local
        if arg.close:
            roots["cabin-cascade"] = arg.close
        inputs = {
            k: json.loads((root / "capture.json").read_text())
            for k, root in roots.items()
        }
        if any(c["info"]["cameras"] != cap["info"]["cameras"] for c in inputs.values()):
            raise ValueError("Camera registry differs")
        report["inputs"] = {
            k: {
                "bundle": c["bundle"],
                "shadows": c["info"]["shadowState"],
                "cabinShadow": c["info"].get("cabinShadow"),
            }
            for k, c in inputs.items()
        }
        f = {
            k: load("original", "direct", root) @ np.array([0.2126, 0.7152, 0.0722])
            for k, root in roots.items()
        }
        f["no-receiver-shadow"] = load("no-receiver-shadow", "direct") @ np.array(
            [0.2126, 0.7152, 0.0722]
        )
        report.setdefault("timing", {})[view] = {}
        for k, root in roots.items():
            timing = json.loads((root / (view + "-timing.json")).read_text())
            report["timing"][view][k] = {
                "cpu": timing["cpu"],
                "gpuActive": [v["passMs"] for v in timing["gpu"]["frames"]],
            }
    else:
        f = {
            k: load(k, "direct") @ np.array([0.2126, 0.7152, 0.0722])
            for k in [
                "original",
                "filter-linear",
                "half-bias",
                "filter-linear-half-bias",
                "no-receiver-shadow",
            ]
        }
    ids = load("id", "albedo")
    if arg.linear and any(
        not np.array_equal(load("id", "albedo", root), ids) for root in roots.values()
    ):
        raise ValueError("Registered material IDs differ")
    ratio = {k: v / np.maximum(f["no-receiver-shadow"], 1e-6) for k, v in f.items()}
    results = {}
    for i, label in enumerate(["skin", "shirt", "cabin"]):
        keep = binary_erosion(
            (ids[..., i] > 0.98)
            & (np.sum(np.delete(ids, i, axis=2), axis=2) < 0.01)
            & (f["no-receiver-shadow"] > 0.004),
            iterations=2,
        )

        def contour(v, t):
            return keep & (v >= t) & ~binary_erosion((v >= t) | ~keep)

        source = contour(ratio["original"], 0.5)

        def dist(a, b):
            if not a.any() or not b.any():
                return []
            d = np.r_[distance_transform_edt(~a)[b], distance_transform_edt(~b)[a]]
            return np.quantile(d, [0.5, 0.95, 0.99]).tolist()

        results[label] = {}
        for k, v in ratio.items():
            if k == "no-receiver-shadow":
                continue
            edges = []
            for axis in [0, 1]:
                prev = np.take(v, range(v.shape[axis] - 1), axis=axis)
                nxt = np.take(v, range(1, v.shape[axis]), axis=axis)
                valid = np.take(keep, range(v.shape[axis] - 1), axis=axis) & np.take(
                    keep, range(1, v.shape[axis]), axis=axis
                )
                edges.extend(np.abs(nxt - prev)[valid])
            a = np.array(edges)
            results[label][k] = {
                "pixels": int(keep.sum()),
                "meanDirect": float(f[k][keep].mean()),
                "meanSunFraction": float(v[keep].mean()),
                "adjacentPairs": len(a),
                "largeJumpsPer1000": float(1000 * np.mean(a >= 0.04)),
                "p99Jump": float(np.quantile(a, 0.99)),
                "halfLightContourDisplacementPxP50P95P99": dist(
                    contour(v, 0.5), source
                ),
                "quarterToThreeQuarterEdgeSeparationPxP50P95P99": dist(
                    contour(v, 0.25), contour(v, 0.75)
                ),
            }
        if arg.linear:
            for k in roots.keys() - {"reference"}:
                results[label][k]["meanAbsDifferenceToResolutionControl"] = float(
                    np.abs(ratio[k] - ratio["reference"])[keep].mean()
                )
                results[label][k]["unshadowedControlMeanAbsDifference"] = float(
                    np.mean(
                        np.abs(
                            load("no-receiver-shadow", "direct", roots[k])[keep]
                            - load("no-receiver-shadow", "direct")[keep]
                        )
                    )
                )
        if arg.linear and label in ("skin", "shirt"):
            outside = (
                load("no-cabin-casters", "direct")
                @ np.array([0.2126, 0.7152, 0.0722])
                / np.maximum(f["no-receiver-shadow"], 1e-6)
            )
            tests = []
            for row in cap["info"]["witness"][view]:
                j, i0 = row["y"] - y, row["x"] - x
                if (
                    row["line"] != (0 if label == "skin" else 1)
                    or "cabinSunVisibility" not in row
                    or not (
                        0 <= i0 < w
                        and 0 <= j < h
                        and keep[j, i0]
                        and outside[j, i0] >= 0.90
                    )
                ):
                    continue
                truth = row["cabinSunVisibility"]
                tests.append(
                    {
                        "x": row["x"],
                        "y": row["y"],
                        "rays": truth,
                        "occluders": row.get("sunBlockers"),
                        **{
                            m: float(r[j, i0])
                            for m, r in ratio.items()
                            if m != "no-receiver-shadow"
                        },
                    }
                )
            results[label]["cabinRayReference"] = {
                "exteriorVisibilityMinimum": 0.90,
                "samples": len(tests),
                "raysPerSample": cap["info"]["sunReference"]["directions"],
                "witnesses": tests,
                "meanAbsoluteError": {
                    m: (
                        float(np.mean([abs(j[m] - j["rays"]) for j in tests]))
                        if tests
                        else None
                    )
                    for m in roots
                },
            }
            xy = (
                [entry["y"] - y for entry in tests],
                [entry["x"] - x for entry in tests],
            )
            truth = np.array([entry["rays"] for entry in tests])
            weights = np.array([0.2126, 0.7152, 0.0722])
            external = {
                key: (load("no-cabin-casters", "direct", root)[xy] @ weights)
                / np.maximum(f["no-receiver-shadow"][xy], 1e-6)
                for key, root in roots.items()
            }
            clear = np.logical_and.reduce([v >= 0.90 for v in external.values()])
            results[label]["cabinRayReference"]["mutuallyClearExterior"] = {
                "points": int(clear.sum()),
                "meanExteriorAcrossOriginalSelection": {
                    key: float(np.mean(v)) if len(v) else None
                    for key, v in external.items()
                },
                "interiorOnlyMeanAbsoluteError": {
                    key: float(
                        np.abs(ratio[key][xy] / np.maximum(v, 1e-6) - truth)[
                            clear
                        ].mean()
                    )
                    if clear.any()
                    else None
                    for key, v in external.items()
                },
            }
        print(view, label, results[label])
    report["results"][view] = results
    font = ImageFont.load_default(size=17)
    sw, sh = 510, 360
    modes = list(roots) if arg.linear else ["original", "filter-linear"]
    card = Image.new("RGB", (len(modes) * sw, 2 * (sh + 29)), (23, 28, 29))
    draw = ImageDraw.Draw(card)
    titles = [
        "Ordinary comparison sampler",
        "Linear comparison, same 17 taps",
        "Eight-metre first-cascade reference",
        "Six-metre cabin map",
        "Close cascade for cabin receivers",
    ]
    for i, k in enumerate(modes):
        im = (
            Image.open(
                roots[k] / (view + "-original-display.png")
                if arg.linear
                else arg.native / (view + "-" + k + "-display.png")
            )
            .convert("RGB")
            .crop((x, y, x + w, y + h))
        )
        clip = np.repeat(
            (np.clip(ratio[k], 0, 1) * 255).astype("uint8")[..., None], 3, axis=2
        )
        for j, v in enumerate([im, Image.fromarray(clip)]):
            dx = i * sw
            dy = j * (sh + 29)
            draw.text(
                (dx + 8, dy + 5),
                titles[i] if j == 0 else "Direct / unshadowed direct",
                font=font,
                fill="white",
            )
            card.paste(v.resize((sw, sh), Image.Resampling.LANCZOS), (dx, dy + 29))
    card.save(arg.out / (view + "-shadow-comparison.jpg"), quality=95, subsampling=0)
(arg.out / "cabin-shadow-filter.json").write_text(
    json.dumps(report, indent=2) + "\n", encoding="utf8"
)
