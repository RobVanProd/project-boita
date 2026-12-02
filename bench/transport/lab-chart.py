"""Check known linear reflectances and outgoing radiance in the close calibration camera."""
from pathlib import Path
import argparse,csv,json,hashlib
import numpy as np
from PIL import Image
from compare import raw_file,statistics
from exr import read_exr,layer_rgb
from match import verify
from review import display

Y=np.array([.2126,.7152,.0722])
def j(path):return json.loads(path.read_text(encoding="utf-8-sig"))
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()

p=argparse.ArgumentParser(description=__doc__)
for name in ("input","resolved","reference","output"):p.add_argument(name,type=Path)
args=p.parse_args()
s=j(args.input/"scene.json")
assert s["lighting"]["weather"]=="noon"
signature=verify(args.input,args.input)
settled=j(args.resolved/"temporal.json")
assert signature==settled["geometrySHA256"] and settled["framesSettled"]==64
assert j(args.input/"source-bundle.json")[0]["sha256"]==j(args.resolved/"source-bundle.json")[0]["sha256"]
seeds=[j(args.reference/str(i)/"render.json") for i in (17,83)]
assert [r["seed"] for r in seeds]==[17,83]
assert seeds[0]["fixtureInputSHA256"]==seeds[1]["fixtureInputSHA256"] and all(v["spatialCloudControl"] and v["bounces"]==8 and v["samples"]==512 for v in seeds)
ex=[read_exr(args.reference/str(i)/"reference.exr") for i in (17,83)]
a,b=(layer_rgb(e,"Combined") for e in ex)
physical=.5*(a+b)
live=raw_file(args.resolved/"beauty-traa.f32",320,180)
albedo=raw_file(args.input/"albedo.f32",320,180)
ids,other=(np.rint(e["transport.Material Index.X"]).astype(int) for e in ex)
agree=(ids==other)
interior=agree.copy()
for axis in (0,1):
    for step in (-1,1):
        interior&=(ids==np.roll(ids,step,axis))&np.roll(agree,step,axis)
interior[[0,-1]]=False
interior[:,[0,-1]]=False
rows=[]
for mat in s["materials"]:
    name=mat["name"]
    if not name.startswith("Calibration | ") or not any(x in name for x in ("sphere","patch")):continue
    hit=interior&(ids==mat["id"]+1)
    assert hit.sum()>=24,(name,int(hit.sum()))
    expected=np.array(mat["color"])
    region_live,region_ref=live[hit],physical[hit]
    albedo_error=abs(albedo[hit]-expected)
    row={"surface":name.partition(" | ")[2],"pixels":int(hit.sum()),"targetReflectanceRGB":expected.tolist(),"nativeMedianBaseRGB":np.median(albedo[hit],axis=0).tolist(),
         "baseRGBMedianMaxChannelError":float(np.median(albedo_error.max(1))),
         "meanLiveY":float(np.mean(region_live@Y)),"meanReferenceY":float(np.mean(region_ref@Y)),
         "luminanceBias":float(np.mean(region_live@Y)/np.mean(region_ref@Y)-1),
         "relativeRGBRMS":statistics(live,physical,hit)["relativeRMSE"],
         "referenceNoise":float(np.sqrt(np.mean(((a[hit]-b[hit])*.5)**2)/np.mean(region_ref**2)))}
    rows.append(row)
assert len(rows)==14
args.output.mkdir(parents=True,exist_ok=True)
exp=s["lighting"]["displayExposure"]
pair=np.concatenate((display(live,exp),display(physical,exp)),axis=1)
Image.fromarray(np.rint(255*np.clip(pair,0,1)).astype(np.uint8)).save(args.output/"noon-chart.png")
meta={"geometrySHA256":signature,"bundle":j(args.input/"source-bundle.json"),"fixtureInputSHA256":seeds[0]["fixtureInputSHA256"],"camera":s["camera"],"exposure":exp,
      "resolution":[320,180],"settled":settled,"seeds":[17,83],"samplesPerSeed":512,"bounces":8,
      "nativeLinearSHA256":sha(args.resolved/"beauty-traa.f32"),"referenceEXRSHA256":[sha(args.reference/str(i)/"reference.exr") for i in (17,83)],"regions":rows}
(args.output/"chart-measurements.json").write_text(json.dumps(meta,indent=2),encoding="utf-8")
with (args.output/"chart-measurements.csv").open("w",newline="") as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
lines=["# Noon calibration close-up","","[WebGPU on the left, Cycles on the right](noon-chart.png) · [Numeric results](chart-measurements.csv) · [Camera, input and image hashes](chart-measurements.json)","",
       "This independent camera resolves individual chart patches and both spheres. Biota uses 64 settled temporal frames. Two independent eight-bounce Cycles exposures each use 512 samples per pixel. RGB and luminance are measured before the common exposure and display transform. The chart is an original digital target with specified linear sRGB reflectances.","",
       "| Target | Interior pixels | Native base-color median max-channel error | Mean WebGPU Y | Mean Cycles Y | Mean bias | Paired reference noise |",
       "| --- | ---: | ---: | ---: | ---: | ---: | ---: |"]
for r in rows:
    lines.append(f"| {r['surface']} | {r['pixels']:,} | {r['baseRGBMedianMaxChannelError']:.5f} | {r['meanLiveY']:.4f} | {r['meanReferenceY']:.4f} | {r['luminanceBias']:+.1%} | {r['referenceNoise']:.1%} |")
lines+=["","Base-color error compares native albedo with the exact specified source reflectance in each material's interior. Outgoing radiance also depends on incoming illumination and the scattering approximation. Both offline primary and secondary rays are restricted to the ten-metre geometry, with the captured sky beyond its footprint. The native renderer still uses the surrounding world's baked diffuse field and local reflection capture.",""]
surveyed=args.output.parent/"chart-world"/"chart-world.csv"
if surveyed.exists():
    with surveyed.open(newline="") as f: world=list(csv.DictReader(f))
    lines+=["## Surrounding-world control","",
            "The surveyed control adds 7,491,943 secondary triangles while holding the noon primary image and camera fixed. Restoring the surrounding buildings, foliage and road changes both the magnitude and direction of some errors. [Source, primary-ID verification and full-scene images](../chart-world/REPORT.md)","",
            "| Target | WebGPU Y | Cycles cutaway Y | Cycles surrounded Y | WebGPU vs surrounded |","| --- | ---: | ---: | ---: | ---: |"]
    for row in world:
        if "sphere" in row["target"]:
            lines.append(f"| {row['target'].partition(' | ')[2]} | {float(row['liveY']):.5f} | {float(row['clippedY']):.5f} | {float(row['surveyedY']):.5f} | {float(row['liveBiasVsSurveyed']):+.1%} |")
    lines.append("")
(args.output/"CHART.md").write_text("\n".join(lines),encoding="utf-8")
print(args.output/"CHART.md")
