"""Make matched pane crops and summarize the registered, linear readbacks."""
import json
from pathlib import Path
import statistics
import sys
from PIL import Image, ImageDraw, ImageFont

source, output = map(Path, sys.argv[1:])
output.mkdir(parents=True, exist_ok=True)
data = json.loads((source / "measurements.json").read_text())
info = data["info"]
left, top, right, bottom = info["paneBox"]
# Use the identical native crop for every camera-locked image.
box = (max(0, int(left)-12), max(0, int(top)-14),
       min(info["resolution"][0], int(right)+12), min(info["resolution"][1], int(bottom)+14))
cols = ["Static scenery", "Nearby traffic + static scenery"]
scale = 600 / (box[2]-box[0])
height = int(scale * (box[3]-box[1]))
sheet = Image.new("RGB", (1200, 54+4*(height+31)), (24,27,28))
draw = ImageDraw.Draw(sheet)
font = ImageFont.load_default(size=17)
for x,title in enumerate(cols):
    draw.text((12+x*600,15),title,font=font,fill="white")
for i,row in enumerate(data["rows"]):
    y=54+i*(height+31)
    label=f"Pickup offset {row['offset']:+.2f} m" if not row["blocked"] else "Same pickup, opaque blocker between pickup and pane"
    draw.text((12,y+4),label,font=font,fill="#e0e4e4")
    for j,kind in enumerate(["fallback","near"]):
        frame=Image.open(source/f"{i}-{kind}.jpg").crop(box).resize((600,height),Image.Resampling.LANCZOS)
        sheet.paste(frame,(600*j,y+31))
sheet.save(output/"windshield-near.jpg",quality=93)
timing=data["timing"]
data["summary"]={"crop":box,"captureMedianCpuMs":statistics.median(timing["captureCpu"]),
  "captureMedianGpuMs":statistics.median(f["passMs"] for f in timing["captureGpu"]),
  "fullSubmitBlockMediansMs":[statistics.median(b["cpu"]) for b in timing["fullSubmission"]],
  "groupsOrder":["truePositive","falseNegative","falsePositive","trueNegative"]}
(output/"windshield-near.json").write_text(json.dumps(data,indent=2)+"\n")
print(json.dumps(data["summary"], indent=2))
