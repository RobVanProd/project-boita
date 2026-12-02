"""Register the photographed sky against the recorded display camera using CPU image analysis."""
import argparse
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates, minimum_filter, spline_filter
from scipy.optimize import least_squares, minimize


NAMES = ["fixed-42", "fixed-102", "translated"] + [f"yaw-{i:02}" for i in range(1, 11)]
WIDTH, HEIGHT = 960, 540
SEARCH = 8.0
GUARDS = {
    "minCommonRays": 1000, "minSpanXPx": 180, "minSpanYPx": 60,
    "maxStationaryPx": 0.20, "maxTranslationPx": 0.20,
    "maxYawMedianPx": 0.12, "maxYawPx": 0.25,
    "minTranslationM": 4, "minFinalYawDegrees": 10,
}


def read_camera(pose):
    matrix = np.asarray(pose["world"], dtype=float).reshape(4, 4).T
    rotation, center = matrix[:3, :3], matrix[:3, 3]
    if not np.all(np.isfinite(matrix)) or not np.allclose(rotation.T @ rotation, np.eye(3), atol=1e-6):
        raise ValueError("Invalid display camera transform")
    if abs(pose["aspect"] - WIDTH / HEIGHT) > 1e-5 or not 5 < pose["fov"] < 150:
        raise ValueError("Expected the 960 x 540 capture aspect and a finite perspective lens")
    focal = HEIGHT * 0.5 / np.tan(np.radians(pose["fov"] * 0.5))
    return rotation, center, focal


def read_foreground(metadata):
    info = json.loads(metadata.read_text())
    payload = (metadata.parent / info["file"]).read_bytes()
    if hashlib.sha256(payload).hexdigest() != info["sha256"] or info["type"] != "float32-le-world-triangle-xyz":
        raise ValueError("Invalid foreground mesh metadata or checksum")
    vertices = np.frombuffer(payload, dtype="<f4").reshape(-1, 3, 3)
    if len(vertices) != info["triangles"] or not np.isfinite(vertices).all():
        raise ValueError("Invalid foreground triangle soup")
    return vertices


def foreground_coverage(vertices, rotation, center, focal):
    # Pixel centers have integer coordinates. Conservative binary rasterization
    # retains even subpixel cable segments that look blue over a bright cloud.
    triangles = (vertices - center) @ rotation
    triangles = triangles[(triangles[:, :, 2] < -.01).any(axis=1)]
    image = Image.new("L", (WIDTH * 2, HEIGHT * 2))
    draw = ImageDraw.Draw(image)
    for tri in triangles:
        if np.max(tri[:, 2]) >= -.01:
            poly = []
            for a, b in zip(tri, np.roll(tri, -1, axis=0)):
                if a[2] < -.01:
                    poly.append(a)
                if (a[2] < -.01) != (b[2] < -.01):
                    poly.append(a + (b-a) * ((-.01-a[2]) / (b[2]-a[2])))
            tri = np.asarray(poly)
        u = -2*focal*tri[:, 0]/tri[:, 2] + WIDTH
        v = 2*focal*tri[:, 1]/tri[:, 2] + HEIGHT
        if u.max() >= 0 and v.max() >= 0 and u.min() < 2*WIDTH and v.min() < 2*HEIGHT:
            draw.polygon(list(zip(u, v)), fill=255)
    return np.asarray(image).reshape(HEIGHT, 2, WIDTH, 2).max(axis=(1, 3)) != 0


