"""Verify the released driver's two skinned road donors and isolated reflected hand."""
import argparse
import gzip
import json
from pathlib import Path
import numpy as np

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("control", type=Path)
parser.add_argument("candidate", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
a,b = [json.loads((root/"manifest.json").read_text()) for root in (args.control,args.candidate)]
assert a["driverRecords"] == b["driverRecords"]
samples = b["skinSamples"]
assert all(len(p["rows"]) == 2 for p in samples)
arms = []
for i in range(2):
    observed = [p["rows"][i] for p in samples if p["rows"][i]["drawn"]]
    assert len(observed) >= 8
    assert all(row["sharedSkeleton"] and row["sameGeometry"] and not row["bundled"] and row["donorType"] == "SkinnedMesh" for row in observed)
    residual = max(row["maxDistanceM"] for row in observed)
    deformation = max(row["maxBindPoseOffsetM"] for row in observed)
    assert residual < .0001 and deformation > .0001
    arms.append(dict(arm=i,poses=len(observed),verticesPerPose=len(observed[0]["points"]),maxPositionErrorM=residual,maxOffsetFromBindPoseM=deformation))

rows=[]
for shot in b["driverRecords"]:
    name = shot["label"]
    def load(root, kind):
        data = gzip.decompress((root/(name+"."+kind+".rgba16f.gz")).read_bytes())
        return np.frombuffer(data,"<f2").reshape(shot["height"],shot["width"],4).astype("f4")
    ca,cb = [load(root,"radiance") for root in (args.control,args.candidate)]
    ha,hb = [load(root,"hit") for root in (args.control,args.candidate)]
    ma,mb = ca[:,:,3]>.001, cb[:,:,3]>.001
    assert ma.sum()>16 and mb.sum()>16
    shared=ma&mb
    delta=np.linalg.norm(ha[shared,:3]/ca[shared,3:4] - hb[shared,:3]/cb[shared,3:4],axis=1)
    rows.append(dict(pose=name,coverageBefore=int(ma.sum()),coverageAfter=int(mb.sum()),silhouetteChangedPixels=int((ma!=mb).sum()),sharedHitShiftAbove2cm=int((delta>.02).sum()),maximumSharedShiftM=float(delta.max(initial=0))))
assert any(row["pose"]=="driver-isolated" and row["silhouetteChangedPixels"]+row["sharedHitShiftAbove2cm"]>0 for row in rows)
args.output.parent.mkdir(parents=True,exist_ok=True)
args.output.write_text(json.dumps(dict(control=a["moduleSha"],candidate=b["moduleSha"],arms=arms,poses=rows),indent=2)+"\n")
print(arms,rows)
