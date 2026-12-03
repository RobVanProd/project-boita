"""Match exact submitted pipeline descriptors to ordered same-label native work in two warm launches."""
from collections import Counter, defaultdict
from importlib.util import module_from_spec, spec_from_file_location
import gzip
import json
from pathlib import Path

spec=spec_from_file_location("native_report",Path(__file__).with_name("dawn-report.py"))
native=module_from_spec(spec)
spec.loader.exec_module(native)


def contained(child,parent):
    return child["tid"]==parent["tid"] and parent["ts"]<=child["ts"] and child["ts"]+child.get("dur",0)<=parent["ts"]+parent["dur"]


def native_label(e):
    label=e.get("args",{}).get("label") or e.get("args",{}).get("debug",{}).get("label","")
    return "" if label=="None" else label


def summarize_launch(receipt,events):
    checked=native.analyze(receipt,events)
    anchors=receipt["nativeAnchors"]
    shift=sum(next(e["ts"] for e in events if e.get("name")==marker)-1000*anchors[key] for key,marker in
              [("first","biota-dawn-nav"),("last","biota-dawn-end")])/2
    start=shift+1000*next(r["start"] for r in receipt["stages"] if r["name"]=="biota-first-draw")
    end=shift+1000*anchors["fences"][1]["end"]
    gpu=set(checked["gpuProcessIds"])
    spans=[e for e in native.slices(events,gpu) if e["ts"]<end and e["ts"]+e["dur"]>start]
    def named(name):return sorted((e for e in spans if e["name"]==name),key=lambda e:e["ts"])
    pipes=named("DeviceBase::APICreateRenderPipeline"); stages=named("ShaderModuleD3D12::Compile")
    compilers=named("CompileShaderDXC")
    hits=named("DawnCachingInterface::CacheHit")+[
        e for e in events if e.get("ph") in {"I","i"} and e["pid"] in gpu and start<=e["ts"]<=end and e["name"]=="DawnCachingInterface::CacheHit"]
    byparent=defaultdict(list); statuses=Counter()
    for s in stages:
        compile_calls=[v for v in compilers if contained(v,s)]
        cache_hits=[e for e in hits if contained(e,s)]
        state="both" if cache_hits and compile_calls else "dxcFallback" if compile_calls else "cacheHit" if cache_hits else "unclassified"
        statuses[state]+=1
        owners=[p for p in pipes if contained(s,p)]
        if len(owners)==1:
            byparent[id(owners[0])].append({"result":state,"hitMarkers":len(cache_hits),"dxcMs":sum(e["dur"] for e in compile_calls)/1000})
    js=receipt["identities"]["pipelines"]; groups=defaultdict(list); native_groups=defaultdict(list)
    for p in js:groups[p["label"]].append(p)
    for p in pipes:native_groups[native_label(p)].append(p)
    matched=[]; unresolved=[]
    for label,requests in groups.items():
        actual=native_groups[label]
        if len(actual)!=len(requests) or len({p["tid"] for p in actual})!=1 or any(r["method"]!="createRenderPipeline" for r in requests):
            unresolved.append({"label":label,"js":len(requests),"native":len(actual)}); continue
        for r,p in zip(requests,actual):
            children=byparent[id(p)]
            matched.append({"descriptor":r["descriptor"],"label":label,"dxcMs":round(sum(e["dxcMs"] for e in children),3),"stageOutcomes":dict(Counter(e["result"] for e in children))})
    return {"release":receipt["release"],"entry":receipt["sha256"],"readyMs":receipt["ready"],
            "adapter":receipt["adapter"],"browser":receipt["browser"],"observedModules":sum(receipt["identities"]["shaderCounts"].values()),
            "submittedPipelines":len(js),"nativePipelines":len(pipes),"nativeShaderScopes":len(stages),"nativeStageOutcomes":dict(statuses),
            "fullDxcMs":checked["firstBeauty"]["classes"].get("dxcShaderCompiler",{"elapsedUnionMs":0})["elapsedUnionMs"],
            "nativeCacheHitMarkersInBeauty":len(hits),"matchedPipelines":len(matched),"unmatchedGroups":unresolved,"perPipeline":matched,
            "compileHistogramBefore":receipt["initialHistograms"],"compileHistogramAfter":receipt["finalHistograms"]}


