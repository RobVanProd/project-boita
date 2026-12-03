"""Read one recorded startup pair and report raw timestamp deltas on each clock."""
from argparse import ArgumentParser
from collections import Counter
from pathlib import Path
import gzip
import json

parser = ArgumentParser()
parser.add_argument("folder", type=Path)
args = parser.parse_args()
folder = args.folder


def read(name):
    with gzip.open(folder / (name + ".json.gz"), "rt", encoding="utf-8") as stream:
        return json.load(stream)


def delta(item):
    return (int(item["gpuEndNs"]) - int(item["gpuStartNs"])) / 1e6


def identify(item):
    colors = ", ".join((c.get("texture") or c.get("format") or "unlabelled") for c in item.get("colors", []) if c)
    depth = item.get("depth") or {}
    return (item.get("label") or item.get("encoder") or item["kind"]) + " [" + ", ".join(x for x in [colors, depth.get("texture") or depth.get("format")] if x) + "]"


def stages(record):
    return {item["name"]: item["end"] - item["start"] for item in record["stages"]}


def seconds(ms):
    return f"{ms / 1000:.3f}"


receipt = json.loads((folder / "navigation.json").read_text())
b = json.loads((folder / "breakdown.json").read_text())
fill, plain, inst = map(read, ["fill", "plain", "trace"])
trace = inst["trace"]
first = trace["firstDraw"][0]
fence = trace["fences"][1]
rows = sorted((p for p in trace["passes"] if first["start"] <= p["t"] <= fence["start"]), key=lambda p: int(p["gpuStartNs"]))
api = [r for r in trace["calls"] if first["start"] <= r["t"] <= fence["start"]]
pipelines = Counter(r.get("vertex") or r.get("compute") or r.get("label") or "(unlabelled)" for r in api if r["method"] in {"createRenderPipeline","createRenderPipelineAsync","createComputePipeline","createComputePipelineAsync"})
gaps = []
latest = rows[0]
for nxt in rows[1:]:
    gap = (int(nxt["gpuStartNs"]) - int(latest["gpuEndNs"])) / 1e6
    if gap > 0:
        gaps.append((gap, latest, nxt))
    if int(nxt["gpuEndNs"]) > int(latest["gpuEndNs"]):
        latest = nxt

print("# First validated V3 street frame")
print()
print("Native AMD RDNA 3, foreground Chrome, 1920 × 1080 high, V3 sunset, ten City vehicles. Source `" + receipt["commit"] + "`. Module SHA-256 `" + plain["sha256"] + "`.")
print()
print("| Opening | Ready (s) | First validated beauty (s) | Settled draw (s) | First 24 max (ms) | Transferred bytes |")
print("|---|---:|---:|---:|---:|---:|")
for nav in [fill, plain, inst]:
    stage = stages(nav)
    print(f'| {nav["mode"]} | {seconds(nav["ready"])} | {seconds(stage["biota-first-draw"])} | {seconds(stage["biota-settled-draw"])} | {max(v["intervalMs"] for v in nav["first24"]):.1f} | {nav["networkBytes"]:,} |')
print()
cpu, gpu = b["cpu"], b["gpu"]
print(f'Before the first beauty requested its queue fence, {seconds(cpu["beforeFenceMs"])} s elapsed. The fence completion callback arrived {seconds(cpu["postFenceWaitMs"])} s later. WebGPU API issue-to-return calls occupied {cpu["apiCallReturnMs"]:.1f} ms of browser-clock time. The first submission arrived after {cpu["beforeFirstSubmitMs"]:.1f} ms. The interval from the first submit call to the final one returning was {cpu["firstThroughLastSubmitReturnMs"]:.1f} ms.')
print()
print(f'{cpu["commandBufferSubmissions"]} submissions contained {cpu["commandBuffers"]} command buffers and {gpu["passes"]} timestamped render/compute passes. Their GPU-clock intervals sum to {gpu["passSumMs"]:.3f} ms, with a {gpu["passUnionMs"]:.3f} ms union in a {gpu["spanMs"]:.3f} ms span. The gaps inside the span total {gpu["uninstrumentedGapsInsideSpanMs"]:.3f} ms.')
print()
print("| Browser WebGPU API | Calls | Issue-to-return sum (ms) | Longest call (ms) | Known logical bytes | Unknown sizes |")
print("|---|---:|---:|---:|---:|---:|")
for key, d in cpu["recordedApiFamilies"].items():
    print(f'| {key} | {d["calls"]:,} | {d["apiReturnMs"]:.1f} | {d["maxCallMs"]:.1f} | {d["knownBytes"]:,} | {d["unknownSizeCount"]} |')
print()
print("Most frequent new vertex or compute pipeline labels during the beauty, counted by descriptor")
print()
for key, n in pipelines.most_common(10):
    print(f"- {key} ({n})")
print()
print("| Slowest individual GPU passes | Submission | Time (ms) |")
print("|---|---:|---:|")
for p in sorted(rows,key=delta,reverse=True)[:12]:
    print(f'| {identify(p)} | {p["submission"]} | {delta(p):.3f} |')
print()
print("| Longest uncovered GPU-clock gaps | Preceding pass | Following pass | Both submission indices |")
print("|---:|---|---|---|")
for ms, left, right in sorted(gaps, key=lambda row: row[0], reverse=True)[:8]:
    print(f'| {ms:.3f} ms | {identify(left)} | {identify(right)} | {left["submission"]} → {right["submission"]} |')
print()
mip_count = sum(p.get("encoder") == "mipmapEncoder" for p in rows)
rounded = sum(delta(p) == 0 for p in rows)
lower_bound = gpu["uninstrumentedGapsInsideSpanMs"] - (cpu["beforeFirstSubmitMs"] + cpu["firstThroughLastSubmitReturnMs"])
print(f'{mip_count} passes used the mipmap encoder. {rounded} pass intervals quantized to zero. Using elapsed durations on the two nominal millisecond scales, the {gpu["uninstrumentedGapsInsideSpanMs"] / 1000:.3f} s of gaps cannot fit into the pre-submission portion. Even allowing the entire interval from beauty start through the last submit return for earlier gaps leaves a conservative {lower_bound / 1000:.3f} s of uncovered interval after all commands were submitted. The bound assumes negligible clock-rate drift over this 27-second trace. It does not require aligning the two clock origins.')
print()
observed = inst["ready"] - plain["ready"]
print(f'The instrumented warm navigation took {observed / 1000:.3f} s longer than the plain one. The measured beauty was {(stages(inst)["biota-first-draw"] - stages(plain)["biota-first-draw"]) / 1000:.3f} s longer, and windshield preparation was {(stages(inst)["biota-windshield-preparation"] - stages(plain)["biota-windshield-preparation"]) / 1000:.3f} s longer. The warm transactions both transferred the same number of bytes.')
print()
print("The browser and GPU clocks have separate time origins. The GPU timestamps do not locate asynchronous compiler work, measure draw-bundle contents, or allocate a submission gap to a particular driver task. Logical resource counts can describe the same memory several times. The paired warm observations share a filled profile and each uses a fresh process. The standing three-pair gate remains separate.")
