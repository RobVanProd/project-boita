"""Compare the focused causal trace to the locked station recording and preserve overlap boundaries."""
import gzip
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path
import re

spec = spec_from_file_location("dawn", Path(__file__).parent / "startup-beauty/dawn-report.py")
dawn = module_from_spec(spec); spec.loader.exec_module(dawn)


def interval_classes(events, names, renderer):
    classified = {}
    for e in events:
        n = e["name"]
        tags = []
        if (e["pid"], e["tid"]) == renderer:
            if n in {"ThreadControllerImpl::RunTask", "ThreadControllerImpl::DoWork", "RunTask"}:
                tags.append("rendererMainTask")
            if n in {"MinorGC", "MajorGC"} or n.startswith("V8.GC"):
                tags.append("rendererGc")
        if names.get(e["pid"], "").lower().replace(" ", "") in {"gpu", "gpuprocess"}:
            if n=="CompileShaderDXC": tags.append("gpuServiceDxc")
            if n=="DeviceBase::APICreateRenderPipeline": tags.append("gpuServicePipeline")
            if n=="Queue::Submit": tags.append("gpuServiceQueueSubmit")
            if n=="CommandBufferD3D12::RecordCommands": tags.append("gpuServiceD3d12Recording")
            if n=="WebGPUDecoderImpl::HandleDawnCommands": tags.append("gpuServiceDawnCommands")
        for tag in tags:
            classified.setdefault(tag,[]).append((e["ts"],e["ts"]+e["dur"]))
    return classified


def compiler_attribution(spans, marks, gpu):
    from bisect import bisect_right
    callbacks=sorted((e["ts"],lap,i) for (lap,i,phase),e in marks.items() if phase=="callback")
    times=[e[0] for e in callbacks]
    parents=[e for e in spans if e["pid"] in gpu and e["name"]=="DeviceBase::APICreateRenderPipeline"]
    stages=[e for e in spans if e["pid"] in gpu and e["name"]=="ShaderModuleD3D12::Compile"]
    modules=[e for e in spans if e["pid"] in gpu and e["name"]=="DeviceBase::APICreateShaderModule"]
    def encloses(p,c):
        return p["pid"]==c["pid"] and p["tid"]==c["tid"] and p["ts"]<=c["ts"] and c["ts"]+c["dur"]<=p["ts"]+p["dur"]
    def marker(t):
        i=bisect_right(times,t)-1
        return list(callbacks[i][1:]) if i>=0 else None
    rows=[]
    for e in sorted((e for e in spans if e["pid"] in gpu and e["name"]=="CompileShaderDXC"),key=lambda e:e["ts"]):
        owners=[p for p in parents if encloses(p,e)]
        if len(owners)!=1: raise ValueError("DXC did not have a unique containing native pipeline")
        owner=owners[0]
        stage=sorted((s for s in stages if encloses(owner,s)),key=lambda s:s["ts"])
        slots=[i for i,s in enumerate(stage) if encloses(s,e)]
        if len(slots)!=1: raise ValueError("DXC did not have a unique native shader stage")
        rows.append({"parentLabel":owner.get("args",{}).get("label"),"nativeStageOrdinal":slots[0]+1,
                     "observedNativeStages":len(stage), "elapsedMs":round(e["dur"]/1000,3),
                     "threadCpuMs":round(e["tdur"]/1000,3) if "tdur" in e else None,
                     "lastMarkedCallbackAtStart":marker(e["ts"]), "lastMarkedCallbackAtEnd":marker(e["ts"]+e["dur"])})
    return {"nestedCalls":rows, "createdShaderModuleLabels":[m.get("args",{}).get("label") for m in sorted(modules,key=lambda e:e["ts"])]}


def interval_intersection(start,end,a,b):
    def merge(rows):
        out=[]
        for lo,hi in sorted((max(start,lo),min(end,hi)) for lo,hi in rows if start<hi and lo<end):
            if out and lo<=out[-1][1]:out[-1][1]=max(out[-1][1],hi)
            else:out.append([lo,hi])
        return out
    left,right=merge(a),merge(b)
    return sum(max(0,min(y,w)-max(x,z)) for x,y in left for z,w in right)


def summarize_interval(start, end, classes):
    if end < start: raise ValueError("Inverted station clock boundaries")
    result = {"wallMs": round((end-start)/1000,3)}
    for name,rows in classes.items():
        clips = [(max(a,start),min(b,end)) for a,b in rows if a<end and b>start]
        if clips: result[name+"UnionMs"] = round(dawn.intervals_union_us(clips)/1000,3)
    both=interval_intersection(start,end,classes.get("rendererGc",[]),classes.get("gpuServiceDxc",[]))
    if both:result["rendererGcAndGpuServiceDxcOverlapMs"]=round(both/1000,3)
    return result


