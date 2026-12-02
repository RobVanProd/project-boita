"""Build a static, locally browsable index of a verified eight-camera, six-weather capture."""

import argparse
import html
import json
import os
from pathlib import Path
from urllib.parse import quote

from PIL import Image


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ["matrix", "references", "destination"]:
        parser.add_argument(key, type=Path)
    args = parser.parse_args()
    args.destination.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((args.matrix / "matrix.json").read_text())
    presets = json.loads(
        (Path(__file__).resolve().parents[1] / "presets.json").read_text()
    )["presets"]
    labels = {p["id"]: p["label"] for p in presets}
    conditions = ["noon", "sunset", "dusk", "night", "overcast", "wet"]
    required = {(camera, weather) for camera in labels for weather in conditions}
    observed = {
        (r["preset"], r["weather"])
        for r in manifest["records"]
        if r["status"] == "CAPTURED"
    }
    if (
        manifest["status"] != "CAPTURED"
        or required != observed
        or len(manifest["records"]) != len(required)
    ):
        raise ValueError("Incomplete native camera matrix")

    def relative(p):
        return quote(os.path.relpath(p, args.destination).replace(os.sep, "/"))

    def cards(weather):
        images = []
        for camera, label in labels.items():
            stem = camera + "-" + weather
            reference = args.references / (stem + ".png")
            source = reference if reference.is_file() else args.matrix / (stem + ".png")
            thumb = args.destination / (stem + ".jpg")
            with Image.open(source) as im:
                if im.size != (1920, 1080):
                    raise ValueError(f"Unexpected source size: {source}")
                im.convert("RGB").resize((480, 270), Image.Resampling.LANCZOS).save(
                    thumb, quality=87
                )
            images.append(
                f'<a href="{relative(source)}"><img loading="lazy" src="{thumb.name}" alt="{html.escape(label)} in {weather}"><span>{camera} · {html.escape(label)}</span></a>'
            )
        return f'<section id="{weather}"><h2>{weather.title()}</h2><div class="grid">{"".join(images)}</div></section>'

    nav = "".join(f'<a href="#{w}">{w.title()}</a>' for w in conditions)
    sections = "".join(cards(w) for w in conditions)
    css = """*{box-sizing:border-box}body{margin:0;background:#142321;color:#f4f7f1;font:16px/1.45 system-ui,sans-serif}main{max-width:1600px;margin:auto;padding:3rem clamp(1rem,4vw,4rem)}h1{font-size:clamp(2rem,5vw,3.8rem);margin:0}h2{font-size:1.5rem;margin:3rem 0 .7rem}a{color:inherit}nav{display:flex;flex-wrap:wrap;gap:1rem}p{color:#c2d1c9;margin:.5rem 0 1rem}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,245px),1fr));gap:1.2rem .8rem}.grid a{text-decoration:none}.grid a:focus-visible{outline:3px solid #f5bb7a}.grid img{display:block;width:100%;aspect-ratio:16/9;background:#263936}.grid span{display:block;margin:.4rem 0}footer{margin-top:3rem;color:#b7c6bd}"""
    page = f'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BIOTA camera gallery</title><style>{css}</style><main><h1>BIOTA camera gallery</h1><p>48 native WebGPU views at 1920 × 1080, frozen at 42 seconds. Select an image to open it at full resolution.</p><nav>{nav}</nav>{sections}<footer>Bundle {html.escape(manifest["bundle"]["sha256"])} · <a href="{relative(args.matrix / "matrix.json")}">Capture manifest</a></footer></main></html>'
    (args.destination / "index.html").write_text(page, encoding="utf8")


if __name__ == "__main__":
    main()
