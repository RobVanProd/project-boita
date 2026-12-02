"""Measure settled canopy transport and verify that optical inputs and direct light remain invariant."""
import argparse,csv,hashlib,json
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
from compare import raw_file,statistics
from exr import read_exr,layer_rgb
from review import display

p=argparse.ArgumentParser(description=__doc__)
for name in ("fixture","physical","baseline","candidate","out"):p.add_argument(name,type=Path)
p.add_argument("--weather",nargs="+",default=["noon","sunset","overcast","wet"])
p.add_argument("--surveyed",type=Path,help="Optional donor-inclusive noon reference directory")
p.add_argument("--preview-url",default="http://127.0.0.1:4173",help="URL of the live Vite preview")
args=p.parse_args()
preview=args.preview_url.rstrip("/")
args.out.mkdir(exist_ok=True,parents=True)
def j(path):return json.loads(path.read_text(encoding="utf-8-sig"))
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
rows=[];fields={};surveyed_rows=[]
sheet=Image.new("RGB",(1048,36+190*len(args.weather)),"#182022");draw=ImageDraw.Draw(sheet)
for x,t in [(78,"Control · 64-frame WebGPU"),(398,"Transmitted sky + surface bounce"),(718,"Cycles · mean of two seeds")]:
    draw.text((x,12),t,fill="white")
