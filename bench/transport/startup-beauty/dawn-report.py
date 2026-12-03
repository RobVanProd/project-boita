"""Report GPU-service CPU activity in the native Chrome trace inside production's first-beauty window."""
import gzip
import json
from collections import Counter, defaultdict
from pathlib import Path


def intervals_union_us(intervals):
    spans = sorted(intervals)
    if not spans:
        return 0
    total = 0
    begin, end = spans[0]
    for a, b in spans[1:]:
        if a > end:
            total += end - begin
            begin = a
        end = max(end, b)
    return total + end - begin


def classify(name):
    if name == "DeviceBase::APICreateRenderPipeline":
        return "nativeRenderPipeline"
    if name == "DeviceBase::APICreateShaderModule":
        return "nativeShaderModule"
    if name == "CommandBufferD3D12::RecordCommands":
        return "nativeD3D12CommandRecording"
    if name == "WebGPUDecoderImpl::HandleDawnCommands":
        return "dawnDecoder"
    if any(s in name for s in ["CopyTexture", "CopyBuffer", "CopyExternal", "WriteBuffer", "WriteTexture", "UploadTexture"]):
        return "transferRelated"
    return None


def slices(events, gpu):
    stacks = defaultdict(list)
    for ev in events:
        if ev["pid"] not in gpu:
            continue
        phase = ev.get("ph")
        if phase == "X":
            if ev.get("dur", 0) >= 0:
                yield ev
        elif phase == "B":
            stacks[ev["pid"], ev["tid"]].append(ev)
        elif phase == "E":
            stack = stacks[ev["pid"], ev["tid"]]
            if stack:
                begin = stack.pop()
                yield {**begin, "dur": ev["ts"] - begin["ts"]}


def analyze(record, events):
    gpu = {e["pid"] for e in events if e.get("ph") == "M" and e["name"] == "process_name"
           and e["args"].get("name", "").lower().replace(" ", "") in {"gpu", "gpuprocess"}}
    if len(gpu) != 1:
        raise ValueError("An unambiguous native GPU process is required")
    anchors = record["nativeAnchors"]
    marks = {}
    for name in ("biota-dawn-nav", "biota-dawn-end"):
        candidates = [e for e in events if e.get("name") == name and "blink.user_timing" in e.get("cat","")
                      and e["ph"] in ("I","i","R","n","b")]
        if len(candidates) != 1:
            raise ValueError("Missing or ambiguous trace clock anchor " + name)
        marks[name] = candidates[0]
    if marks["biota-dawn-nav"]["pid"] != marks["biota-dawn-end"]["pid"]:
        raise ValueError("Navigation clocks came from different processes")
    offsets = [marks[name]["ts"] - anchors[key] * 1000 for key,name in [("first","biota-dawn-nav"),("last","biota-dawn-end")]]
    if abs(offsets[0] - offsets[1]) > 2000:
        raise ValueError("Independent clock anchors disagree by over 2 ms")
    shift = sum(offsets) / 2
    f = anchors["fences"]
    first = [s for s in record["stages"] if s["name"] == "biota-first-draw"]
    if len(f) != 3 or len(first) != 1 or first[0]["detail"].get("launchMeshes") != 14:
        raise ValueError("Unexpected baseline first-beauty validation")
    start, fence, end = [shift + 1000*t for t in [first[0]["start"], f[1]["start"], f[1]["end"]]]
    if not start < fence <= end or end > shift + (first[0]["end"]+1)*1000:
        raise ValueError("Invalid first beauty interval")
    data = [ev for ev in slices(events, gpu) if ev.get("dur",0) > 0
            and ev["ts"] < end and ev["ts"] + ev["dur"] > start
            and "gpu_work" not in ev.get("cat","")]

    def report(n0, n1):
        names, groups, shadow, labelled = defaultdict(list), defaultdict(list), [], Counter()
        for ev in data:
            a=max(n0,ev["ts"]); b=min(n1,ev["ts"]+ev["dur"])
            if b <= a: continue
            name = ev["name"]; kind=classify(name)
            names[name].append((a,b))
            if not kind: continue
            groups[kind].append((a,b))
            if kind=="nativeRenderPipeline":
                args=ev.get("args",{})
                label=args.get("label") or args.get("debug",{}).get("label") or "(unlabelled)"
                labelled[str(label)]+=1
                if "ShadowMaterial" in str(label): shadow.append((a,b))
        def pack(series):
            return {"slices":len(series),"elapsedSumMs":round(sum(b-a for a,b in series)/1000,3),
                    "elapsedUnionMs":round(intervals_union_us(series)/1000,3)}
        return {"spanMs":(n1-n0)/1000,"classes":{k:pack(v) for k,v in groups.items()},
                "explicitShadowLabel":pack(shadow),"pipelineLabels":labelled.most_common(15),
                "largestNames":sorted(({"name":k,**pack(v)} for k,v in names.items()),key=lambda d:-d["elapsedUnionMs"])[:30]}
    full=report(start,end)
    if not ({"nativeShaderModule","nativeRenderPipeline"} <= full["classes"].keys()):
        raise ValueError("GPU-process Dawn API events were not captured on this Chrome build")
    mg,pg=anchors["moduleGroups"],anchors["stageGroups"]
    return {"offsetDisagreementMs":abs(offsets[0]-offsets[1])/1000, "gpuProcessIds":sorted(gpu),
            "firstBeauty":full,"afterFence":report(fence,end),
            "shadowVertexSourceCalls":sum(mg.values()),"distinctExactShadowVertexSources":len(mg),
            "shadowStagePairCalls":sum(pg.values()),"distinctExactShadowStagePairs":len(pg),
            "psoHistograms":{"before":record.get("initialHistograms"),"after":record.get("finalHistograms")},
            "limits":"Native trace event durations are elapsed intervals in the GPU service process. They can include blocking. Nested or cross-thread events overlap. Shadow label sums apply only to explicit pipeline labels. Source equalities exclude specialization and pipeline state. Whole-navigation histograms are a secondary control."}


if __name__=="__main__":
    import sys
    folder=Path(sys.argv[1])
    with gzip.open(folder/"dawn.json.gz") as f: receipt=json.load(f)
    with gzip.open(folder/"dawn-events.json.gz") as f: events=json.load(f)["traceEvents"]
    print(json.dumps(analyze(receipt,events),indent=2))