def collect(folder, x, y, foreground=None):
    metadata = folder / "capture.json"
    if metadata.is_file() and json.loads(metadata.read_text(encoding="utf-8-sig"))["status"] != "COMPLETE":
        raise ValueError(f"Incomplete capture in {folder}")
    poses = json.loads((folder / "pose.json").read_text(encoding="utf-8-sig"))
    r0, c0, f0 = read_camera(poses[NAMES[0]])
    rays = r0 @ np.array([(x + .5 - WIDTH / 2) / f0, -(y + .5 - HEIGHT / 2) / f0, -np.ones_like(x)])
    keep = np.ones(len(x), dtype=bool)
    samples = {}
    for name in NAMES:
        pose = poses[name]
        if "time" in pose and pose["time"] != (102 if name == "fixed-102" else 42):
            raise ValueError(f"Incorrect captured clock for {name}")
        rotation, center, focal = read_camera(pose)
        relative = rotation.T @ rays
        u = -focal * relative[0] / relative[2] + WIDTH / 2 - .5
        v = focal * relative[1] / relative[2] + HEIGHT / 2 - .5
        with Image.open(folder / (name + ".png")) as source:
            if source.size != (WIDTH, HEIGHT):
                raise ValueError(f"Unexpected dimensions for {folder}/{name}")
            rgb = np.asarray(source.convert("RGB"), dtype=np.float32)
        red, green, blue = np.moveaxis(rgb, -1, 0)
        luma = rgb @ np.array([.299, .587, .114], dtype=np.float32)
        sky = (red > 98) & (green > 110) & (blue > 120) & (blue > green - 3) & (blue > red - 7)
        if foreground is not None:
            sky &= ~foreground_coverage(foreground, rotation, center, focal)
        if name == NAMES[0]:
            gy, gx = np.gradient(gaussian_filter(luma, 1.2))
            keep &= np.hypot(gx[y, x], gy[y, x]) > .38
        # Every candidate offset and its interpolation footprint must stay on the image and in clear sky.
        safe = minimum_filter(sky, size=19, mode="constant")
        ui = np.round(u).astype(int).clip(0, WIDTH - 1)
        vi = np.round(v).astype(int).clip(0, HEIGHT - 1)
        keep &= ((relative[2] < 0) & (u >= 9) & (u <= WIDTH - 10)
                 & (v >= 9) & (v <= HEIGHT - 10) & safe[vi, ui])
        angle = np.degrees(np.arccos(np.clip((np.trace(r0.T @ rotation) - 1) / 2, -1, 1)))
        samples[name] = (luma, u, v, float(np.linalg.norm(center - c0)), float(angle))
    return keep, samples, poses


def register(reference, image, u, v):
    def loss(offset):
        # The common mask excludes the entire boundary search band.
        sampled = map_coordinates(image, [v + offset[1], u + offset[0]], order=1, mode="constant", cval=np.nan)
        error = np.abs(sampled - reference)
        return np.mean(np.where(error <= 3, .5 * error**2, 3 * (error - 1.5)))

    result = minimize(loss, [0., 0.], method="Powell", bounds=[(-SEARCH, SEARCH)] * 2,
                      options={"xtol": 1e-4, "ftol": 1e-7})
    if not result.success or not np.all(np.isfinite(result.x)) or np.max(np.abs(result.x)) >= SEARCH - .015:
        raise ValueError("Offset fit failed or reached its search bound")
    unshifted = map_coordinates(image, [v, u], order=1) - reference
    return {
        "offsetPx": result.x.tolist(), "displacementPx": float(np.linalg.norm(result.x)),
        "rmsLumaAtPrediction": float(np.sqrt(np.mean(unshifted**2))),
    }


def register_cubic(source, target, x, y, u, v):
    # A second estimator independently fits a robust residual using a
    # low-pass cubic interpolant, with a constant photometric nuisance term.
    a = gaussian_filter(source.astype(float), .8)[y, x]
    coefficients = spline_filter(gaussian_filter(target.astype(float), .8))
    def residual(p):
        return map_coordinates(coefficients, [v+p[1], u+p[0]], order=3, prefilter=False) - a - p[2]
    fit = least_squares(residual, [0., 0., 0.], bounds=([-SEARCH,-SEARCH,-32],[SEARCH,SEARCH,32]),
                        loss="soft_l1", f_scale=1, ftol=1e-10, xtol=1e-10)
    if not fit.success or np.max(np.abs(fit.x[:2])) >= SEARCH-.015:
        raise ValueError("Independent cubic registration failed")
    return {"offsetPx": fit.x[:2].tolist(), "displacementPx":float(np.linalg.norm(fit.x[:2])),
            "photometricOffsetCodes":float(fit.x[2])}


