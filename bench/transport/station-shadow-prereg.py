"""Summarize the existing station and uniform receipts without opening a browser."""
from collections import Counter, defaultdict
from difflib import SequenceMatcher
import gzip
import json
from pathlib import Path


def summarize(root):
    read=lambda name:json.loads(gzip.decompress((root/"docs/media/coastal-d1c0706/station-casters"/name).read_bytes()))
    base=read("alias-control-trace-foreground.json.gz")
    pilot=read("builder-b896-trace-foreground.json.gz")
    passes=defaultdict(Counter)
    for f in pilot["frames"][2:112]:
        for name,counts in f["counts"].items():
            passes[name.split("/")[0]].update(counts)
    fields=["draws","uniformWrites","uniformBytes","objectCpuMs","stageCpuMs"]
    whole=sum(passes.values(),Counter())
    rows={k:{n:round(v[n]/110,4) for n in fields} for k,v in [("total",whole),*passes.items()]}
    for f,g in zip(base["frames"][2:112],pilot["frames"][2:112]):
        for key in ("draws","uniformWrites","uniformBytes"):
            assert sum(v[key] for v in f["counts"].values())==sum(v[key] for v in g["counts"].values())
    shadow={}
    for i in range(3):
        seq=[f[f"shadow {i}"] for f in pilot["audit"]["shadowFrames"]]
        prior=set(x for f in seq[:45] for x in f)
        moving=[x for f in seq[45:112] for x in f]
        pairs=[SequenceMatcher(None,a,b,autojunk=False).get_matching_blocks() for a,b in zip(seq[2:111],seq[3:112])]
        shadow[i]={"openingSourceRanges":len(prior),"movingDraws":len(moving),
                   "openingSourceRangeHits":sum(x in prior for x in moving),
                   "wholeListsRepeated":sum(a==b for a,b in zip(seq[2:111],seq[3:112])),
                   "avgAdjacentSameOrderedDrawsInRunsOfFour":sum(m.size for p in pairs for m in p if m.size>=4)/len(pairs)}
    uniforms=json.loads((root/"docs/media/interactive-performance/b85f13d/ground/uniform-writes.json").read_text())
    render=uniforms["byGroup"]["render"]
    # The pinned UniformsGroup allocator rounds each group to whole 16-byte blocks.
    max_large=(render["identicalBytes"]-16*render["identicalWrites"])//(144-16)
    return {"steadyPoses":[2,111],"passesPerFrame":rows,"nonstationaryHoldout":[45,111],"shadow":shadow,
            "olderHeavy16Frames":{"sameRenderWritesPerFrame":render["identicalWrites"]/uniforms["frames"],
            "lowerBoundAtMost128Bytes":(render["identicalWrites"]-max_large)/uniforms["frames"]}}

if __name__=="__main__":
    print(json.dumps(summarize(Path(__file__).resolve().parents[2]),indent=2))
