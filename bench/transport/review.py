"""Local, side-by-side evaluation of two public builds and the paired Cycles fixture."""
import argparse
from html import escape
import shutil
from pathlib import Path
import numpy as np
from PIL import Image
from exr import layer_rgb, read_exr
import json

WEATHERS = {"noon": .92, "sunset": .95, "overcast": 1., "wet": 1.}
VIEWS = ["albedo", "normals", "roughness", "direct", "indirect", "visibility", "reflections"]

def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= .0031308, 12.92*x, 1.055*np.power(x, 1/2.4)-.055)

def display(x, exposure):
    # Same linear sRGB / ACES fit used by the r181 display pipeline.
    incoming = np.array([[.59719,.35458,.04823],[.076,.90834,.01566],[.0284,.13383,.83777]])
    outgoing = np.array([[1.60475,-.53108,-.07367],[-.10208,1.10813,-.00605],[-.00327,-.07276,1.07602]])
    v = (np.maximum(x,0)*exposure/.6) @ incoming.T
    fitted = (v*(v+.0245786)-.000090537)/(v*(v+.4329510)*.983729+.238081)
    return srgb(fitted @ outgoing.T)

def save(filename, image):
    if not np.isfinite(image).all():
        raise ValueError(f"Nonfinite image {filename}")
    Image.fromarray((np.clip(image,0,1)*255+.5).astype(np.uint8)).save(filename)

def main():
    p = argparse.ArgumentParser()
    for key in ("before","after","runtime","reference","output"):
        p.add_argument(key,type=Path)
    p.add_argument('--resolved',type=Path,help='Optional production linear temporal resolve folder')
    p.add_argument('--scores',type=Path,help='Optional folder containing the measured scores.csv and contact-detail.png')
    p.add_argument('--motion',type=Path,help='Optional folder of weather-matched side-by-side road recordings')
    p.add_argument('--presentation',type=Path,help='Optional fixed-step 60 fps sunset road-turn MP4')
    p.add_argument('--street-gallery',action='store_true',help='Link the companion gallery served at street/')
    args = p.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    records = {}
    for weather, exposure in WEATHERS.items():
        raster = args.runtime/weather
        reference = args.reference/weather
        record = {}
        for key in ["V2","V4"]:
            frames = [root/f"{key}-{weather}.png" for root in (args.before, args.after)]
            if not all(f.is_file() for f in frames):
                raise FileNotFoundError(frames)
            record[key] = []
            for label, source in zip(("before","after"), frames):
                name = f"{label}-{source.name}"
                shutil.copyfile(source, args.output/name)
                record[key].append(name)
        layers = json.loads((raster/"runtime-layers.json").read_text(encoding="utf-8-sig"))
        dims = layers["beauty-linear"]
        def pixels(view):
            return np.fromfile(raster/(view+".f32"),dtype="<f4").reshape(dims["height"],dims["width"],4)
        reference_radiance = np.mean([layer_rgb(read_exr(reference/str(seed)/"reference.exr"),"Combined")
                                     for seed in [17,83]],axis=0)
        for name, light in [("cycles",reference_radiance),("live",pixels("beauty-composite")[:,:,:3])]:
            save(args.output/f"{weather}-{name}.png",display(light,exposure))
        record["fixture"] = [f"{weather}-cycles.png",f"{weather}-live.png"]
        if args.resolved:
            resolved = np.fromfile(args.resolved/weather/'beauty-traa.f32',dtype='<f4').reshape(dims['height'],dims['width'],4)
            save(args.output/f"{weather}-resolved.png",display(resolved[:,:,:3],exposure))
            record["resolved"] = [f"{weather}-cycles.png", f"{weather}-resolved.png"]
        weights = np.array([.2126,.7152,.0722])
        ref_y = reference_radiance @ weights
        live_y = pixels("beauty-composite")[:,:,:3] @ weights
        valid = ref_y > .01
        stops = np.clip(np.log2(np.maximum(live_y,1e-5)/np.maximum(ref_y,1e-5)),-1,1)
        positive = np.maximum(stops,0)[:,:,None]
        negative = np.maximum(-stops,0)[:,:,None]
        mapped = .5*(1-positive-negative) + positive*np.array([.95,.28,.12]) + negative*np.array([.12,.45,.98])
        save(args.output/f"{weather}-error.png", mapped*valid[:,:,None])
        record["error"] = [f"{weather}-live.png", f"{weather}-error.png"]
        record["buffers"] = {}
        for view in VIEWS:
            rgba = pixels(view)
            rgb = rgba[:,:,:3]
            if view == "albedo":
                processed = srgb(rgb)
            elif view == "normals":
                processed = (rgb*.5+.5)*rgba[:,:,3,None]
            elif view in ("visibility","roughness"):
                processed = rgb
            else:
                processed = display(rgb,exposure)
            name = f"{weather}-{view}.png"
            save(args.output/name,processed)
            record["buffers"][view] = name
        if args.motion:
            name = f"road-{weather}-comparison.mp4"
            shutil.copyfile(args.motion/name, args.output/name)
            record["motion"] = name
        records[weather] = record
    template = Path(__file__).with_name("review.html").read_text(encoding="utf-8")
    template=template.replace("/* CAPTURE_DATA */",json.dumps(records))
    option='<option value="resolved">20 m temporal resolve and Cycles</option>' if args.resolved else ""
    links = ""
    if args.scores:
        for name in ("scores.csv","contact-detail.png"):
            shutil.copyfile(args.scores/name,args.output/name)
        links = '<p><a href="contact-detail.png">View the material close-ups</a> · <a href="scores.csv" download>Download the error measurements</a>'
        report = args.scores / "REPORT.md"
        if report.is_file():
            shutil.copyfile(report, args.output / "transport-report.txt")
            links += ' · <a href="transport-report.txt">Read the Cycles comparison</a>'
        links += '</p>'
        status_file = args.scores / "study-status.json"
        if status_file.exists():
            status = json.loads(status_file.read_text(encoding="utf-8-sig"))
            if status.get("status") == "superseded":
                links = "<p><strong>Superseded fixture.</strong> " + escape(status["issue"]) + "</p>" + links
    if args.presentation:
        shutil.copyfile(args.presentation,args.output/"road-turn-60fps.mp4")
        links += '<p><a href="road-turn-60fps.mp4">Watch the sunset turn in motion</a> · Fixed-step 60 fps rendering</p>'
    if args.motion and (args.motion / "road-night-comparison.mp4").is_file():
        shutil.copyfile(args.motion / "road-night-comparison.mp4",args.output / "road-night-comparison.mp4")
        links += '<p><a href="road-night-comparison.mp4">Compare the headlamps on the night drive</a></p>'
    if args.street_gallery:
        links += '<p><a href="street/">Compare the street and windshield with the ten reference screenshots</a></p>'
    html = template.replace("<!-- RESOLVED_OPTION -->", option).replace("<!-- SCORE_LINKS -->", links)
    (args.output/"index.html").write_text(html,encoding="utf-8")

if __name__ == "__main__":
    main()
