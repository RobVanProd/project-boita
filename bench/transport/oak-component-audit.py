"""Audit registered bark channel agreement before changing radiance or surface inputs."""
import argparse
import csv
from pathlib import Path

import numpy as np
from PIL import Image
from exr import layer_rgb, read_exr

parser = argparse.ArgumentParser(description=__doc__)
for key in ("study", "references", "frozen", "primary_material", "registration", "output"):
    parser.add_argument(key, type=Path)
a = parser.parse_args()
rows = []
luminance = np.array([.2126, .7152, .0722])
for light in ("back", "front", "overcast"):
    sample_count = 1024 if light == "front" else 2048
    sources = [read_exr(a.references/light/f"full-{sample_count}-{seed}/reference.exr") for seed in (17,83)]
    native = a.study/light

    def get(key):
        return np.fromfile(native/(key+".f32"), "<f4").reshape(180,320,4)[...,:3]

    def channel(name):
        return np.mean([layer_rgb(r,name) for r in sources], axis=0)

    def closure(lobe, paths):
        return np.mean([layer_rgb(r,lobe+" Color") * layer_rgb(r,lobe+" "+paths) for r in sources], axis=0)

    ref = channel("Combined")
    diffuse = closure("Diffuse","Direct")+closure("Diffuse","Indirect")
    glossy_direct = closure("Glossy","Direct")
    # Blender's glossy-direct buffer includes first-hit world lighting as well as the sun.
    # First-bounce world lighting sits in Three's indirect-specular channel. Report the
    # full decomposed reference and the mixed diagnostic explicitly rather than equating the passes.
    glossy = glossy_direct + closure("Glossy","Indirect")
    screen = get("vertex-composite") - get("vertex-opaque")
    actual_normals = get("mid-normals")
    ref_normals = channel("Normal")[...,[0,2,1]]
    ref_normals[...,2] *= -1
    dot = (actual_normals * ref_normals).sum(-1)
    cos = dot / (np.linalg.norm(actual_normals,axis=-1)*np.linalg.norm(ref_normals,axis=-1)).clip(1e-12)
    angles = np.degrees(np.arccos(np.clip(cos, -1, 1)))
    primary = read_exr(a.primary_material/light/"reference.exr")
    historical = read_exr(a.frozen/light/"cycles-17/reference.exr")
    if not np.array_equal(layer_rgb(primary,"Combined"), layer_rgb(historical,"Combined")):
        raise ValueError("The AOV intervention changed the path-traced beauty in "+light)
    rrough = primary["transport.roughness.X"]
    rr = get("mid-roughness")[...,0]-rrough
    pigment_error = (get("mid-albedo")-layer_rgb(primary,"albedo"))@luminance
    mask = np.asarray(Image.open(a.registration/(light+"-bark.png"))) > 0
    for region,selection in (("wood", mask), ("wood-upper", mask & (np.arange(180)[:,None]<90)),
                             ("wood-lower", mask & (np.arange(180)[:,None]>=90))):
        norm = (ref@luminance)[selection].mean()
        def mean_y(image):
            return float((image@luminance)[selection].mean())
        def metrics(image):
            residual = ((image-ref)@luminance)[selection]/norm
            return float(residual.mean()),float(abs(residual).mean())
        row = dict(light=light,region=region,pixels=int(selection.sum()),refY=norm,
                   meanBaseColorYError=float(pigment_error[selection].mean()),
                   baseColorYMAE=float(abs(pigment_error[selection]).mean()),
                   normalMedianDegrees=float(np.median(angles[selection])),
                   normalP95Degrees=float(np.percentile(angles[selection],95)),
                   roughnessMeanError=float(rr[selection].mean()),roughnessMAE=float(abs(rr[selection]).mean()),
                   referenceDiffuseY=mean_y(diffuse),referenceGlossyY=mean_y(glossy),
                   nativeEnvironmentSpecY=mean_y(get("mid-glossy")),screenCorrectionY=mean_y(screen))
        for key,value in [
            ("referenceClosureSum",diffuse+glossy),
            ("mixedRefDiffuseNativeEnvSpec",diffuse+get("mid-glossy")),
            ("mixedWithScreen",diffuse+get("mid-glossy")+screen),
            ("vertexScreenOff",get("vertex-opaque")),("vertexScreenOn",get("vertex-composite")),
            ("vertexResolved",get("vertex-resolved"))
        ]:
            row[key+"Bias"], row[key+"NMAE"] = metrics(value)
        rows.append(row)
a.output.parent.mkdir(parents=True,exist_ok=True)
with a.output.open("w",newline="") as file:
    writer = csv.DictWriter(file,fieldnames=rows[0])
    writer.writeheader()
    writer.writerows(rows)
