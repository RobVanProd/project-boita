"""Separate validation of the ordinary ground draws, native shader reuse and navigation time."""
from collections import Counter
import gzip
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path
import re

spec = spec_from_file_location("cache_pair", Path(__file__).with_name("cache-pair.py"))
pair = module_from_spec(spec)
spec.loader.exec_module(pair)

LABEL = "renderPipeline_photographic-turf-soil-and-shore_"
TARGETS = ["output", "normal", "velocity", "transport"]


def dxc_span(spans, start, end):
    intervals = [(max(start, row["ts"]), min(end, row["ts"] + row["dur"])) for row in spans
                 if row["ts"] < end and row["ts"] + row["dur"] > start]
    return {"slices": len(intervals),
            "elapsedUnionMs": round(pair.native.intervals_union_us(intervals) / 1000, 3),
            "elapsedSumMs": round(sum(b - a for a, b in intervals) / 1000, 3)}


def scene_draws(rows, descriptor):
    return sum(count for encoded, count in rows.get(descriptor, {}).items() if json.loads(encoded) == TARGETS)


def summarize(record, events):
    native = pair.summarize_launch(record, events)
    ids = record["identities"]
    selected = {row["descriptor"] for row in ids["pipelines"] if row["label"].startswith(LABEL)}
    if not selected or len(selected) > 4:
        raise ValueError("Missing or unbounded terrain recipes")
    rows = [r for r in native["perPipeline"] if r["descriptor"] in selected]
    groups = [r for r in native["unmatchedGroups"] if r["label"].startswith(LABEL)]
    arms = {}
    for desc in sorted(selected):
        matched = [r for r in rows if r["descriptor"] == desc]
        statuses = Counter()
        for row in matched:
            statuses.update(row["stageOutcomes"])
        arms[desc] = {"directColorDraws": scene_draws(ids["directDraws"], desc),
                      "byAttachment": ids["directDraws"].get(desc, {}),
                      "nativeParents": len(matched), "nativeStageOutcomes": dict(statuses),
                      "firstBeautyDxcMs": round(sum(r["dxcMs"] for r in matched), 3)}

    gpu = {e["pid"] for e in events if e.get("ph") == "M" and e["name"] == "process_name"
           and e["args"]["name"].lower().replace(" ", "") in {"gpu", "gpuprocess"}}
    anchors = record["nativeAnchors"]
    offset = sum(next(e["ts"] for e in events if e.get("name") == marker) - 1000 * anchors[key]
                 for key, marker in [("first", "biota-dawn-nav"), ("last", "biota-dawn-end")]) / 2
    dxc, early = [], []
    for row in pair.native.slices(events, gpu):
        if row.get("dur", 0) <= 0 or "gpu_work" in row.get("cat", ""):
            continue
        if row["name"] == "CompileShaderDXC":
            dxc.append(row)
        elif row["name"] == "CreatePipelineAsyncEvent::InitializeImpl" and pair.native_label(row).startswith("bench-terrain-"):
            early.append(row)
    first = next(s for s in record["stages"] if s["name"] == "biota-first-draw")
    settled = next(s for s in record["stages"] if s["name"] == "biota-settled-draw")
    if first["detail"].get("launchMeshes") != 14 or settled["detail"].get("gullMeshes") != 3:
        raise ValueError("Different readiness draws")
    def clocks(lo, hi):
        return dxc_span(dxc, offset + lo * 1000, offset + hi * 1000)
    nested = []
    for p in early:
        child = [r for r in dxc if pair.contained(r, p)]
        nested.append({"descriptor": pair.native_label(p).removeprefix("bench-terrain-"), "workerTid": p["tid"],
                       "startMs": round((p["ts"] - offset) / 1000, 3),
                       "endMs": round((p["ts"] + p["dur"] - offset) / 1000, 3),
                       "dxc": dxc_span(child, p["ts"], p["ts"] + p["dur"])})
    outcome = {}
    for row in native["perPipeline"]:
        item = outcome.setdefault(row["descriptor"], {"stage": Counter(), "dxcMs": 0, "family": re.sub(r"_\d+$", "", row["label"].removeprefix("renderPipeline_"))})
        item["stage"].update(row["stageOutcomes"])
        item["dxcMs"] += row["dxcMs"]
    return {"reference": {key: record[key] for key in ("release", "sha256", "adapter", "browser", "preset", "weather", "fleet", "features", "internalResolution")},
            "first24MaxIntervalMs": max(v["intervalMs"] for v in record["first24"]),
            "readyMs": record["ready"], "firstDrawStartMs": first["start"],
            "firstValidatedDrawMs": round(first["end"] - first["start"], 3),
            "firstQueueFenceWaitMs": round(anchors["fences"][1]["end"] - anchors["fences"][1]["start"], 3),
            "wholeOpeningDxc": clocks(anchors["first"], record["ready"]),
            "beforeBeautyDxc": clocks(anchors["first"], first["start"]),
            "duringBeautyDxc": clocks(first["start"], anchors["fences"][1]["end"]),
            "earlyNativeTerrainWorkers": nested, "allOutcomes": outcome,
            "normalPipelines": Counter(p["descriptor"] for p in ids["pipelines"]),
            "terrain": arms, "unmatchedGroundNativeGroups": groups,
            "prewarm": record.get("terrainPrewarm")}


