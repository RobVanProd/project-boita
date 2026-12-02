"""Score a private diffuse visibility treatment against the paired, linear Cycles references."""

import argparse
import json
from pathlib import Path
import numpy as np
from compare import raw_file, statistics
from exr import read_exr, layer_rgb
from match import verify

ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument("--root", type=Path, default=Path("bench/results/transport"))
ap.add_argument("--experiment", type=Path)
ap.add_argument("--candidate", type=Path)
ap.add_argument(
    "--weather", nargs="+", choices=["noon", "overcast"], default=["noon", "overcast"]
)
args = ap.parse_args()
root = args.root
out = args.experiment or root / "conditional-sky"
axes = np.asarray(json.loads((out / "open-axes.json").read_text())["openAxes"])
old = np.fromfile(out / "check-old.u8", np.uint8).reshape(87, 6, 13, 47) / 255
support = np.fromfile(out / "support.u8", np.uint8).reshape(old.shape) / 255
Y = np.array([0.2126, 0.7152, 0.0722])


def projections(pos, n):
    q = (pos - [-136, -3, -211]) / [4, 2.5, 5]
    u = np.minimum(q, [46, 12, 86] - q).min(axis=2).clip(0, 1)
    fade = u * u * (3 - 2 * u)
    q = np.minimum(np.maximum(q, 0), [46, 12, 86])
    lo = np.floor(q).astype(int)
    hi = np.minimum(lo + 1, [46, 12, 86])
    frac = q - lo
    unit = n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-10)
    weight = unit**2
    raw = np.zeros_like(q[:, :, 0])
    num = raw.copy()
    den = raw.copy()
    for k in range(3):
        face = 2 * k + (unit[:, :, k] < 0).astype(int)
        of = axes[face]
        wa = weight[:, :, k]
        den += wa * of
        for iz in range(2):
            for iy in range(2):
                for ix in range(2):
                    idx = (ix, iy, iz)
                    coords = [(hi if b else lo)[:, :, i] for i, b in enumerate(idx)]
                    f = np.prod(
                        [
                            frac[:, :, i] if b else 1 - frac[:, :, i]
                            for i, b in enumerate(idx)
                        ],
                        axis=0,
                    )
                    addr = (coords[2], face, coords[1], coords[0])
                    raw += wa * f * old[addr]
                    num += wa * f * of * support[addr]
    return 1 + (raw - 1) * fade, 1 + (num / np.maximum(den, 1e-12) - 1) * fade


def ch(d, name):
    return raw_file(d / (name + ".f32"), 320, 180)


def rel(m, a, b):
    return float(np.mean((a - b)[m] @ Y) / max(1e-12, np.mean(b[m] @ Y)))