for row,weather in enumerate(args.weather):
    src=args.fixture/weather;ctrl=args.baseline/weather;test=args.candidate/weather
    spec=j(src/"scene.json");sig=j(src/"fixture-signature.json")
    assert j(ctrl/"temporal.json")["geometrySHA256"]==j(test/"temporal.json")["geometrySHA256"]==sig["geometrySHA256"]
    for d in (ctrl,test):
        t=j(d/"temporal.json")
        assert t["camera"]==sig["camera"] and t["projection"]==sig["projection"] and t["framesSettled"]==64
    timings={}
    for role,d in [("control",ctrl),("test",test)]:
        gpu=j(d/"temporal.json")["gpu"]
        assert len(gpu["frames"])>=24
        ms=[v["passMs"] for v in gpu["frames"]]
        timings[role]={"frames":len(ms),"p50":float(np.median(ms)),"p95":float(np.quantile(ms,.95))}
    aovs={}
    for channel in ["albedo","normals","roughness","coverage","direct","reflections","indirect"]:
        a,b=[raw_file(folder/(channel+".f32"),320,180) for folder in (ctrl,test)]
        diff=np.abs(a-b)
        aovs[channel]={"bitIdentical":sha(ctrl/(channel+".f32"))==sha(test/(channel+".f32")),
                       "maxAbsoluteDifference":float(diff.max()),"meanAbsoluteDifference":float(diff.mean()),
                       "p99AbsoluteDifference":float(np.quantile(diff,.99)),"changedPixels":int(np.any(diff>0,2).sum())}
    sky=spec["lighting"]["sky"]; sun=spec["lighting"]["sun"]
    encoded=np.asarray(Image.open(sky["path"]).convert("RGB"),dtype=float).max(axis=(0,1))/255
    maxL=(np.exp2(3*encoded)-1)*sky["radiance"]*sky["strength"]
    diskSolidAngle=2*np.pi*(1-np.cos(np.deg2rad(.27)))
    diskRatio=float(np.max(maxL*diskSolidAngle/(sun["irradiance"]*np.asarray(sun["color"]))))
    fields[weather]={"maxPhotographicSunDiskFraction":diskRatio,"AOVs":aovs,"timings":timings,"controlBundle":j(ctrl/"source-bundle.json"),"testBundle":j(test/"source-bundle.json"),
                     "fixtureSHA256":sig["geometrySHA256"]}
    first,second=(read_exr(args.physical/weather/str(i)/"reference.exr") for i in (17,83))
    cyA,cyB=layer_rgb(first,"Combined"),layer_rgb(second,"Combined")
    ref=(cyA+cyB)*.5
    ids=np.rint(first["transport.Material Index.X"]).astype(int)
    shared=ids==np.rint(second["transport.Material Index.X"]).astype(int)
    interior=shared.copy()
    for axis in [0,1]:
        for step in [-1,1]:
            interior&=(ids==np.roll(ids,step,axis))&np.roll(shared,step,axis)
    interior[[0,-1]]=False;interior[:,[0,-1]]=False
    before,after=[raw_file(folder/"beauty-traa.f32",320,180) for folder in (ctrl,test)]
    for label,key in [("Oak","thin leaf (broadleaf"),("Palm","thin leaf (fan-palm"),("Road","travel-worn-road"),("Pickup paint","vehtruck_vehicle04_1_m_veh_carpaint")]:
        allowed=[m["id"]+1 for m in spec["materials"] if key in m["name"].lower()]
        mask=interior&np.isin(ids,allowed)
        assert mask.sum()>=150
        b,a=[statistics(image,ref,mask) for image in (before,after)]
        y=[float(np.mean(t[mask]@[.2126,.7152,.0722])) for t in (before,after,ref)]
        rows.append(dict(weather=weather,surface=label,pixels=int(mask.sum()),controlRMS=b["relativeRMSE"],candidateRMS=a["relativeRMSE"],
                         controlY=y[0],candidateY=y[1],cyclesY=y[2],controlBias=b["relativeLuminanceBias"],candidateBias=a["relativeLuminanceBias"],
                         referenceNoise=float(np.sqrt(np.mean(((cyA[mask]-cyB[mask])*.5)**2)/np.mean(ref[mask]**2)))))
    if args.surveyed and (args.surveyed/weather/"17/reference.exr").exists():
        survey=[read_exr(args.surveyed/weather/str(i)/"reference.exr") for i in (17,83)]
        for i,raw in enumerate(survey):
            info=j(args.surveyed/weather/str((17,83)[i])/"render.json")
            assert info["secondaryWorld"] and info["fixtureInputSHA256"]==j(args.physical/weather/"17/render.json")["fixtureInputSHA256"]
            for key in ("transport.Material Index.X","transport.Object Index.X"):
                assert np.array_equal(raw[key],(first,second)[i][key])
        ya,yb=(layer_rgb(x,"Combined") for x in survey)
        world=.5*(ya+yb)
        for label,key in [("Oak","thin leaf (broadleaf"),("Palm","thin leaf (fan-palm"),("Road","travel-worn-road"),("Pickup paint","vehtruck_vehicle04_1_m_veh_carpaint")]:
            mask=interior&np.isin(ids,[m["id"]+1 for m in spec["materials"] if key in m["name"].lower()])
            native=[statistics(x,world,mask) for x in (before,after)]
            y=[float(np.mean(im[mask]@[.2126,.7152,.0722])) for im in (before,after,ref,world)]
            surveyed_rows.append(dict(weather=weather,surface=label,controlY=y[0],candidateY=y[1],clippedY=y[2],worldY=y[3],
                                      controlRMS=native[0]["relativeRMSE"],candidateRMS=native[1]["relativeRMSE"],
                                      pairedNoise=float(np.sqrt(np.mean(((ya[mask]-yb[mask])*.5)**2)/np.mean(world[mask]**2)))))
    pair=np.concatenate([display(im,spec["lighting"]["displayExposure"]) for im in (before,after,ref)],axis=1)
    top=34+190*row
    draw.text((6,top+80),weather.title(),fill="white")
    sheet.paste(Image.fromarray(np.rint(255*pair.clip(0,1)).astype(np.uint8)),(78,top))
for key in ("controlBundle","testBundle"):
    assert len({json.dumps(v[key],sort_keys=True) for v in fields.values()})==1,"A shader bundle changed during acceptance"
sheet.save(args.out/"canopy-comparison.png")
(args.out/"AOV-checks.json").write_text(json.dumps(fields,indent=2),encoding="utf-8")
with (args.out/"surfaces.csv").open("w",newline="") as f:
    out=csv.DictWriter(f,fieldnames=list(rows[0]));out.writeheader();out.writerows(rows)
