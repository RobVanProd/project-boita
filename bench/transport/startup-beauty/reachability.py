"""Join archived family-level direct bindings to the independent native compilation census."""
import gzip
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[3] / "docs/media/startup-beauty"
with gzip.open(root / "c404f3f/trace.json.gz", "rt") as file:
    gpu = json.load(file)
pair = json.loads((root / "f54c17e-cache/cache-pair.json").read_text())
targets = ["output", "normal", "velocity", "transport"]
scene = [p for p in gpu["trace"]["passes"] if [t["texture"] for t in p.get("colors", [])] == targets]
names = {name.removeprefix("vertex_") for p in scene for name in p["pipelines"] if name.startswith("vertex_")}
terrain = "photographic-turf-soil-and-shore"
result = {"passRecording": gpu["release"], "targets": targets, "passes": [p["id"] for p in scene],
          "namedBoundFamilies": len(names), "terrainBindings": sum(p["pipelines"].get("vertex_"+terrain, 0) for p in scene)}
for key in ["launchA", "launchB"]:
    launch = pair[key]
    groups = {"matchedNamedFamilies": [], "shadows": [], "terrain": [], "noNativeStage": []}
    for row in launch["perPipeline"]:
        family = re.sub(r"_\d+$", "", row["label"].removeprefix("renderPipeline_"))
        if family in names: groups["matchedNamedFamilies"].append(row)
        if family == "ShadowMaterial": groups["shadows"].append(row)
        if family == terrain: groups["terrain"].append(row)
        if not row["stageOutcomes"]: groups["noNativeStage"].append(row)
    result[key] = {"source": launch["release"], "entry": launch["entry"], "totalDxcMs": launch["fullDxcMs"],
                   "groups": {name: {"requests": len(rows), "distinctDescriptors": len({r["descriptor"] for r in rows}),
                                    "dxcMs": round(sum(r["dxcMs"] for r in rows), 3)} for name, rows in groups.items()},
                   "terrainDescriptors": groups["terrain"]}
print(json.dumps(result, indent=2))
