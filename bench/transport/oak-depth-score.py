"""Score native oak atlas controls without a threshold on resolved pixel coverage."""
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont


def images(root, row):
    rgba = np.asarray(Image.open(root / row["image"]).convert("RGB"), dtype=np.float32) / 255
    height, width, scale = row["height"], row["width"], row["supersample"]
    assert rgba.shape == (height * scale, width * scale, 3)
    leaves = rgba[:, :, 1]
    blocker = np.maximum(rgba[:, :, 0] - leaves, 0)
    return [a.reshape(height, scale, width, scale).mean(axis=(1, 3)) for a in (leaves, blocker)]


def soft_overlap(candidate, reference):
    return float(np.minimum(candidate, reference).sum() / max(float(np.maximum(candidate, reference).sum()), 1e-6))


def raster(crop, row, bounds):
    x, y = row["x"] - bounds[0], row["y"] - bounds[1]
    dst = np.zeros((bounds[3] - bounds[1], bounds[2] - bounds[0]), dtype=np.float32)
    dst[y:y + row["height"], x:x + row["width"]] = crop
    return dst


def score(root, receipt):
    shots = {}
    for row in receipt["frames"]:
        shots.setdefault((row["id"], row["shot"]), {})[row["mode"]] = row
    coverage, blockers = [], []
    previous = {}
    orbits = [r for r in receipt["frames"] if r["shot"].startswith("orbit-")]
    bounds = {}
    for row in orbits:
        id_ = row["id"]
        box = (row["x"], row["y"], row["x"] + row["width"], row["y"] + row["height"])
        if id_ in bounds:
            old = bounds[id_]
            box = (min(old[0], box[0]), min(old[1], box[1]), max(old[2], box[2]), max(old[3], box[3]))
        bounds[id_] = box
    for (id_, shot), modes in shots.items():
        if modes["mesh"]["diagnostic"] == "beauty":
            continue
        mesh = modes["mesh"]
        reference, reference_red = images(root, mesh)
        for mode in ("flat", "depth"):
            row = modes[mode]
            assert all(row[key] == mesh[key] for key in ("x", "y", "width", "height", "supersample"))
            candidate, red = images(root, row)
            data = {"oak": id_, "shot": shot, "mode": mode, "selectedFrame": row["frame"]}
            if mesh["diagnostic"] == "blocker":
                data.update({"offsetMetres": row["distance"], "meshRedPixels": float(reference_red.sum()),
                             "proxyRedPixels": float(red.sum()), "blockerOverlap": soft_overlap(red, reference_red),
                             "redAbsoluteErrorPixels": float(np.abs(red - reference_red).sum())})
                blockers.append(data)
                continue
            data.update({"iou": soft_overlap(candidate, reference), "meshPixels": float(reference.sum()),
                         "proxyPixels": float(candidate.sum()),
                         "areaBiasPercent": float((candidate.sum() / reference.sum() - 1) * 100)})
            if shot.startswith("orbit-"):
                delta_error = raster(candidate - reference, row, bounds[id_])
                key = (id_, mode)
                if key in previous:
                    last_frame, last = previous[key]
                    data["atlasFrameChanged"] = last_frame != row["frame"]
                    data["motionErrorVsMeanMeshPixels"] = float(np.abs(delta_error - last).sum() / reference.sum())
                previous[key] = (row["frame"], delta_error)
            coverage.append(data)
    return coverage, blockers


def summarize(coverage):
    result = {}
    for mode in ("flat", "depth"):
        selected = [r for r in coverage if r["mode"] == mode and r["shot"].startswith("orbit-")]
        if selected:
            result[mode] = {
                "orbitFrames": len(selected),
                "iouMedian": float(np.median([r["iou"] for r in selected])),
                "iouMinimum": min(r["iou"] for r in selected),
                "meanAreaBiasPercent": float(np.mean([r["areaBiasPercent"] for r in selected])),
                "medianMotionError": float(np.median([r["motionErrorVsMeanMeshPixels"] for r in selected
                                                     if "motionErrorVsMeanMeshPixels" in r])),
                "worstMotionError": max(r["motionErrorVsMeanMeshPixels"] for r in selected
                                        if "motionErrorVsMeanMeshPixels" in r),
            }
    return result


def comparison(root, receipt, coverage):
    canvas = Image.new("RGB", (984, 642), "#1c231e")
    draw = ImageDraw.Draw(canvas)
    font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 18)
    title = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 24)
    draw.text((18, 14), "Coastal live oaks at the registered shoreline camera", fill="#f5f6ef", font=title)
    draw.text((18, 48), "Isolated native WebGPU leaf coverage · display enlarged", fill="#cfdbce", font=font)
    modes = {"mesh": "Production leaf mesh", "flat": "Flat atlas", "depth": "Sampled depth"}
    columns = dict(zip(modes, (8, 334, 660)))
    for mode, label in modes.items():
        draw.text((columns[mode] + 16, 84), label, fill="#f5f6ef", font=font)
    for j, specimen in enumerate(receipt["specimens"]):
        for row in receipt["frames"]:
            if row["id"] != specimen or row["shot"] != "registered":
                continue
            x, y = columns[row["mode"]], 118 + j * 248
            crop = Image.open(root / row["image"]).convert("RGB")
            crop.thumbnail((285, 194))
            scale = min(285 / crop.width, 194 / crop.height)
            crop = crop.resize((round(crop.width * scale), round(crop.height * scale)), Image.Resampling.NEAREST)
            draw.rectangle((x + 5, y, x + 314, y + 204), fill="black")
            canvas.paste(crop, (x + 160 - crop.width // 2, y + 102 - crop.height // 2))
            measure = next((r for r in coverage if r["shot"] == "registered" and r["oak"] == specimen
                            and r["mode"] == row["mode"]), None)
            label = specimen if measure is None else f'{specimen}  ·  overlap {measure["iou"]:.3f}'
            draw.text((x + 16, y + 214), label, fill="#cfdbce", font=font)
    return canvas


def main():
    root = Path(sys.argv[1])
    receipt = json.loads((root / "receipt.json").read_text(encoding="utf8"))
    coverage, blockers = score(root, receipt)
    results = {"source": receipt["source"], "adapter": receipt["adapter"], "coverage": coverage,
               "blockers": blockers, "orbitSummary": summarize(coverage)}
    (root / "results.json").write_text(json.dumps(results, indent=2) + "\n", encoding="utf8")
    comparison(root, receipt, coverage).save(root / "comparison.png")
    print(json.dumps({"registered": [r for r in coverage if r["shot"] == "registered"],
                      "orbit": results["orbitSummary"], "blockers": blockers}, indent=2))


if __name__ == "__main__":
    main()
