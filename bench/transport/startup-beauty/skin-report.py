"""Replay the photographed-skin trial with source-registered geometry packing and native DXC."""
import gzip
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path
import sys

spec = spec_from_file_location("family", Path(__file__).with_name("terrain-report.py"))
family = module_from_spec(spec)
spec.loader.exec_module(family)


def report(root):
    nav = json.loads((root / "navigation.json").read_text(encoding="utf-8-sig"))
    if nav["study"] != "skin-prewarm":
        raise ValueError("Expected photographed-skin warm comparison")
    arms = []
    for case in ["warm-a", "warm-b"]:
        with gzip.open(root / case / "dawn.json.gz") as file:
            record = json.load(file)
        with gzip.open(root / case / "dawn-events.json.gz") as file:
            events = json.load(file)["traceEvents"]
        arm = family.summarize(record, events, "renderPipeline_Lee Perry-Smith photographic skin_", "bench-skin-")
        if len(arm["terrain"]) != 3 or not arm.get("windshieldPacking"):
            raise ValueError("Missing three registered skin pipelines or packing geometry yields")
        arms.append(arm)
        del events
    summary = family.compare(*arms)
    summary["exactSkinDirectDrawsMatch"] = summary.pop("exactGroundDirectDrawsMatch")
    summary["asyncRequestsFinishedBeforeFirstOrdinarySkinDemand"] = summary.pop("asyncRequestsFinishedBeforeFirstOrdinaryGroundDemand")
    summary["eachOrdinarySkinPipelineLostAllPreviouslyObservedDxc"] = summary.pop("eachOrdinaryGroundPipelineLostAllPreviouslyObservedDxc")
    del summary["nextFamilyDxcMsByDescriptor"]
    for arm in summary["arms"]:
        arm["skin"] = arm.pop("terrain")
        arm["earlyNativeSkinWorkers"] = arm.pop("earlyNativeTerrainWorkers")
        arm["unmatchedSkinNativeGroups"] = arm.pop("unmatchedGroundNativeGroups")
    summary["packingLimit"] = ("Overlap uses the union of DXC slices nested in the asynchronous skin workers. "
        "The ray builder's elapsed regions run from a geometry-yield callback to the next geometry-yield request. "
        "This samples the interior packing slices and does not measure exclusive JavaScript CPU consumption.")
    return summary


if __name__ == "__main__":
    print(json.dumps(report(Path(sys.argv[1])), indent=2))
