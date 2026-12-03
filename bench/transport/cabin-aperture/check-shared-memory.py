"""Run inside one-thread Blender. Measure retained native sharing on registered source mesh clones."""

from collections import defaultdict
import ctypes
from ctypes import wintypes
import json
from pathlib import Path
import sys

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from shared_meshes import install, store_layer

world, plan_file, output = map(Path, sys.argv[sys.argv.index("--") + 1 :])
output.mkdir(exist_ok=True)


class ProcessMemory(ctypes.Structure):
    _fields_ = [("cb", wintypes.DWORD), ("faults", wintypes.DWORD)] + [
        (key, ctypes.c_size_t)
        for key in (
            "peakWorking",
            "working",
            "peakPaged",
            "paged",
            "peakNonPaged",
            "nonPaged",
            "pageFile",
            "peakPageFile",
            "private",
        )
    ]


def allocated():
    mem = ProcessMemory()
    mem.cb = ctypes.sizeof(mem)
    handle = ctypes.windll.kernel32.GetCurrentProcess()
    if not ctypes.windll.psapi.GetProcessMemoryInfo(
        wintypes.HANDLE(handle), ctypes.byref(mem), mem.cb
    ):
        raise ctypes.WinError()
    return mem.private


source = json.loads(plan_file.read_bytes())
classes = defaultdict(list)
for pair in source["pairs"]:
    classes[tuple(pair["different"])].append(pair)
cases = [
    min(items, key=lambda r: sum(layer[0] for layer in r["expected"].values()))
    for items in classes.values()
]
required = {r[k] for r in cases for k in ("parent", "child")}
objects = {
    name: [
        record["name"]
        for record in source["objectsByMesh"][name]
        if not record["parented"]
    ]
    for name in required
}
if any(not names for names in objects.values()):
    raise ValueError("Missing original parentless object for a native proof mesh")
bpy.ops.wm.read_factory_settings(use_empty=True)
names = sorted({name for names in objects.values() for name in names})
with bpy.data.libraries.load(str(world.resolve()), link=False) as (available, selected):
    if not set(names) <= set(available.objects):
        raise ValueError("Missing registered object")
    selected.objects = list(names)
for obj in selected.objects:
    bpy.context.scene.collection.objects.link(obj)
bpy.context.view_layer.update()
mini = {
    **source,
    "pairs": cases,
    "plannedSharedBytes": sum(p["nativeSharedBytes"] for p in cases),
}
registered = output / "six-case-plan.json"
registered.write_text(json.dumps(mini))
binding_error = None
try:
    receipt = install(bpy, bpy.context.scene, registered, source["sourceSHA256"])
    (output / "object-transforms.json").write_text(json.dumps(receipt))
except ValueError as exc:
    binding_error = str(exc)
    (output / "binding-error.json").write_text(json.dumps({"reason": binding_error}))
case = next(c for c in cases if "Color" in c["different"])
template = bpy.data.meshes[case["parent"]]
source_mesh = bpy.data.meshes[case["child"]]
clones = []
baseline = allocated()
for i in range(12):
    clone = template.copy()
    for key in case["different"]:
        store_layer(source_mesh, clone, key)
    clone.update()
    o = bpy.data.objects.new("COW memory control " + str(i), clone)
    bpy.context.scene.collection.objects.link(o)
    clones.append(clone)
after_copies = allocated()
# Reading these RNA arrays takes mutable access in this Blender implementation. It intentionally
# forces the control to materialize unchanged layers, while storing exactly the same values.
inherit = [
    k for k in case["expected"] if k not in case["different"] and k != "face_offsets"
]
for clone in clones:
    for key in inherit:
        layer = clone.attributes.get(key)
        if layer is None:
            raise ValueError("Missing registered shared layer " + key)
        if len(layer.data):
            value = layer.data[0]
after_materialized = allocated()
result = {
    "blender": bpy.app.version_string,
    "ordinaryPrivateBytes": baseline,
    "sharedCopiesPrivateBytes": after_copies,
    "materializedCopiesPrivateBytes": after_materialized,
    "observedDifferenceBytes": after_materialized - after_copies,
    "sameGeometryCopies": len(clones),
    "testedDimensions": case["dimensions"],
    "inheritedLayersTouched": inherit,
    "upperBoundForTouchedBytes": len(clones)
    * sum(case["expected"][a][0] for a in inherit),
}
(output / "memory-comparison.json").write_text(json.dumps(result, indent=2))
print(result, flush=True)
if binding_error:
    raise ValueError(binding_error)