def build(record, reference, raw):
    if record["mode"] != "timeline" or record["bundle"] != reference["bundle"] or record["recipe"] != reference["recipe"]:
        raise ValueError("Unexpected station source, recipe or mode")
    if record["settings"]["commit"] != reference["settings"]["commit"] or record["firstRenderedCamera"] != reference["firstRenderedCamera"]:
        raise ValueError("Camera or source differs from the accepted station")
    if len(record["witnesses"])!=240 or record["witnesses"] != reference["witnesses"][:240]:
        raise ValueError("First/warm pose, fleet or detail fingerprints differ")
    pattern=re.compile(r"station-lap-(\d+)-frame-(\d+)-(.+)")
    marks={}
    for e in raw:
        m=pattern.fullmatch(e.get("name",""))
        if not m or "blink.user_timing" not in e.get("cat","") or e["ph"] not in {"I","i","R","n","b"}: continue
        key=int(m[1]),int(m[2]),m[3]
        if key in marks: raise ValueError("Duplicate station mark")
        marks[key]=e
    renderers={(m["pid"],m["tid"]) for m in marks.values()}
    if len(renderers)!=1:raise ValueError("No unique main-thread station clock")
    renderer=renderers.pop()
    names={e["pid"]:e["args"]["name"] for e in raw if e.get("ph")=="M" and e["name"]=="process_name"}
    relevant={"RunTask","ThreadControllerImpl::RunTask","ThreadControllerImpl::DoWork","CompileShaderDXC",
              "ShaderModuleD3D12::Compile","DeviceBase::APICreateShaderModule","DeviceBase::APICreateRenderPipeline",
              "Queue::Submit","CommandBufferD3D12::RecordCommands","WebGPUDecoderImpl::HandleDawnCommands","MinorGC","MajorGC"}
    spans=[e for e in dawn.slices(raw,set(names)) if e["name"] in relevant or e["name"].startswith("V8.GC")]
    classes=interval_classes(spans,names,renderer)
    gpu={pid for pid,n in names.items() if n.lower().replace(" ","") in {"gpu","gpuprocess"}}
    if len(gpu)!=1:raise ValueError("Expected one GPU process")
    pairs=[]
    for f in record["frames"]:
        run,i=f["run"],f["frame"]
        if (run,i,"callback") not in marks: continue
        def ts(j,name):return marks[run,j,name]["ts"]
        metrics={"requestToDelivery":summarize_interval(ts(i,"request"),ts(i,"callback"),classes),
                 "currentIssue":summarize_interval(ts(i,"callback"),ts(i,"issued"),classes),
                 "currentWitness":summarize_interval(ts(i,"issued"),ts(i,"witness"),classes)}
        if (run,i-1,"witness") in marks:
            metrics["previousWitnessToDelivery"]=summarize_interval(ts(i-1,"witness"),ts(i,"callback"),classes)
        if (run,i,"fence-request") in marks:
            metrics["queueJavaScriptDelivery"]=summarize_interval(ts(i,"fence-request"),ts(i,"fence-delivery"),classes)
        pairs.append({"lap":run,"frame":i,"intervalMs":f["interval"],**metrics})
    if len(pairs) != 76: raise ValueError("Missing monitored first/warm callbacks")
    return {"bundle":record["bundle"],"recipe":record["recipe"],"registeredFingerprints":240,
            "focusChanges":record["focusChanges"],"samples":pairs,"longEntries":record["long"],
            "classEvents":{k:len(v) for k,v in classes.items()},
            "compiler":compiler_attribution(spans,marks,gpu),
            "limits":"Wall and CPU-service scopes may overlap. Native GPU pass execution, compositor scanout and exclusive JS CPU time are unmeasured. Queue promise delivery includes main-thread scheduling. Instrumented frame rates do not qualify the ordinary gate."}


if __name__=="__main__":
    import sys
    root,ref=map(Path,sys.argv[1:])
    with (gzip.open(ref,"rt") if ref.suffix==".gz" else ref.open()) as f: reference=json.load(f)
    with gzip.open(root/"station-native-events.json.gz","rt") as f: events=json.load(f)["traceEvents"]
    print(json.dumps(build(json.loads((root/"timeline-foreground.json").read_text()),reference,events),indent=2))