def score(samples, poses, x, y, common, cubic=False):
    reference = samples[NAMES[0]][0][y[common], x[common]]
    measurements = {}
    for name in NAMES[1:]:
        image, u, v, distance, angle = samples[name]
        fit = (register_cubic(samples[NAMES[0]][0], image, x[common], y[common], u[common], v[common])
               if cubic else register(reference, image, u[common], v[common]))
        measurements[name] = {**fit,
                              "distanceM": distance, "angularChangeDegrees": angle}
    fixed, moved = measurements["fixed-102"], measurements["translated"]
    turns = [measurements[name] for name in NAMES if name.startswith("yaw-")]
    yaw_errors = [t["displacementPx"] for t in turns]
    fixed_pose = fixed["distanceM"] < .001 and fixed["angularChangeDegrees"] < .001
    translated_pose = moved["distanceM"] >= GUARDS["minTranslationM"] and moved["angularChangeDegrees"] < .02
    angles = [0.] + [t["angularChangeDegrees"] for t in turns]
    sweep = angles[-1] >= GUARDS["minFinalYawDegrees"] and min(np.diff(angles)) > .15
    metrics = {"stationaryPx": fixed["displacementPx"], "translationPx": moved["displacementPx"],
               "yawMedianPx": float(np.median(yaw_errors)), "yawMaxPx": max(yaw_errors)}
    checks = {"stationaryPose": fixed_pose, "translationPose": translated_pose, "progressiveYaw": bool(sweep),
              "stationaryBearing": metrics["stationaryPx"] <= GUARDS["maxStationaryPx"],
              "translationBearing": metrics["translationPx"] <= GUARDS["maxTranslationPx"],
              "medianYawBearing": metrics["yawMedianPx"] <= GUARDS["maxYawMedianPx"],
              "worstYawBearing": metrics["yawMaxPx"] <= GUARDS["maxYawPx"]}
    return {"passed": all(checks.values()), "checks": checks, "metrics": metrics, "poses": measurements,
            "clockMetadataPresent": all("time" in poses[n] for n in NAMES)}


def analyze(folders, full_width=False, foreground=None, cubic=False):
    # Retain the original window for exact replays. With new skyline geometry,
    # measure every jointly visible textured patch across the upper third.
    # Both runs still use identical rays, clear-sky margins and error limits.
    left, top, right = (0, 0, WIDTH) if full_width else (int(WIDTH * .265), 37, int(WIDTH * .62))
    yy, xx = np.mgrid[top:int(HEIGHT * .34), left:right]
    x, y = xx.ravel(), yy.ravel()
    records = {key: collect(folder, x, y, foreground) for key, folder in folders.items()}
    common = np.ones(len(x), dtype=bool)
    initial = records["candidate"][2][NAMES[0]]["world"]
    for keep, _, poses in records.values():
        if not np.allclose(initial, poses[NAMES[0]]["world"], atol=1e-5, rtol=0):
            raise ValueError("Initial cameras differ across captures")
        common &= keep
    n = int(common.sum())
    span = [int(np.ptp(axis[common])) if n else 0 for axis in (x, y)]
    if n < GUARDS["minCommonRays"] or span[0] < GUARDS["minSpanXPx"] or span[1] < GUARDS["minSpanYPx"]:
        raise ValueError(f"Insufficient common textured sky coverage: {n} rays spanning {span} pixels")
    runs = {key: score(samples, poses, x, y, common, cubic) for key, (_, samples, poses) in records.items()}
    return {"passed": runs["candidate"]["passed"], "resolution": [WIDTH, HEIGHT], "commonSkyRays": n,
            "referenceSpanPx": span, "thresholds": GUARDS, "runs": runs}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--candidate", type=Path, required=True, help="Directory with pose.json and all 13 PNGs")
    parser.add_argument("--baseline", type=Path, help="Optional comparison, restricted to the same surviving rays")
    parser.add_argument("--out", type=Path, required=True, help="Output JSON with per-pose offsets and checks")
    parser.add_argument("--full-width", action="store_true", help="Evaluate the upper third across the full image width")
    parser.add_argument("--foreground", type=Path, help="Checksum manifest from sky-occluders.mjs, shared by both captures")
    parser.add_argument("--cubic", action="store_true", help="Independent smooth cubic and robust photometric registration")
    args = parser.parse_args()
    folders = {"candidate": args.candidate}
    if args.baseline:
        folders["baseline"] = args.baseline
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps({"status": "INCOMPLETE", "passed": False}), encoding="utf-8")
    try:
        report = analyze(folders, args.full_width, read_foreground(args.foreground) if args.foreground else None, args.cubic)
        report["status"] = "PASSED" if report["passed"] else "FAILED"
    except (OSError, ValueError, KeyError) as error:
        report = {"status": "FAILED", "passed": False, "error": str(error)}
    report["searchRegion"] = "full-width upper third" if args.full_width else "original road window"
    report["foreground"] = str(args.foreground) if args.foreground else None
    report["estimator"] = "Gaussian cubic soft-L1 with photometric intercept" if args.cubic else "bilinear Huber"
    report["inputs"] = {key: str(folder.resolve()) for key, folder in folders.items()}
    args.out.write_text(json.dumps(report, indent=2, allow_nan=False), encoding="utf-8")
    print(report["status"], report.get("error", ""), args.out)
    for key, run in report.get("runs", {}).items():
        print(key, json.dumps(run["metrics"]))
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
