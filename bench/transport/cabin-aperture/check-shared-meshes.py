"""Run inside background Blender. Exercise each observed copy-on-write edit on genuine source meshes."""

import bpy
from collections import defaultdict
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shared_meshes import store_layer


world, plan_file, output = map(Path, sys.argv[sys.argv.index("--") + 1 :])
output.mkdir(exist_ok=True)
plan = json.loads(plan_file.read_bytes())
by_changes = defaultdict(list)
for p in plan["pairs"]:
    by_changes[tuple(p["different"])].append(p)
small = [
    min(items, key=lambda r: sum(layer[0] for layer in r["expected"].values()))
    for items in by_changes.values()
]
required = {r[key] for r in small for key in ("parent", "child")}
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(str(world.resolve()), link=False) as (available, selected):
    if not required <= set(available.meshes):
        raise ValueError("Missing registered source meshes")
    selected.meshes = sorted(required)


report = []
for case in small:
    original = bpy.data.meshes[case["child"]]
    template = bpy.data.meshes[case["parent"]]
    slots = [m.name_full if m else None for m in original.materials]
    if slots != [m.name_full if m else None for m in template.materials]:
        raise ValueError("Different donor materials")
    clone = template.copy()
    clone.name = "__audit_" + str(len(report))
    for key in case["different"]:
        store_layer(original, clone, key)
    clone.update()
    record = {
        "source": case["child"],
        "clone": clone.name,
        "changed": case["different"],
        "materialSlots": slots,
        "dimensions": [
            len(clone.vertices),
            len(clone.edges),
            len(clone.polygons),
            len(clone.loops),
        ],
        "privateCloneBlend": str((output / (str(len(report)) + ".blend")).resolve()),
    }
    if record["dimensions"] != case["dimensions"]:
        raise ValueError("Unexpected clone geometry")
    bpy.data.libraries.write(record["privateCloneBlend"], {clone}, compress=False)
    report.append(record)
    print("Serialized exact-mesh trial", len(report), case["different"], flush=True)
(output / "repro.json").write_text(
    json.dumps({"blender": bpy.app.version_string, "records": report}, indent=2)
)
