"""Compare pre-exposure top-down linear RGB/RGBA float32 buffers with two independent Cycles renders."""

import argparse, json
from pathlib import Path
import numpy as np
from exr import read_exr, layer_rgb


def mean3(v):
    return [float(x) for x in np.mean(v, axis=0)]


def statistics(a, b, mask):
    x = a[mask].astype(np.float64)
    y = b[mask].astype(np.float64)
    if not len(x):
        return None
    diff = x - y
    scale = max(np.mean(y * y), 1e-12)
    weights = np.array([0.2126, 0.7152, 0.0722])
    lx = x @ weights
    ly = y @ weights
    return {
        "pixels": len(x),
        "runtimeMeanRGB": mean3(x),
        "referenceMeanRGB": mean3(y),
        "relativeRMSE": float(np.sqrt(np.mean(diff * diff) / scale)),
        "medianAbsoluteChannelError": float(np.median(np.max(np.abs(diff), axis=1))),
        "meanAbsoluteRadianceError": float(np.mean(np.abs(diff))),
        "relativeLuminanceBias": float((lx.mean() - ly.mean()) / max(1e-10, ly.mean())),
        "meanLuminanceRatioEV": float(np.log2(max(1e-10, lx.mean()) / max(1e-10, ly.mean()))),
        "p90AbsoluteLuminanceError": float(np.percentile(abs(lx - ly), 90)),
    }


def raw_file(p, w, h):
    raw = np.fromfile(p, "<f4")
    if raw.size not in (w * h * 3, w * h * 4):
        raise ValueError("Expected tight top-down Float32 RGB or RGBA data: " + str(p))
    a = raw.reshape(h, w, -1)[:, :, :3]
    if not np.isfinite(a).all():
        raise ValueError("Non-finite runtime HDR")
    return a


