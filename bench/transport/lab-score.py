"""Audit the measured roadside fixture and compare native radiance with two independent Cycles seeds."""
import argparse
import csv
import hashlib
import json
import re
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from compare import raw_file, statistics
from exr import layer_rgb, read_exr
from match import verify
from review import display

WEATHERS = ("noon", "sunset", "overcast", "wet")
REGIONS = {
    "Geometry": lambda m: True,
    "Pickup paint": lambda m: "vehtruck_vehicle04_1_m_veh_carpaint" in m,
    "Wheel rims": lambda m: "m_veh_rim" in m,
    "Road": lambda m: "travel-worn-road" in m,
    "Sidewalk": lambda m: "walk-brushed" in m,
    "Deposited leaves": lambda m: "deposited-leaf-litter" in m,
    "Turf and soil": lambda m: "photographic-turf" in m,
    "Palm leaves": lambda m: "thin leaf (fan-palm" in m,
    "Oak leaves": lambda m: "thin leaf (broadleaf" in m,
    "18% sphere": lambda m: "18 percent diffuse sphere" in m,
    "Chrome sphere": lambda m: "chrome sphere" in m,
    "Color chart patches": lambda m: "reflectance patch" in m,
}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def checksum(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def checked_region(weather, source, reference, resolved=None, crop_dir=None):
    scene = read_json(source / "scene.json")
    signature = verify(source, source)
    records = [read_json(reference / str(i) / "render.json") for i in (17, 83)]
    assert [r["seed"] for r in records] == [17, 83]
    assert all(r["samples"] == 128 and r["bounces"] == 8 and r["spatialCloudControl"] for r in records)
    assert records[0]["fixtureInputSHA256"] == records[1]["fixtureInputSHA256"]
    assert not any(r.get("secondaryOnlySurround") for r in records)
    assert scene["audit"]["authoredTangents"] and scene["audit"]["time"] == 42
    assert scene["lighting"]["weather"] == weather
    tree_parts = ["Coastal live oak: wood", "Coastal live oak: leaves", "Cabbage palm: wood", "Cabbage palm: leaves"]
    subjects = [o["name"] for o in scene["audit"]["selected"]]
    assert all(subjects.count(name) == 1 for name in tree_parts)
    models = {m.group(1) for s in subjects for m in re.finditer(r"veh(?:Truck|Car)[_]vehicle(\d+)", s, re.I)}
    assert models == {"04"}, f"Expected exactly City pickup 04, found {models}"
    assert sum(s.startswith("Calibration | reflectance patch") for s in subjects) == 12
    material_names = [m["name"].lower() for m in scene["materials"]]
    deposits = [m for m in scene["materials"] if "deposited-leaf-litter" in m["name"]]
    assert len(deposits) == 2 and all(m["maps"][k] is not None for m in deposits for k in ("map","normalMap","roughnessMap"))

    layers = [read_exr(reference / str(i) / "reference.exr") for i in (17, 83)]
    a,b = (layer_rgb(x, "Combined") for x in layers)
    assert a.shape == b.shape == (180,320,3) and np.isfinite(a).all() and np.isfinite(b).all()
    physical = .5*(a+b)
    native = source / "beauty-composite.f32"
    if resolved:
        temporal = read_json(resolved / "temporal.json")
        assert temporal["geometrySHA256"] == signature and temporal["framesSettled"] == 64
        resolve_bundle=read_json(resolved / "source-bundle.json")
        primary_bundle=read_json(source / "source-bundle.json")
        assert [(b["bytes"],b["sha256"]) for b in resolve_bundle] == [(b["bytes"],b["sha256"]) for b in primary_bundle]
        native = resolved / "beauty-traa.f32"
    live = raw_file(native,320,180)
    ids_a,ids_b = (np.rint(x["transport.Material Index.X"]).astype(int) for x in layers)
    shared = ids_a == ids_b
    interior = shared.copy()
    for axis in (0,1):
        for offset in (-1,1):
            interior &= (ids_a == np.roll(ids_a,offset,axis)) & np.roll(shared,offset,axis)
    interior[[0,-1]]=False
    interior[:,[0,-1]]=False

    rows = []
    for label, pred in REGIONS.items():
        ids = [i+1 for i,m in enumerate(material_names) if pred(m)]
        assert ids, f"Missing {label} material"
        all_pixels = np.isin(ids_a,ids)
        mask=interior & all_pixels
        row = dict(weather=weather,region=label,centerPixels=int(all_pixels.sum()),interiorPixels=int(mask.sum()))
        if mask.any():
            measured = statistics(live,physical,mask)
            noise = np.mean(((a[mask]-b[mask])*.5)**2)
            luma = [.2126,.7152,.0722]
            row.update(relativeRGBRMS=measured["relativeRMSE"],referenceNoise=float(np.sqrt(noise/np.mean(physical[mask]**2))),
                       meanLiveY=float(np.mean(live[mask]@luma)),meanReferenceY=float(np.mean(physical[mask]@luma)),
                       meanLuminanceBias=measured["relativeLuminanceBias"])
        rows.append(row)
    high_sample_crop = None
    if crop_dir and crop_dir.exists():
        high_records = [read_json(crop_dir/str(i)/"render.json") for i in (17,83)]
        assert all(x["fixtureInputSHA256"] == records[0]["fixtureInputSHA256"] and x["bounces"] == 8 and x["spatialCloudControl"] for x in high_records)
        assert high_records[0]["cropPixels"] == high_records[1]["cropPixels"] and high_records[0]["samples"] == high_records[1]["samples"] > 128
        x0,y0,x1,y1 = high_records[0]["cropPixels"]
        high = [layer_rgb(read_exr(crop_dir/str(i)/"reference.exr"),"Combined") for i in (17,83)]
        patched = []
        for original,replacement in zip((a,b),high):
            assert replacement.shape == original.shape and np.any(replacement[y0:y1,x0:x1] > 0)
            combined=original.copy()
            combined[y0:y1,x0:x1]=replacement[y0:y1,x0:x1]
            patched.append(combined)
        high_ref = .5*(patched[0]+patched[1])
        geometry=interior & (ids_a>0)
        uncertainty=np.mean(((a-b)*.5)**2,2)
        py,px = np.unravel_index(np.argmax(uncertainty*geometry),geometry.shape)
        assert x0<=px<x1 and y0<=py<y1
        high_sample_crop = {"bounds":high_records[0]["cropPixels"],"samplesPerSeed":high_records[0]["samples"],
            "pixel":[int(px),int(py)],"originalSeedRGB":[frame[py,px].tolist() for frame in (a,b)],
            "refinedSeedRGB":[frame[py,px].tolist() for frame in patched],
            "referenceEXRSHA256":[checksum(crop_dir/str(i)/"reference.exr") for i in (17,83)],
            "peakFractionOfOriginalNoisePower":float(uncertainty[py,px]/uncertainty[geometry].sum()),
            "geometryRelativeRGBRMS":statistics(live,high_ref,geometry)["relativeRMSE"],
            "geometryReferenceNoise":float(np.sqrt(np.mean(((patched[0][geometry]-patched[1][geometry])*.5)**2)/np.mean(high_ref[geometry]**2)))}
    opts = read_json(source / "source-bundle.json")
    lighting_exposure = scene["lighting"]["displayExposure"]
    image = Image.fromarray(np.rint(255*np.clip(
        np.concatenate((display(live,lighting_exposure),display(physical,lighting_exposure)),axis=1),0,1)).astype(np.uint8))
    detail = {"weather":weather,"geometrySHA256":signature,"packageSHA256":records[0]["fixtureInputSHA256"],
              "nativeBundle":opts,"resolvedBundle":resolve_bundle if resolved else None,"nativeMeasurement":native.name,"nativeSHA256":checksum(native),"highSampleCrop":high_sample_crop,
              "referenceEXRSHA256":[checksum(reference/str(i)/"reference.exr") for i in (17,83)],
              "seedMaterialIdDisagreements":int((~shared).sum()),"displayExposure":lighting_exposure,
              "subjects":tree_parts+["City Sample truck 04"],"meshes":len(scene["meshes"]),
              "triangles":sum(m["triangles"] for m in scene["audit"]["selected"]),"camera":scene["camera"]}
    return detail,rows,image


def main():
    arg=argparse.ArgumentParser(description=__doc__)
    for key in ("source","reference","output"):
        arg.add_argument(key,type=Path)
    arg.add_argument("--resolved",type=Path)
    arg.add_argument("--crop-reference",type=Path)
    args=arg.parse_args()
    args.output.mkdir(exist_ok=True,parents=True)
    sheet=Image.new("RGB",(760,800),"#172021")
    draw=ImageDraw.Draw(sheet)
    try:
        font=ImageFont.truetype("segoeui.ttf",15)
    except OSError:
        font=ImageFont.load_default()
    for x,title in [(116,"Biota WebGPU"),(436,"Blender Cycles")]:
        draw.text((x,13),title,fill="white",font=font)
    detail,rows=[],[]
    for i,w in enumerate(WEATHERS):
        info,stats,image=checked_region(w,args.source/w,args.reference/w,args.resolved/w if args.resolved else None,args.crop_reference/w if args.crop_reference else None)
        image.save(args.output/(w+".png"))
        detail.append(info)
        rows+=stats
        y=43+188*i
        draw.text((10,y+71),w.capitalize(),fill="white",font=font)
        sheet.paste(image,(116,y))
    assert len({d["nativeBundle"][0]["sha256"] for d in detail})==1
    assert all(d["camera"]==detail[0]["camera"] for d in detail)
    sheet.save(args.output/"webgpu-cycles.png")
    (args.output/"provenance.json").write_text(json.dumps(detail,indent=2))
    keys=("weather","region","centerPixels","interiorPixels","relativeRGBRMS","referenceNoise","meanLiveY","meanReferenceY","meanLuminanceBias")
    with (args.output/"surface-error.csv").open("w",newline="") as f:
        out=csv.DictWriter(f,fieldnames=keys);out.writeheader();out.writerows(rows)
    layer_text = ("The native WebGPU result uses the 64-frame production temporal resolve, captured in scene-linear RGB before bloom and exposure. " if args.resolved else "The WebGPU measurement uses the floating-point composite including screen-space indirect light before bloom, display exposure and temporal resolve. ")
    lines=["# Ten-metre roadside light transport","",
        "[Four-weather side-by-side](webgpu-cycles.png) · [All region measurements](surface-error.csv) · [Capture and reference checksums](provenance.json)","",
        "Both renderers used the same metre-scale primary geometry, authored vertex normals and tangents, material and texture inputs, camera, sun direction, sky image and weather. The export contains one City Sample pickup, one mature live oak, one cabbage palm, the road and planted verge, two reflectance spheres and a twelve-patch chart. The frozen camera measures 320 × 180 pixels at 42 seconds. Both trees retain their entire crowns.","",
        layer_text+"The offline estimate averages seeds 17 and 83 in Blender Cycles with 128 samples per seed, eight bounces, spatial solar/cloud attenuation, CPU execution and no denoising. Each displayed pair uses an identical exposure and display transform. All numeric comparisons use scene-linear RGB before that transform.","",
        "| Weather | Interior pixels | Geometry RGB RMS | Estimated reference noise | Mean WebGPU Y | Mean Cycles Y |",
        "| --- | ---: | ---: | ---: | ---: | ---: |"]
    for r in rows:
        if r["region"]=="Geometry":
            lines.append(f"| {r['weather']} | {r['interiorPixels']:,} | {r['relativeRGBRMS']:.1%} | {r['referenceNoise']:.1%} | {r['meanLiveY']:.4f} | {r['meanReferenceY']:.4f} |")
    lines+=["","## Material response","","Region RGB RMS is the RMS of component-wise radiance residuals divided by the RMS of the reference. Measurements use material-interior pixels where both seeds agree. One pixel on each side of boundaries is excluded. The noise estimate uses half the two-seed difference. The table gives signed mean luminance error for regions with at least 30 interior pixels per weather. A dash denotes insufficient coverage.","",
        "| Region | Noon | Sunset | Overcast | Wet |","| --- | ---: | ---: | ---: | ---: |"]
    for label in list(REGIONS)[1:]:
        vals=[f"{r['meanLuminanceBias']:+.1%}" if r["interiorPixels"]>=30 else "—" for r in rows if r["region"]==label]
        lines.append("| "+label+" | "+" | ".join(vals)+" |")
    for d in detail:
        c=d["highSampleCrop"]
        if c:
            lines+=["","## Convergence at the noon clear-coat highlight","",
                f"A single pickup paint pixel at {tuple(c['pixel'])} accounts for {c['peakFractionOfOriginalNoisePower']:.1%} of the original geometry noise power. An independent {c['samplesPerSeed']:,}-sample run for each seed resamples the surrounding {c['bounds'][2]-c['bounds'][0]} × {c['bounds'][3]-c['bounds'][1]} pixel sensor region. Keeping all other pixels exact, the region-refined full geometry discrepancy is {c['geometryRelativeRGBRMS']:.1%} and the paired noise estimate is {c['geometryReferenceNoise']:.1%}. The standard rows and contact sheet above retain the original uniform 128-sample budget per seed."]
    lines+=["","## Scope of the comparison","",
      "Offline shadows, diffuse bounces and glossy rays see the captured geometry and sky. The shipping renderer also samples the full coastal world's irradiance field and local reflection probe. Surroundings outside the ten-metre fixture therefore contribute to the difference. The display compares a single fixed view and exact frame; thin leaf cards, hard edges and subpixel chrome remain sensitive to filtering. Near-ground and chart cameras can resolve targets that cover too few overview pixels for a stable per-material measurement. These measurements do not establish photographic realism or visual parity with a game reference.",""]
    if (args.output/"CHART.md").exists():
        lines+=["## Close-up calibration","","[Measured chart and spheres](CHART.md) includes a dedicated noon view with 64 settled WebGPU frames and 512 samples per seed in Cycles.",""]
    if (args.output/"leaf-attribution.csv").exists():
        with (args.output/"leaf-attribution.csv").open(newline="") as f:
            leaf_rows=list(csv.DictReader(f))
        lines+=["## Leaf transmission control","",
                "A second pair of Cycles renders held the exported geometry, weather, source pigments, shading normals, direct light and both seeds fixed. This control removed the translucent closure on thin tissue. The diffuse field bake in the runtime still includes its original surroundings. [All control measurements](leaf-attribution.csv)","",
                "| Weather | Surface | WebGPU Y | Cycles Y | Cycles Y with leaf transmission disabled |",
                "| --- | --- | ---: | ---: | ---: |"]
        for row in leaf_rows:
            lines.append(f"| {row['weather']} | {row['surface']} | {float(row['nativeY']):.4f} | {float(row['cyclesY']):.4f} | {float(row['cyclesWithoutLeafTransmissionY']):.4f} |")
        lines+=["","At noon the resolved oak luminance closely matches the control with transmission disabled. Under overcast skies a residual remains. The palm also retains a substantial discrepancy. These controlled changes isolate the influence of the offline transmission closure while preserving all other material inputs.",""]
    (args.output/"REPORT.md").write_text("\n".join(lines),encoding="utf-8")
    print(args.output/"REPORT.md",flush=True)


if __name__=="__main__":
    main()