report = {}
for weather in args.weather:
    base = root / "joined-runtime" / weather
    doc = json.loads((base / "scene.json").read_text(encoding="utf-8-sig"))
    refs = [
        read_exr(root / "joined-reference" / weather / str(i) / "reference.exr")
        for i in [17, 83]
    ]
    sunfiles = [out / "sun-only" / weather / str(i) / "reference.exr" for i in (17, 83)]
    indirect_ref = None
    if all(p.exists() for p in sunfiles):
        # The Cycles uncolored BSDF passes split the sun and sky together in Direct.
        # Remove the sky-disabled Direct pass to match runtime's diffuse sky plus bounce.
        # Diffuse Indirect contains all bounced paths (sky and sun) from the frozen reference.
        radiances = []
        for source, sunfile in zip(refs, sunfiles):
            direct_sun = layer_rgb(read_exr(sunfile), "Diffuse Direct")
            summed = (
                layer_rgb(source, "Diffuse Direct")
                - direct_sun
                + layer_rgb(source, "Diffuse Indirect")
            )
            radiances.append(summed * layer_rgb(source, "Diffuse Color"))
        indirect_ref = sum(radiances) * 0.5
    refA, refB = [layer_rgb(a, "Combined") for a in refs]
    ref = (refA + refB) * 0.5
    ids = refs[0]["transport.Material Index.X"].round().astype(int)
    mats = doc["materials"]
    inside = (
        (ch(base, "coverage").min(axis=-1) > 0.998)
        & (refs[0]["transport.primaryTransparency.X"] == 0)
        & (refs[1]["transport.primaryTransparency.X"] == 0)
    )
    for axis in [0, 1]:
        for margin in [-1, 1]:
            inside &= ids == np.roll(ids, margin, axis)
    inside[[0, -1], :] = False
    inside[:, [0, -1]] = False

    def select(pred):
        return np.isin(ids, [m["id"] + 1 for m in mats if pred(m["name"])]) & inside

    masks = {
        "opaque": (ids > 0) & inside,
        "truckPaint": select(lambda n: "vehTruck_vehicle04_1_m_veh_carpaint" in n),
        "pavement": select(lambda n: "asphalt" in n),
        "workshopClapboard": select(lambda n: "workshop-exposed-clapboard" in n),
        "workshopRoof": select(lambda n: any(finish in n for finish in ("weathered-workshop-standing-seam", "weathered-workshop-corrugated-iron"))),
    }
    pos = layer_rgb(refs[0], "Position")[:, :, [0, 2, 1]].copy()
    pos[:, :, 2] *= -1
    ov, cv = projections(pos, ch(base, "normals"))
    oldind = ch(base, "indirect")
    baseV = ch(base, "visibility")[:, :, 0]
    whole = ch(base, "beauty-linear")
    candidate = args.candidate / weather if args.candidate else None
    if candidate:
        signature = verify(base, candidate)
        candind = ch(candidate, "indirect")
        final = ch(candidate, "beauty-linear")
        properties = [
            "albedo",
            "normals",
            "roughness",
            "direct",
            "reflections",
            "visibility",
            "emission",
            "coverage",
        ]
        differences = {
            k: np.max(abs(ch(candidate, k) - ch(base, k)), axis=2) for k in properties
        }
        disputed = np.logical_or.reduce([a > 0 for a in differences.values()])
        gravel = np.isin(
            ids,
            [
                m["id"] + 1
                for m in mats
                if m["name"] == "graded-gravel-pavement-transition"
            ],
        )
        if np.any(disputed & ~gravel) or disputed.sum() > 0.0002 * ids.size:
            raise ValueError(
                "Disagreement on intrinsic or held-fixed AOV outside transparent gravel boundary."
            )
        excluded = disputed.copy()
        for dy in [-1, 0, 1]:
            for dx in [-1, 0, 1]:
                excluded |= np.roll(disputed, (dy, dx), (0, 1))
        masks = {k: v & ~excluded for k, v in masks.items()}
        control = {k: float(v[~excluded].max()) for k, v in differences.items()}
        disagreement = {
            "samples": int(disputed.sum()),
            "withOnePixelRim": int(excluded.sum()),
            "material": "graded-gravel-pavement-transition",
            "perPropertyGlobalMaximum": {
                k: float(v.max()) for k, v in differences.items()
            },
        }
    rows = {}
    for name, m in masks.items():
        if not m.any():
            continue
        gain = cv / np.maximum(ov, 1e-6) - 1
        # Bounce is nonnegative. Assigning all measured old indirect to unoccluded sky
        # gives the upper bound in brightened pixels and the lower bound in dimmed ones.
        r = {
            "pixels": int(m.sum()),
            "existingVisibilityMean": float(baseV[m].mean()),
            "cpuVisibilityBeforeMean": float(ov[m].mean()),
            "cpuVisibilityAfterMean": float(cv[m].mean()),
            "cpuVisibilityMeanAbsoluteRegistrationError": float(
                abs(ov[m] - baseV[m]).mean()
            ),
            "oldDiffuseIndirectY": float(np.mean(oldind[m] @ Y)),
            "meanUpperBoundIndirectYChange": float(
                np.mean((oldind[m] @ Y) * np.maximum(0, gain[m]))
            ),
            "meanLowerBoundIndirectYChange": float(
                np.mean((oldind[m] @ Y) * np.minimum(0, gain[m]))
            ),
        }
        if candidate:
            r.update(
                {
                    "newDiffuseIndirectY": float(np.mean(candind[m] @ Y)),
                    "diffuseIndirectRelativeDelta": rel(m, candind, oldind),
                    "referenceY": float(np.mean(ref[m] @ Y)),
                    "masksOldNew": {},
                }
            )
            for k in ["beauty-opaque", "beauty-composite"]:
                a = ch(base, k)
                b = ch(candidate, k)
                vals = {}
                for label, j in [("old", a), ("new", b)]:
                    st = statistics(j, ref, m)
                    st["debiasedRMSE"] = float(
                        np.sqrt(
                            max(0, np.mean((j[m] - refA[m]) * (j[m] - refB[m])))
                            / max(1e-12, np.mean(refA[m] * refB[m]))
                        )
                    )
                    vals[label] = {
                        q: st[q]
                        for q in [
                            "debiasedRMSE",
                            "relativeRMSE",
                            "relativeLuminanceBias",
                            "meanAbsoluteRadianceError",
                        ]
                    }
                r["masksOldNew"][k] = vals
        if indirect_ref is not None:
            r["referenceDiffuseIndirectY"] = float(np.mean(indirect_ref[m] @ Y))
            r["indirectSeedMeanSpreadHalfY"] = float(
                abs(np.mean((radiances[0][m] - radiances[1][m]) @ Y)) * 0.5
            )
            for label, arr in [("old", oldind)] + (
                [("new", candind)] if candidate else []
            ):
                st = statistics(arr, indirect_ref, m)
                r[label + "IndirectComparison"] = {
                    k: st[k]
                    for k in [
                        "relativeRMSE",
                        "relativeLuminanceBias",
                        "meanAbsoluteRadianceError",
                    ]
                }
        rows[name] = r
        print(
            weather,
            name,
            r["pixels"],
            "V %.3f->%.3f"
            % (r["cpuVisibilityBeforeMean"], r["cpuVisibilityAfterMean"]),
            "I",
            round(r["oldDiffuseIndirectY"], 4),
            round(r.get("newDiffuseIndirectY", 0), 4),
            "linear",
            [
                (round(v["relativeRMSE"], 4), round(v["relativeLuminanceBias"], 4))
                for v in r.get("masksOldNew", {}).get("beauty-opaque", {}).values()
            ],
        )
    report[weather] = {"regions": rows}
    if candidate:
        report[weather].update(
            {
                "coverageDisagreement": disagreement,
                "retainedAOVMaxAbsDifference": control,
                "exactGeometrySHA256": signature,
            }
        )
(out / ("gpu-results.json" if args.candidate else "cpu-estimate.json")).write_text(
    json.dumps(report, indent=2)
)