def main():
    p = argparse.ArgumentParser()
    p.add_argument("fixture", type=Path)
    p.add_argument("reference_a", type=Path)
    p.add_argument("reference_b", type=Path)
    p.add_argument("--runtime", type=Path)
    p.add_argument("--runtime-dir", type=Path)
    p.add_argument("--albedo", type=Path)
    p.add_argument("--normal", type=Path)
    p.add_argument("--output", required=True, type=Path)
    args = p.parse_args()
    layers = args.runtime_dir or args.fixture
    if args.runtime_dir:
        from match import verify

        matched_geometry = verify(args.fixture, args.runtime_dir)
    spec = json.loads((args.fixture / "scene.json").read_text(encoding="utf-8-sig"))
    a, b = read_exr(args.reference_a), read_exr(args.reference_b)
    ia = layer_rgb(a, "Combined")
    ib = layer_rgb(b, "Combined")
    h, w, _ = ia.shape
    if args.reference_a.resolve() == args.reference_b.resolve():
        raise ValueError("Two independent path-trace seeds are required.")
    if not np.isfinite(ia).all() or not np.isfinite(ib).all():
        raise ValueError("Non-finite Cycles HDR")
    ref = (ia + ib) * 0.5
    mkey = next(k for k in a if (".Material Index." in k or ".IndexMA." in k))
    mat = np.rint(a[mkey]).astype(int)
    # Multisample edge pixels blend surfaces with very different BSDFs. Thin the semantic masks by one pixel.
    interior = np.ones((h, w), bool)
    for axis in (0, 1):
        for shift in (-1, 1):
            interior &= mat == np.roll(mat, shift, axis=axis)
    interior[[0, -1], :] = False
    interior[:, [0, -1]] = False
    ids = {}
    for m in spec["materials"]:
        name = m["name"].lower()
        if any(s in name for s in ("asphalt", "road-asphalt", "road-aggregate", "ground-patch")):
            kind = "pavement"
        elif m.get("leafThickness") or "leaf" in name:
            kind = "leaf"
        elif "glass" in name or "window" in name:
            kind = "glass"
        elif m["metalness"] > 0.45 or m["clearcoat"] > 0.1 or "paint" in name:
            kind = "glossy-paint-and-metal"
        else:
            kind = "other-geometry"
        ids.setdefault(kind, []).append(m["id"] + 1)
    masks = {
        "all": np.ones_like(interior),
        "primary-geometry-interior": (mat > 0) & interior,
        "sky-interior": (mat == 0) & interior,
        **{k: np.isin(mat, n) & interior for k, n in ids.items()},
    }
    for key, selected in {
        "truck-body-paint": [
            m for m in spec["materials"] if "vehTruck_vehicle04_1_m_veh_carpaint" in m["name"]
        ],
        "calibration-18-percent": [m for m in spec["materials"] if m["name"] == "Calibration | 18 percent diffuse sphere"],
        "calibration-chrome": [m for m in spec["materials"] if m["name"] == "Calibration | chrome sphere"],
        "calibration-chart": [m for m in spec["materials"] if m["name"].startswith("Calibration | reflectance patch")],
        "wheel-rims": [m for m in spec["materials"] if "m_veh_rim" in m["name"]],
        "opaque-interior": [m for m in spec["materials"] if not m["transparent"] and not m["alphaTest"]],
    }.items():
        masks[key] = np.isin(mat, [v["id"] + 1 for v in selected]) & interior
    albedo = layer_rgb(a, "albedo")
    normal = layer_rgb(a, "Normal")

    def nonconstant(x):
        return [float(v) for v in [x.min(), x.max()]]

    stats = {
        "width": w,
        "height": h,
        "color": "unexposed scene-linear Rec.709",
        "world": spec["lighting"]["weather"],
        "convergence": {},
        "aovRanges": {
            "materialId": nonconstant(mat),
            "albedo": nonconstant(albedo),
            "normal": nonconstant(normal),
        },
        "channels": list(a),
        "semanticMaterialIds": ids,
    }
    if args.runtime_dir:
        stats["matchedGeometrySHA256"] = matched_geometry
    for k, mask in masks.items():
        if not mask.any():
            continue
        # Equal independent sample budgets: |A-B|/2 estimates the standard error of their mean.
        stats["convergence"][k] = {
            "pixels": int(mask.sum()),
            "relativeMonteCarloRMSE": float(
                np.sqrt(
                    np.mean(((ia[mask] - ib[mask]) * 0.5) ** 2) / max(1e-12, np.mean(ref[mask] ** 2))
                )
            ),
        }
    if args.runtime:
        live = raw_file(args.runtime, w, h)
        stats["beauty"] = {k: statistics(live, ref, m) for k, m in masks.items() if m.any()}
        # Independent render seeds allow a noise-debiased estimate of squared discrepancy:
        # E[(live-A)(live-B)] = (live-E[ref])². Preserve the raw uncorrected estimator too.
        for key, mask in masks.items():
            if not mask.any():
                continue
            x = live[mask].astype(np.float64)
            y = ia[mask].astype(np.float64)
            z = ib[mask].astype(np.float64)
            stats["beauty"][key]["noiseCorrectedRelativeRMSE"] = float(
                np.sqrt(max(0, np.mean((x - y) * (x - z))) / max(1e-12, np.mean(y * z)))
            )
    if args.albedo:
        live = raw_file(args.albedo, w, h)
        stats["albedo"] = {
            k: statistics(live, albedo, m) for k, m in masks.items() if m.any() and k != "sky-interior"
        }
    if (layers / "coverage.f32").is_file() and args.runtime:
        cov = raw_file(layers / "coverage.f32", w, h)
        covered = np.abs(cov - 1).max(2) < 0.002
        components = {
            name: raw_file(layers / (name + ".f32"), w, h)
            for name in ["direct", "indirect", "reflections", "emission"]
        }
        total = sum(components.values())
        beauty = raw_file(
            layers
            / ("beauty-opaque.f32" if (layers / "beauty-opaque.f32").is_file() else "beauty-linear.f32"),
            w,
            h,
        )
        leak = (
            np.all(cov == beauty, 2)
            & np.all(components["emission"] == beauty, 2)
            & (beauty.max(2) > 0.0001)
        )
        stats["closure"] = {}
        stats["matchedAlbedoOnCovered"] = {}
        stats["roughness"] = {}
        rough = raw_file(layers / "roughness.f32", w, h)[:, :, 0]
        rr = a["transport.roughness.X"]
        # Cycles sums custom AOVs along transparent paths, while the live properties explicitly hide transparent draws.
        # A zero transparency counter in both seeds identifies the mutually defined single opaque surface.
        opaque_path = (a["transport.primaryTransparency.X"] == 0) & (
            b["transport.primaryTransparency.X"] == 0
        )
        for key, mask in masks.items():
            if not mask.any():
                continue
            valid = mask & covered
            stats["closure"][key] = {
                "pixels": int(mask.sum()),
                "whiteCoveragePixels": int(valid.sum()),
                "beautyRepeatedInCoverageAndEmission": int((mask & leak).sum()),
                "allPixels": statistics(total, beauty, mask),
                "validCoverage": statistics(total, beauty, valid),
            }
            valid &= opaque_path
            if args.albedo and valid.any():
                stats["matchedAlbedoOnCovered"][key] = statistics(
                    raw_file(args.albedo, w, h), albedo, valid
                )
            if valid.any():
                stats["roughness"][key] = {
                    "singleSurfacePixels": int(valid.sum()),
                    "meanRuntime": float(rough[valid].mean()),
                    "meanReference": float(rr[valid].mean()),
                    "medianAbsError": float(np.median(abs(rough[valid] - rr[valid]))),
                }
    if args.normal:
        live = raw_file(args.normal, w, h)
        nw = normal[:, :, [0, 2, 1]].copy()
        nw[:, :, 2] *= -1
        m = (
            masks["primary-geometry-interior"]
            & (a["transport.primaryTransparency.X"] == 0)
            & (b["transport.primaryTransparency.X"] == 0)
        )
        ang = np.degrees(
            np.arccos(
                np.clip(
                    np.sum(live * nw, axis=2)
                    / np.maximum(1e-8, np.linalg.norm(live, axis=2) * np.linalg.norm(nw, axis=2)),
                    -1,
                    1,
                )
            )
        )
        stats["normalAngleDegrees"] = {
            "median": float(np.median(ang[m])),
            "p90": float(np.percentile(ang[m], 90)),
        }
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(json.dumps(stats, indent=2))
    print(
        json.dumps(
            {
                "weather": stats["world"],
                "convergence": stats["convergence"],
                "beauty": stats.get("beauty", {}).get("primary-geometry-interior"),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
