"""Summarize the first prepared-pose and registered station draws on the same release."""

import argparse
from collections import Counter
import gzip
import json
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument("default", type=Path)
parser.add_argument("registered", type=Path)
parser.add_argument("--candidate-trace", type=Path)
parser.add_argument("--baseline-pace", type=Path)
parser.add_argument("--candidate-pace", type=Path)
args = parser.parse_args()
if any((args.candidate_trace, args.baseline_pace, args.candidate_pace)) and not all((args.candidate_trace, args.baseline_pace, args.candidate_pace)):
    parser.error("Supply both paced runs and the candidate trace together")
args.output.mkdir(parents=True, exist_ok=True)
result = {}
bundle = None
traces = [("default", args.default), ("registered", args.registered)]
if args.candidate_trace:
    traces.append(("candidate", args.candidate_trace))
for label, path in traces:
    raw = path.read_bytes()
    data = json.loads(raw)
    assert data["mode"] == "trace" and data["presentation"] == "foreground"
    assert data["variant"] == (
        "first-default" if label == "default" else "first-playable"
    )
    assert (
        data["focusChanges"] == []
        and data["focused"]
        and data["visibility"] == "visible"
    )
    assert not data["settings"]["sourceDirty"]
    if bundle is None:
        bundle = data["bundle"]
    if label == "candidate":
        assert data["bundle"] != bundle
        assert data["witnesses"] == registered["witnesses"] and data["firstRenderedCamera"] == registered["firstRenderedCamera"]
    else:
        assert data["bundle"] == bundle
    if label == "registered":
        registered = data
    frames = data["frames"]
    assert [row["frame"] for row in frames] == list(range(120))
    groups = Counter()
    by_stage = {}
    first = []
    for f in frames[:8]:
        counts = Counter()
        for source, stage in f["counts"].items():
            counts.update(stage)
            by_stage.setdefault(source, Counter()).update(stage)
        first.append(
            {
                "frame": f["frame"],
                "intervalMs": f["interval"],
                "updateMs": f["update"],
                "cpuSubmitMs": f["submit"],
                "pipelines": counts["pipelines"],
                "buffers": counts["buffers"],
                "allocatedBytes": counts["allocatedBytes"],
                "mappedBytes": counts["mappedBytes"],
                "textures": counts["textures"],
                "textureUploads": counts["textureUploads"],
                "nativeDraws": counts["draws"],
                "queueSubmits": counts["queueSubmits"],
            }
        )
    for e in data["audit"]["pipelines"]:
        if e["frame"] < 8:
            key = (
                e["pass"],
                e["family"],
                e["material"],
                "/".join(reversed(e["ancestry"])),
            )
            groups[key] += 1
    queue = [
        {
            "frame": c["frame"],
            "submissionUntilObserverMs": c["completedAt"] - c["queuedAt"],
        }
        for c in sorted(data["queueCompletions"], key=lambda x: x["frame"])
    ]
    result[label] = {
        "bundle": data["bundle"],
        "release": data["settings"]["commit"],
        "settledDraw": data["settings"].get("settledDraw"),
        "firstCamera": data["settings"]["firstCamera"],
        "firstRenderedCamera": data["firstRenderedCamera"],
        "firstEight": first,
        "queueCompletions": queue,
        "newPipelines": [
            {
                "pass": k[0],
                "family": k[1],
                "material": k[2],
                "ancestry": k[3],
                "count": n,
            }
            for k, n in groups.most_common()
        ],
        "resourceAllocationByStage": {
            k: {
                n: s[n]
                for n in (
                    "pipelines",
                    "buffers",
                    "allocatedBytes",
                    "mappedBytes",
                    "textures",
                    "textureUploads",
                )
            }
            for k, s in by_stage.items()
            if s["pipelines"] or s["buffers"] or s["textureUploads"] or s["textures"]
        },
        "longTasks": data["long"],
        "wholeTraversalGcCounts": Counter(e["name"] for e in data.get("gc", [])),
    }
    (args.output / (label + "-trace.json.gz")).write_bytes(gzip.compress(raw, mtime=0))
if args.candidate_trace:
    paced = {}
    for label, path in [("registered", args.baseline_pace), ("candidate", args.candidate_pace)]:
        raw = path.read_bytes()
        data = json.loads(raw)
        assert data["mode"] == "pace" and data["variant"] == "first-playable" and data["presentation"] == "foreground"
        assert data["settings"]["sourceDirty"] is False and not data["focusChanges"] and data["focused"]
        assert data["bundle"] == result[label]["bundle"] and data["recipe"] == registered["recipe"]
        if label == "candidate":
            assert data["witnesses"] == witnesses
        else:
            witnesses = data["witnesses"]
        series = []
        for run in range(4):
            frames = [f for f in data["frames"] if f["run"] == run]
            assert [f["frame"] for f in frames] == list(range(120))
            intervals = [f["interval"] for f in frames[1:]]
            ordered = sorted(intervals)
            series.append({
                "run": run, "fps": 1000 * len(intervals) / sum(intervals),
                "openingSubmitMs": frames[0]["submit"], "openingIntervalsMs": intervals[:8],
                "p95Ms": ordered[math.ceil(.95*len(ordered))-1], "p99Ms": ordered[math.ceil(.99*len(ordered))-1],
                "maxMs": max(intervals), "over50_2ms": [[f["frame"], f["interval"]] for f in frames[1:] if f["interval"]>50.2+1e-8],
            })
        paced[label] = {"bundle": data["bundle"], "firstDraw": data["settings"]["firstDraw"], "settledDraw": data["settings"].get("settledDraw"),
                        "readyMs": data["settings"]["firstPlayableReadyAt"], "runs": series}
        (args.output / (label + "-pace.json.gz")).write_bytes(gzip.compress(raw, mtime=0))
    result["paced"] = paced
    chart = Image.new("RGB", (960, 432), "white")
    draw = ImageDraw.Draw(chart)
    title = ImageFont.load_default(size=25)
    font = ImageFont.load_default(size=17)
    draw.text((22, 16), "The first eight intervals after the station becomes playable", font=title, fill="#192633")
    draw.text((22, 58), "1920 x 1080, high, wet, foreground Chrome on RX 7800 XT", font=font, fill="#33454f")
    def y(ms):
        return round(362 - 251 * (math.log(max(12, ms)) - math.log(12)) / (math.log(2200) - math.log(12)))
    for ms in [16.7, 33.3, 50, 100, 300, 1000, 2000]:
        draw.line((92, y(ms), 922, y(ms)), fill="#d9e0e3")
        draw.text((83, y(ms)), f"{ms:g} ms", font=font, fill="#33454f", anchor="rm")
    for i in range(8):
        draw.text((100+i*116, 378), str(i+1), font=font, fill="#33454f", anchor="mt")
    for i, (key, name, color) in enumerate([("registered", "Released", "#8b5747"), ("candidate", "With preparation", "#087b86")]):
        x = 112 + 180*i
        draw.line((x, 92, x+28, 92), fill=color, width=3)
        draw.text((x+34, 92), name, fill=color, font=font, anchor="lm")
        points = [(100+j*116, y(ms)) for j, ms in enumerate(paced[key]["runs"][0]["openingIntervalsMs"])]
        draw.line(points, fill=color, width=3)
        for px, py in points:
            draw.ellipse((px-4, py-4, px+4, py+4), fill=color)
    draw.text((482, 402), "Animation callback interval number after readiness", font=font, fill="#33454f", anchor="mt")
    chart.save(args.output / "opening.png")
(args.output / "opening.json").write_text(
    json.dumps(result, indent=2) + "\n", encoding="utf8"
)