def compare(a,b,ra,rb):
    if any(a[k]!=b[k] for k in ("release","entry","adapter","browser")): raise ValueError("Different builds or devices")
    def overlap(c1,c2):
        return {"uniqueA":len(c1),"uniqueB":len(c2),"uniqueShared":len(c1.keys()&c2.keys()),
                "occurrencesA":sum(c1.values()),"occurrencesB":sum(c2.values()),"occurrencesShared":sum((c1&c2).values())}
    sa,sb=ra["identities"],rb["identities"]
    fields={k:overlap(Counter(p[k] for p in sa["pipelines"]),Counter(p[k] for p in sb["pipelines"])) for k in
            ("descriptor","vertex","fragment","layout","stageOptions","fixedFunction")}
    def recompiled(r):return Counter(p["descriptor"] for p in r["perPipeline"] if p["stageOutcomes"].get("dxcFallback",0)>0)
    def complete_hit(r):return Counter(p["descriptor"] for p in r["perPipeline"] if set(p["stageOutcomes"])=={"cacheHit"})
    def keyed_outcomes(data):
        return Counter((r["descriptor"],tuple(sorted(r["stageOutcomes"].items()))) for r in data["perPipeline"])
    return {"launchA":a,"launchB":b,"sameDescriptorAndOutcome":overlap(keyed_outcomes(a),keyed_outcomes(b)),"modules":overlap(Counter(sa["shaderCounts"]),Counter(sb["shaderCounts"])),
            "pipelineFingerprints":fields,"atLeastOneDxcFallbackBoth":overlap(recompiled(a),recompiled(b)),
            "allObservedStagesCacheHitBoth":overlap(complete_hit(a),complete_hit(b)),
            "limits":"Cross-launch identity describes submitted source and WebGPU dictionaries. Driver compiler/cache keys may include further state. Same-label ordinal joins accept synchronous equal-count groups on one GPU service thread. The fallback branch can include a missed, disabled or invalidated cache entry. Cache directory metadata does not identify a bytecode key."}


def read_warm(root,case):
    with gzip.open(root/case/"dawn.json.gz") as f:r=json.load(f)
    with gzip.open(root/case/"dawn-events.json.gz") as f:e=json.load(f)["traceEvents"]
    return summarize_launch(r,e),r


if __name__=="__main__":
    import sys
    roots=list(map(Path,sys.argv[1:]))
    if len(roots) not in (1,2):raise ValueError("Supply the cache pair folder or fresh default/64 MiB budget folders")
    navs=[json.loads((p/"navigation.json").read_text(encoding="utf-8-sig")) for p in roots]
    if len(roots)==1:
        values=[read_warm(roots[0],case) for case in ["warm-a","warm-b"]]
    else:
        if [n.get("study") for n in navs]!=["budget-default","budget-64m"]:raise ValueError("Mismatched budget arms")
        values=[read_warm(p,"warm-a") for p in roots]
        flags=[r["rendererEnvironment"]["graphicsFlags"] for _,r in values]
        if "--gpu-disk-cache-size-kb=65536" in flags[0] or "--gpu-disk-cache-size-kb=65536" not in flags[1]:
            raise ValueError("Unverified Chrome budget override")
    result=compare(values[0][0],values[1][0],values[0][1],values[1][1])
    result["profileCheckpoints"]=[{"mode":r["mode"],"cacheAfterExit":r["cacheAfterExit"]} for n in navs for r in n["receipts"]]
    if len(roots)==2:result["graphicsFlagsByBudget"]=flags
    print(json.dumps(result,indent=2))