lines=["# Backside illumination of leaves","",
       "[Matched images](canopy-comparison.png) · [Per-surface metrics](surfaces.csv) · [Diagnostic checks and build hashes](AOV-checks.json)","",
       "The two lab builds differ in how thin oak and palm leaves receive indirect light on the reverse side. Both use the same frozen station, per-pixel optical attributes, camera, direct sunlight and local transport field. The candidate looks up the actual sky PMREM in the direction opposite the shading normal, applies local directional sky visibility and adds spatially interpolated first-hit irradiance for that same reverse direction. The diffuse BTDF is cosine-averaged over incident direction using three Gaussian quadrature samples of the leaf's Beer absorption and Fresnel model. The current pigmented base color determines how much energy is available for scattering. Direct sunlight remains in its existing path.","",
       "The images use the pre-exposure 64-frame temporal resolve. The Cycles reference uses two independent 128-sample estimates with eight bounces. Offline indirect rays see a cutaway extending ten metres along the road while the runtime's irradiance field and reflections include the surrounding coast. Foliage uses different angular scattering models in the two renderers.","",
       "| Weather | Surface | Control RGB RMS | Candidate RGB RMS | Control Y | Candidate Y | Cycles Y |",
       "| --- | --- | ---: | ---: | ---: | ---: | ---: |"]
for r in rows:
    lines.append(f"| {r['weather']} | {r['surface']} | {r['controlRMS']:.1%} | {r['candidateRMS']:.1%} | {r['controlY']:.4f} | {r['candidateY']:.4f} | {r['cyclesY']:.4f} |")
if surveyed_rows:
    with (args.out/"surveyed.csv").open("w",newline="") as f:
        table=csv.DictWriter(f,fieldnames=list(surveyed_rows[0]));table.writeheader();table.writerows(surveyed_rows)
    lines+=["","## Same primary image, surveyed surroundings","",
            "The noon control preserves all 57,600 primary material and object IDs in each independent seed. Secondary rays see the 7,491,943-triangle surrounding world, including the original foliage, structures and vehicles. Scores below compare the same two settled native images with that donor-inclusive reference. [Detailed results](surveyed.csv)","",
            "| Surface | Control Y | Candidate Y | Clipped Cycles Y | Surveyed Cycles Y | Control RMS vs surveyed | Candidate RMS vs surveyed |","| --- | ---: | ---: | ---: | ---: | ---: | ---: |"]
    for r in surveyed_rows:
        lines.append(f"| {r['surface']} | {r['controlY']:.4f} | {r['candidateY']:.4f} | {r['clippedY']:.4f} | {r['worldY']:.4f} | {r['controlRMS']:.1%} | {r['candidateRMS']:.1%} |")
lines+=["","## Double-count and intrinsic-property checks","",
        "| Weather | Direct max abs difference | Albedo max | Normals max | Roughness max | Indirect pixels changed |",
        "| --- | ---: | ---: | ---: | ---: | ---: |"]
for w,val in fields.items():
    q=val["AOVs"]
    lines.append(f"| {w} | {q['direct']['maxAbsoluteDifference']:.6g} | {q['albedo']['maxAbsoluteDifference']:.6g} | {q['normals']['maxAbsoluteDifference']:.6g} | {q['roughness']['maxAbsoluteDifference']:.6g} | {q['indirect']['changedPixels']:,} |")
disk=max(v["maxPhotographicSunDiskFraction"] for v in fields.values())
lines+=["",f"The new shader reads the sky PMREM and first-hit bounce. It never reads the explicit solar irradiance. The photographed sky can contain the sun disc. Bounding radiance everywhere in a 0.27°-radius disc by the highest recorded sky texel limits that contribution to {disk:.3%} of the separately modeled direct beam in any RGB channel over these cases. First-hit light returned from road and structures is already indirect by construction.","",
        "## GPU timing","",
        "Sum of native GPU pass timestamps for the final 24 frames of each settled 320 × 180 offscreen case. Each figure is a single run. The first noon control may have overlapped a separate vehicle preview. Small changes close to the 0.065536 ms hardware timestamp increment require repeated full-resolution measurements.","",
        "| Weather | Control median ms | Candidate median ms | Control p95 ms | Candidate p95 ms |",
        "| --- | ---: | ---: | ---: | ---: |"]
for w,d in fields.items():
    a,b=d["timings"]["control"],d["timings"]["test"]
    lines.append(f"| {w} | {a['p50']:.3f} | {b['p50']:.3f} | {a['p95']:.3f} | {b['p95']:.3f} |")