def compare(control, candidate):
    if control["reference"] != candidate["reference"] or control["prewarm"] is not None:
        raise ValueError("Different source, device, workload or invalid control")
    prewarm = candidate["prewarm"]
    a, b = control["terrain"], candidate["terrain"]
    if not prewarm or set(a) != set(b) or set(a) != {r["descriptor"] for r in prewarm["rows"]}:
        raise ValueError("Invalid terrain recipes")
    exact_pipeline_set = control["normalPipelines"] == candidate["normalPipelines"]
    draws_match = all(a[k]["directColorDraws"] > 0 and a[k]["byAttachment"] == b[k]["byAttachment"] for k in a)
    reusable = not (control["unmatchedGroundNativeGroups"] or candidate["unmatchedGroundNativeGroups"]) and all(
        a[k]["nativeParents"] and b[k]["nativeParents"] and a[k]["firstBeautyDxcMs"] > 0 and
        b[k]["firstBeautyDxcMs"] == 0 for k in a)
    delta = []
    for desc, left in control.get("allOutcomes", {}).items():
        right = candidate.get("allOutcomes", {}).get(desc)
        if right and desc not in a and left["stage"] != right["stage"]:
            delta.append({"descriptor": desc, "family": left["family"], "control": dict(left["stage"]),
                          "candidate": dict(right["stage"]), "dxcDeltaMs": round(right["dxcMs"] - left["dxcMs"], 3)})
    small = {}
    for family in ["Lee Perry-Smith photographic skin", "driver-tinted-lenses", "carconcept-Glass"]:
        small[family] = [{h: round(r["dxcMs"], 3) for h, r in arm.get("allOutcomes", {}).items() if r["family"] == family}
                         for arm in [control, candidate]]
    return {"sameOrdinaryPipelineMultiset": exact_pipeline_set, "exactGroundDirectDrawsMatch": draws_match,
            "asyncRequestsFinishedBeforeFirstOrdinaryGroundDemand": prewarm["completedBeforeDemand"],
            "eachOrdinaryGroundPipelineLostAllPreviouslyObservedDxc": bool(reusable),
            "candidateMinusControlMs": {key: round(candidate[key] - control[key], 3) for key in
                                        ["readyMs", "firstDrawStartMs", "firstValidatedDrawMs", "firstQueueFenceWaitMs", "first24MaxIntervalMs"]},
            "compilerCandidateMinusControlMs": {phase: {key: round(candidate[phase][key] - control[phase][key], 3)
                for key in ["elapsedUnionMs", "elapsedSumMs"]} for phase in ["wholeOpeningDxc", "beforeBeautyDxc", "duringBeautyDxc"]},
            "otherDescriptorsWithDifferentStageOutcomes": delta, "nextFamilyDxcMsByDescriptor": small,
            "arms": [{k: v for k, v in arm.items() if k not in {"normalPipelines", "allOutcomes"}} for arm in [control, candidate]],
            "limits": "Direct draws count ordinary handles on the four color attachments; bundle contents and visible pixels are unmeasured. API-equivalent handles need not be identical native PSOs. Compiler elapsed sums can overlap across workers. Matched DXC disappearance identifies first-beauty reuse; earlier compilation and unchanged whole-page time can coexist. One instrumented pair cannot qualify the production opening."}


if __name__ == "__main__":
    import sys
    root = Path(sys.argv[1])
    nav = json.loads((root / "navigation.json").read_text(encoding="utf-8-sig"))
    if nav["study"] != "terrain-prewarm":
        raise ValueError("Expected a terrain-prewarm archive")
    arms = []
    for mode in ["warm-a", "warm-b"]:
        with gzip.open(root / mode / "dawn.json.gz") as f: record = json.load(f)
        with gzip.open(root / mode / "dawn-events.json.gz") as f: events = json.load(f)["traceEvents"]
        arms.append(summarize(record, events))
        del events
    print(json.dumps(compare(*arms), indent=2))
