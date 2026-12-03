"""Independently decode saved native clones and compare every layer with the registered source."""

import importlib.util
import json
import mmap
from pathlib import Path
import sys

here = Path(__file__).resolve().parent
module = importlib.util.spec_from_file_location(
    "shared_mesh", here / "plan-shared-meshes.py"
)
shared = importlib.util.module_from_spec(module)
module.loader.exec_module(shared)

plan, test = map(Path, sys.argv[1:])
source = json.loads(plan.read_text())
by_name = {row["child"]: row for row in source["pairs"]}
report = []
for record in json.loads((test / "repro.json").read_text())["records"]:
    with (
        Path(record["privateCloneBlend"]).open("rb") as f,
        mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as binary,
    ):
        (clone,) = shared.meshes(binary)
    name, slots, dims, schema, attrs = clone
    expected = by_name[record["source"]]
    diff = sorted(
        key
        for key in set(attrs) | set(expected["expected"])
        if list(attrs.get(key, ())) != expected["expected"].get(key)
    )
    report.append(
        {
            "case": record["changed"],
            "serializedLayerCount": len(attrs),
            "differentVsSource": diff,
            "meshIdentity": name == record["clone"],
            "sameDimensions": list(dims) == expected["dimensions"],
            "materialSlotCount": len(slots),
            "sameMaterialSlotCount": len(slots) == len(record["materialSlots"]),
        }
    )
print(json.dumps(report, indent=2))
(test / "verification.json").write_text(json.dumps(report, indent=2))
if any(
    r["differentVsSource"]
    or not all(
        r[k] for k in ("meshIdentity", "sameDimensions", "sameMaterialSlotCount")
    )
    for r in report
):
    raise SystemExit(
        "At least one reconstructed mesh differs from the frozen geometry."
    )