lines+=["","These checks measure the captured lighting and material buffers. The private experiment has no effect on the shipping street.",""]
full_dir=args.out/"full-hd"
full_cases=[full_dir/f"{w}-{v}.json" for w in ("noon","overcast") for v in ("control","transport")]
if all(path.exists() for path in full_cases):
    hd=[]
    for w in ("noon","overcast"):
        pair=[j(full_dir/f"{w}-{v}.json") for v in ("control","transport")]
        assert pair[0]["geometrySHA256"]==fields[w]["fixtureSHA256"]
        for k in ("geometrySHA256","camera","projection","leafPixels","leafMaskSHA256"):
            assert pair[0][k]==pair[1][k],f"Full-resolution coverage or camera mismatch: {k}"
        for variant,rec,key in zip(("control","candidate"),pair,("controlBundle","testBundle")):
            assert rec["bundleSHA256"]==fields[w][key][0]["sha256"] and rec["width"]==1920 and rec["height"]==1080
            cold=[r["passMs"] for r in rec["cold"]["frames"]]
            samples=[[r["passMs"] for r in g["frames"]] for g in rec["settled"]]
            assert len(cold)==12 and [len(g) for g in samples]==[24,24,24]
            flat=np.concatenate(samples)
            hd.append(dict(weather=w,variant=variant,leafPixels=rec["leafPixels"],maskSHA256=rec["leafMaskSHA256"],
                leafPercent=100*rec["leafPixels"]/(1920*1080),coldPeakMs=max(cold),cold12WallMs=rec["coldWallMs"],
                settledMedianMs=float(np.median(flat)),settledP95Ms=float(np.quantile(flat,.95)),settledPeakMs=float(max(flat)),
                blockMedians=[float(np.median(g)) for g in samples],frames=len(flat)))
    with (full_dir/"summary.csv").open("w",newline="") as f:
        table=csv.DictWriter(f,fieldnames=list(hd[0]));table.writeheader();table.writerows(hd)
    lines+=["## Native 1920 × 1080 canopy camera","",
            "Each build was measured alone on the same canopy camera and original oak geometry. The first 12 frames after the cut were measured separately. After 64 total settling frames, three consecutive 24-frame batches recorded GPU pass timestamps. Build order was reversed for the second weather. The leaf area was measured by hiding just the oak and palm foliage after timing and rereading albedo; the resulting native pixel mask was byte-identical across variants. [All 1080p measurements](full-hd/summary.csv)","",
            "| Weather | Build | Leaf pixels | Initial GPU peak ms | 12-frame wall ms | Settled median ms | Settled p95 ms | Settled peak ms |",
            "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |"]
    for d in hd:
        lines.append(f"| {d['weather']} | {d['variant']} | {d['leafPixels']:,} ({d['leafPercent']:.1f}%) | {d['coldPeakMs']:.3f} | {d['cold12WallMs']:.0f} | {d['settledMedianMs']:.3f} | {d['settledP95Ms']:.3f} | {d['settledPeakMs']:.3f} |")
    lines+=["","Timing measures the local cutaway rendering only. The cold wall interval includes frame cadence and synchronous compilation. GPU pass totals exclude CPU submission and display scheduling. These measurements cover this camera and the recorded projected canopy density.",""]
if set(args.weather)=={"noon","sunset","overcast","wet"}:
    leaves=[r for r in rows if r["surface"] in ("Oak","Palm")]
    improved=sum(r["candidateRMS"]<r["controlRMS"] for r in leaves)
    wet=next(r for r in rows if r["weather"]=="wet" and r["surface"]=="Road")
    lines+=["## Interpretation","",
            f"The new term lowers leaf RGB RMS in {improved} of {len(leaves)} species/weather comparisons. The surveyed noon control confirms the direction of the change for both species. Both crowns still receive less light than the surveyed reference. The wet-road residual moves from {wet['controlRMS']:.1%} to {wet['candidateRMS']:.1%}. These results support a narrowly scoped study of reciprocal thin-leaf lighting. One surveyed weather and the remaining foliage-light and silhouette errors leave the feature experimental.","",
            f"[Open the experimental canopy]({preview}/lab-leaf-transport/?labContext=cutaway&labView=canopy&weather=overcast) · [Open the matched control]({preview}/lab-leaf-control/?labContext=cutaway&labView=canopy&weather=overcast)",""]
(args.out/"REPORT.md").write_text("\n".join(lines),encoding="utf-8")
print(args.out/"REPORT.md")
