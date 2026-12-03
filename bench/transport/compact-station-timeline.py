"""Keep the original clocked events used in the scoped station attribution, stripping other trace data."""
import gzip
import hashlib
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path
import sys

spec=spec_from_file_location("station",Path(__file__).with_name("station-timeline-report.py"))
station=module_from_spec(spec);spec.loader.exec_module(station)
source,target=map(Path,sys.argv[1:])
raw=json.loads(gzip.decompress(source.read_bytes()))["traceEvents"]
metadata=[e for e in raw if e.get("ph")=="M" and e["name"]=="process_name"]
names={e["pid"]:e["args"]["name"] for e in metadata}
marks=[e for e in raw if e.get("name","").startswith("station-lap-") and "blink.user_timing" in e.get("cat","")
       and e["ph"] in {"I","i","R","n","b"}]
renderer={(e["pid"],e["tid"]) for e in marks}
gpu={pid for pid,n in names.items() if n.lower().replace(" ","") in {"gpu","gpuprocess"}}
if len(renderer)!=1 or len(gpu)!=1:raise ValueError("Unregistered instrumentation clocks")
main=renderer.pop()
events=[{**{k:e[k] for k in ("pid","tid","ts","ph","name","cat") if k in e},
         "args":{"name":e["args"]["name"]} if e.get("ph")=="M" else {}} for e in [*metadata,*marks]]
for e in station.dawn.slices(raw,{main[0],*gpu}):
    n=e["name"]
    service=e["pid"] in gpu and n in {"DeviceBase::APICreateShaderModule","DeviceBase::APICreateRenderPipeline",
                                      "ShaderModuleD3D12::Compile","CompileShaderDXC","Queue::Submit",
                                      "CommandBufferD3D12::RecordCommands","WebGPUDecoderImpl::HandleDawnCommands"}
    app=(e["pid"],e["tid"])==main and (n in {"RunTask","ThreadControllerImpl::RunTask","ThreadControllerImpl::DoWork","MinorGC","MajorGC"} or n.startswith("V8.GC"))
    if not (service or app):continue
    event={k:e[k] for k in ("pid","tid","ts","dur","tts","tdur","name","cat") if k in e}
    event["ph"]="X"
    event["args"]={"label":e["args"]["label"]} if "label" in e.get("args",{}) else {}
    events.append(event)
target.write_bytes(gzip.compress(json.dumps({"traceEvents":events},separators=(",",":")).encode(),mtime=0))
def summary(path,count):
    data=path.read_bytes()
    return {"bytes":len(data),"events":count,"sha256":hashlib.sha256(data).hexdigest()}
print(json.dumps({"original":summary(source,len(raw)),"compact":summary(target,len(events))},indent=2))
