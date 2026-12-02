"""Summarize the registered native cabin light and shadow controls."""

import argparse, gzip, json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import binary_erosion

p = argparse.ArgumentParser()
p.add_argument("native", type=Path)
p.add_argument("out", type=Path)
p.add_argument(
    "--ids",
    type=Path,
    help="Per-object ID control captured on the same registered cameras and bundle",
)
arg = p.parse_args()
arg.out.mkdir(parents=True, exist_ok=True)
cap = json.loads((arg.native / "capture.json").read_text())
weights = np.array([0.2126, 0.7152, 0.0722])


def luminance(a):
    return np.einsum("...c,c->...", a, weights)


def srgb(x):
    x = np.clip(x, 0, 1)
    return (
        (255 * np.where(x <= 0.0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - 0.055))
        .round()
        .astype("uint8")
    )


def angle(a, b):
    den = np.linalg.norm(a) * np.linalg.norm(b)
    return float(np.degrees(np.arccos(np.clip(np.dot(a, b) / max(den, 1e-9), -1, 1))))


def quant(v):
    return (
        dict(zip(("p05", "median", "p95"), np.quantile(v, [0.05, 0.5, 0.95]).tolist()))
        if len(v)
        else {}
    )


report = {
    "bundle": cap["bundle"],
    "adapter": cap["info"]["adapter"],
    "revision": cap["info"]["revision"],
    "cameras": cap["info"]["cameras"],
    "surfaces": cap["info"]["surfaces"],
    "crops": cap["crops"],
    "views": {},
}
for view, (x, y, w, h) in cap["crops"].items():

    def load(mode, channel):
        file = arg.native / (f"{view}-{mode}-{channel}.f32.gz")
        with gzip.open(file, "rb") as f:
            return np.frombuffer(f.read(), dtype="<f4").reshape(h, w, 3)

    if arg.ids:
        control = json.loads((arg.ids / "capture.json").read_text())
        if (
            control["bundle"] != cap["bundle"]
            or control["info"]["cameras"] != cap["info"]["cameras"]
        ):
            raise ValueError("ID registration differs")
        ids = np.frombuffer(
            gzip.open(arg.ids / (view + "-id-albedo.f32.gz")).read(), dtype="<f4"
        ).reshape(h, w, 3)
    else:
        ids = load("id", "albedo")
    planes = {
        c: load("original", c)
        for c in [
            "beauty-opaque",
            "beauty-linear",
            "albedo",
            "direct",
            "indirect",
            "reflections",
            "normals",
            "visibility",
        ]
    }
    planes.update(
        {
            k: load(k, "direct")
            for k in ["no-receiver-shadow", "no-cabin-casters", "no-gloss"]
        }
    )
    planes["matte-reflections"] = load("no-gloss", "reflections")
    labels = ["skin", "shirt", "cabin"]
    masks = {
        label: binary_erosion(
            (ids[..., i] > 0.98) & (np.sum(np.delete(ids, i, axis=2), axis=2) < 0.01),
            iterations=2,
        )
        for i, label in enumerate(labels)
    }
    sums = {}
    for name, mask in masks.items():
        sums[name] = {
            "pixels": int(mask.sum()),
            "means": {
                c: float(luminance(a[mask]).mean())
                for c, a in planes.items()
                if c != "normals" and mask.any()
            },
            "quantiles": {
                c: quant(luminance(a[mask]))
                for c, a in planes.items()
                if c != "normals" and mask.any()
            },
        }
    if any(
        v["pixels"] < 100 or abs(v["means"]["matte-reflections"]) > 0.0005
        for v in sums.values()
    ):
        raise ValueError(
            "Material IDs or independent zero-specular control did not resolve: " + view
        )
    raw = cap["info"]["witness"][view]
    segments = []
    for line, label in enumerate(labels[:2]):
        mask = masks[label]
        rows = []
        for r in raw:
            i, j = r["x"] - x, r["y"] - y
            if r["line"] != line or not (0 <= i < w and 0 <= j < h and mask[j, i]):
                continue
            n = planes["normals"][j, i]
            nr = np.linalg.norm(n)
            if nr < 0.5:
                continue
            rows.append(
                dict(
                    r,
                    normal=n.tolist(),
                    smoothError=angle(n, r["smooth"]),
                    faceError=angle(n, r["face"]),
                    radiance={
                        c: float(luminance(a[j, i]))
                        for c, a in planes.items()
                        if c != "normals"
                    },
                )
            )
        pairs = []
        for left, right in zip(rows, rows[1:]):
            if (
                max(abs(left["x"] - right["x"]), abs(left["y"] - right["y"])) != 1
                or np.linalg.norm(np.subtract(left["world"], right["world"])) > 0.006
            ):
                continue
            delta = {
                c: right["radiance"][c] - value for c, value in left["radiance"].items()
            }
            pairs.append(
                dict(
                    x=right["x"],
                    y=right["y"],
                    triangle=left["t"] != right["t"],
                    normal=angle(left["normal"], right["normal"]),
                    referenceNormal=angle(left["smooth"], right["smooth"]),
                    relative=abs(delta["beauty-opaque"])
                    / max(
                        0.02,
                        (
                            left["radiance"]["beauty-opaque"]
                            + right["radiance"]["beauty-opaque"]
                        )
                        * 0.5,
                    ),
                    delta=delta,
                )
            )
        events = [row for row in pairs if row["relative"] >= 0.025]

        def energy(sample):
            return {
                c: sum(abs(r["delta"][c]) for r in sample)
                for c in planes
                if c != "normals"
            }

        segments.append(
            {
                "surface": label,
                "pixels": len(rows),
                "nativeNormalVsSmoothDegrees": quant([r["smoothError"] for r in rows]),
                "nativeNormalVsFaceDegrees": quant([r["faceError"] for r in rows]),
                "adjacentPairs": len(pairs),
                "events": len(events),
                "edgesAtTriangleBoundary": sum(r["triangle"] for r in events),
                "triBoundaryPairs": sum(r["triangle"] for r in pairs),
                "gradientStrengthAtEvents": energy(events),
                "eventNormalDegrees": quant([r["normal"] for r in events]),
                "eventReferenceNormalDegrees": quant(
                    [r["referenceNormal"] for r in events]
                ),
                "eventsData": events,
            }
        )
    report["views"][view] = {"surfaces": sums, "witnessLines": segments}

    def pixel(a):
        return Image.fromarray(a).resize((408, 288), Image.Resampling.LANCZOS)

    display = (
        Image.open(arg.native / (view + "-original-display.png"))
        .convert("RGB")
        .crop((x, y, x + w, y + h))
    )
    card = Image.new("RGB", (3 * 408, 3 * (288 + 29)), (27, 31, 32))
    draw = ImageDraw.Draw(card)
    panels = [
        ("Display", display),
        ("Albedo", pixel(srgb(planes["albedo"]))),
        (
            "World shading normals",
            pixel(
                np.clip((planes["normals"] * 0.5 + 0.5) * 255, 0, 255).astype("uint8")
            ),
        ),
        ("Direct, scene-linear to sRGB", pixel(srgb(planes["direct"]))),
        ("Direct, receiver shadows off", pixel(srgb(planes["no-receiver-shadow"]))),
        ("Direct, car casters off", pixel(srgb(planes["no-cabin-casters"]))),
        ("Diffuse indirect, 4x", pixel(srgb(planes["indirect"] * 4))),
        ("Indirect specular, 4x", pixel(srgb(planes["reflections"] * 4))),
        ("Direct, specular removed", pixel(srgb(planes["no-gloss"]))),
    ]
    for i, (name, panel) in enumerate(panels):
        col, row = i % 3, i // 3
        dx, dy = col * 408, row * 317
        draw.text(
            (dx + 8, dy + 5), name, fill="white", font=ImageFont.load_default(size=15)
        )
        card.paste(panel.resize((408, 288), Image.Resampling.LANCZOS), (dx, dy + 29))
    card.save(arg.out / (view + "-cabin-controls.jpg"), quality=94, subsampling=0)
(arg.out / "cabin-light.json").write_text(
    json.dumps(report, indent=2) + "\n", encoding="utf8"
)
for v, d in report["views"].items():
    print(v, d["surfaces"])
    for l in d["witnessLines"]:
        print(
            l["surface"],
            l["pixels"],
            l["events"],
            l["edgesAtTriangleBoundary"],
            l["nativeNormalVsSmoothDegrees"],
            l["nativeNormalVsFaceDegrees"],
            l["gradientStrengthAtEvents"],
        )
