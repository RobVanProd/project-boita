"""Score every preregistered sample and retain the full per-pose witness."""
import csv, json, sys, statistics
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont

src,dest=map(Path,sys.argv[1:])
dest.mkdir(parents=True,exist_ok=True)
regpath=Path(__file__).with_name("windshield-registration.json")
reg=json.loads(regpath.read_text(encoding="utf-8-sig"))
meta=json.loads((src/"capture.json").read_text())
if meta["registrationHash"]!=sha256(regpath.read_bytes()).hexdigest():raise ValueError("Registration changed")
rows=[json.loads((src/f"{i}.json").read_text()) for i in range(meta["info"]["total"])]
def score(group):
    tp,fn,fp,tn=group
    return {"counts":group,"recall":tp/(tp+fn) if tp+fn else None,"falsePositiveRate":fp/(fp+tn) if fp+tn else None,
            "falseDiscoveryRate":fp/(tp+fp) if tp+fp else None,"iou":tp/(tp+fp+fn) if tp+fp+fn else None}
def accepted(s):
    return (s["recall"] is None or s["recall"]>=reg["acceptance"]["minimumRecallInEachBand"]) and (
      s["falsePositiveRate"] is None or s["falsePositiveRate"]<=reg["acceptance"]["maximumFalsePositiveRateInEachBand"]) and (
      s["falseDiscoveryRate"] is None or s["falseDiscoveryRate"]<=reg["acceptance"]["maximumFalseDiscoveryRateInEachBand"])
def shape(pixels,idx):
    pos=[(p[0],p[1]) for p in pixels if p[idx]]
    return None if not pos else {"center":[statistics.mean(v[i] for v in pos) for i in [0,1]],
      "bounds":[min(v[0] for v in pos),min(v[1] for v in pos),max(v[0] for v in pos),max(v[1] for v in pos)]}
def percentile(values,q):return sorted(values)[round((len(values)-1)*q)]

totals=defaultdict(lambda:{band:[0,0,0,0] for band in ["center","edge"]})
summary=[]
with (dest/"windshield-witnesses.csv").open("w",newline="") as out:
    writer=csv.writer(out);writer.writerow(["pose","x","y","edge","cpuDonorVisible","productionDetected","nativeLinearDelta","firstCpuSurface","gpuGeometricCoverage","blackRepeatDelta"])
    for i,r in enumerate(rows):
        pixels=r["pixels"];spec=r["spec"];name=spec["rig"]
        counts={k:score(v) for k,v in r["groups"].items()}
        for band,values in r["groups"].items():
            for key in ["all",name]:
                totals[key][band]=[a+b for a,b in zip(totals[key][band],values)]
        for p in pixels:writer.writerow([i,*p])
        summary.append({"pose":i,"rig":spec,"offscreen":r["offscreen"],"eye":r["eye"],"donor":r["donor"],"measurement":r["measurement"],
                        "groups":counts,"referenceShape":shape(pixels,3),"measuredShape":shape(pixels,4),"eligible":len(pixels),
                        "nativeCoverageDisagreements":sum(p[7] is not None and bool(p[7]>.5)!=bool(p[3]) for p in pixels),
                        "unstableBlackControls":sum(p[8] is not None and abs(p[8])>.012 for p in pixels),"stats":r["stats"]})
groups={name:{band:score(vals) for band,vals in bands.items()} for name,bands in totals.items()}
timing=json.loads((src/"timing.json").read_text())
report={"capture":meta,"countsOrder":["truePositive","falseNegative","falsePositive","trueNegative"],
        "groups":groups,"allRegisteredRigsPass":all(accepted(s) for g in groups.values() for s in g.values()),
        "offscreenWitness":any(r["offscreen"] and any(a["counts"][0] for a in r["groups"].values()) for r in summary),
        "poses":summary,"timing":timing,"medianCaptureCpuMs":statistics.median(timing["cpu"]),
        "medianActiveGpuMs":statistics.median(v["passMs"] for v in timing["gpu"]["frames"])}
(dest/"windshield-registration-results.json").write_text(json.dumps(report,indent=2)+"\n",encoding="utf8")
indices=[1,2,3,5,9,12,14,16]
w,h=430,242;sheet=Image.new("RGB",(2*w,45+(h+27)*len(indices)),(21,26,27));draw=ImageDraw.Draw(sheet);font=ImageFont.load_default(size=18)
for col,title in enumerate(["Static scenery","Static scenery and ray-tested traffic"]):draw.text((col*w+10,12),title,fill="white",font=font)
for j,i in enumerate(indices):
    y=45+j*(h+27);s=rows[i]["spec"]
    label=f"{s['rig']}   {s['donor']}   {s['donorOffset']:+.2f} m"+("   blocker" if s["blocker"] else "")
    draw.text((10,y+2),label,fill="white",font=font)
    for col,key in enumerate(["static","near"]):
        frame=Image.open(src/f"{i}-{key}.jpg").convert("RGB");sheet.paste(frame.resize((w,h),Image.Resampling.LANCZOS),(col*w,y+27))
sheet.save(dest/"windshield-registered.jpg",quality=94,subsampling=0)
print(json.dumps({"passed":report["allRegisteredRigsPass"],"offscreen":report["offscreenWitness"],
 "groups":groups,"medianCpuMs":report["medianCaptureCpuMs"],"medianGpuMs":report["medianActiveGpuMs"]},indent=2))
