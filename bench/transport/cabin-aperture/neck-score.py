"""Statically pair the native neck crops and count the ray-traced receiver changes."""
import hashlib
import json
from pathlib import Path
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont


def read(file):
    return json.loads(file.read_text(encoding="utf8"))


def main():
    baseline, candidate, baseline_cpu, candidate_cpu, out = map(Path, sys.argv[1:])
    out.mkdir(exist_ok=True, parents=True)
    inputs = read(baseline_cpu / "masks.json")
    if inputs["labels"] != read(candidate_cpu / "masks.json")["labels"]:
        raise ValueError("Material labels differ")
    cases = {}
    for record in inputs["result"]:
        view, time = record["view"], record["time"]
        token = f"{view}-{time:g}"
        old = np.fromfile(baseline_cpu / f"{token}.u8", "u1")
        new = np.fromfile(candidate_cpu / f"{token}.u8", "u1")
        if len(old) != len(new) or len(new) != 384 * 260:
            raise ValueError("Wrong material crop size")
        if (new == 2).any() or ((old != 4) & (new == 4)).any():
            raise ValueError(f"Procedural neck or newly exposed empty ray in {token}")
        changes = {label: int(((old == 2) & (new == i)).sum()) for i, label in enumerate(inputs["labels"])}
        cases[token] = {"crop": record["crop"], "originalProceduralPixels": int((old == 2).sum()),
                        "nearestAfterRemovingOverlap": changes}
    natal = {}
    for path in sorted(candidate.glob("*.json")):
        case = path.stem
        original, revision = read(baseline / path.name), read(path)
        for key in ("camera", "lens", "sunDirection"):
            if np.max(np.abs(np.array(original[key]) - revision[key])) > 1e-7:
                raise ValueError(f"{key} changed in {case}")
        for key in ("quality", "wind", "wetness", "exposure", "settleFrames"):
            if original[key] != revision[key]:
                raise ValueError(f"{key} changed in {case}")
        for root, record in ((baseline, original), (candidate, revision)):
            image = root / f"{case}.png"
            if hashlib.sha256(image.read_bytes()).hexdigest() != record["frameSHA256"]:
                raise ValueError(f"Wrong image bytes in {case}")
        natal[case] = {"old": {k: original[k] for k in ("commit", "bundle", "frameSHA256")},
                       "new": {k: revision[k] for k in ("commit", "bundle", "frameSHA256")},
                       "camera": revision["camera"], "lens": revision["lens"]}
    if len(natal) != 6:
        raise ValueError("Expected six matched native captures")

    display = [("V5-42-noon", "Side view · first station pass"),
               ("V5-101.5-noon", "Side view · opposing station pass"),
               ("V7-42-overcast", "Through the windshield · overcast")]
    sheet = Image.new("RGB", (806, 928), "#171e22")
    font = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 16)
    title = ImageFont.truetype("C:/Windows/Fonts/segoeuib.ttf", 24)
    layer = ImageDraw.Draw(sheet)
    layer.text((14, 10), "Driver neck and collar at native image scale", font=title, fill="#edf3f4")
    for i, heading in enumerate(("Overlapping geometry", "Continuous scan through the collar")):
        layer.text((14 + 397 * i, 48), heading, font=font, fill="#d8e5e6")
    for j, (case, label) in enumerate(display):
        token = case.rsplit("-", 1)[0]
        x0, y0, w, h = cases[token]["crop"]
        y = 76 + 280 * j
        for i, root in enumerate((baseline, candidate)):
            frame = Image.open(root / f"{case}.png").convert("RGB")
            sheet.paste(frame.crop((x0, y0, x0 + w, y0 + h)), (14 + 397 * i, y))
        layer.text((14, y + 261), label, font=font, fill="#d8e5e6")
    sheet.save(out / "driver-neck-fit.jpg", quality=95)
    (out / "driver-neck-fit.json").write_text(json.dumps({"native": natal, "geometry": cases}, indent=2) + "\n")


if __name__ == "__main__":
    main()
