"""Select a real donor template, retain the empty child's material assignments, hydrate only posed deltas."""

from pathlib import Path
import hashlib
import json
import mmap
import sys

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import deferred_mesh_blocks as reader

shell, world, recipe_path, out = map(Path, sys.argv[sys.argv.index("--") + 1 :])
recipe = json.loads(recipe_path.read_bytes())
case = next(p for p in recipe["pairs"] if p["child"] == "Coastal live oak: leaves.015")
template_name = case["parent"]
child_name = "__audit_1"
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(str(shell.resolve()), link=False) as (available, selected):
    selected.meshes = [child_name]
blank = bpy.data.meshes[child_name]
empty = [len(blank.vertices), len(blank.edges), len(blank.polygons), len(blank.loops)]
if any(empty):
    raise ValueError("Native loader did not return the explicit empty placeholder")
material_ptrs = [m.as_pointer() for m in blank.materials]
material_names = [m.name for m in blank.materials]
o = bpy.data.objects.new("deferred source test", blank)
bpy.context.scene.collection.objects.link(o)
with bpy.data.libraries.load(str(world.resolve()), link=False) as (available, selected):
    selected.meshes = [template_name]
template = bpy.data.meshes[template_name]
clone = template.copy()
# The tiny sample and template are in different native source files, so append can duplicate
# equivalent material datablocks. The derived full shell owns its material IDs in one file.
if len(clone.materials) != len(blank.materials):
    raise ValueError("Slot count changed")
for i, material in enumerate(blank.materials):
    clone.materials[i] = material
with (
    world.open("rb") as file,
    mmap.mmap(file.fileno(), 0, access=mmap.ACCESS_READ) as data,
):
    edits, records, owners, ids = reader.partition(data, {case["child"]})
    layers = records[case["child"]]["layers"]
    raw_bytes = 0
    for key in case["different"]:
        source_layer = layers[key]
        offset = source_layer["offset"]
        count = source_layer["size"]
        raw = data[offset : offset + count]
        if hashlib.sha256(raw).hexdigest() != case["expected"][key][1]:
            raise ValueError("Different posed source bytes for " + key)
        layer = clone.attributes[key]
        field, dtype = {
            "FLOAT_VECTOR": ("vector", "<f4"),
            "FLOAT_COLOR": ("color", "<f4"),
            "INT16_2D": ("value", "<i2"),
        }[layer.data_type]
        values = np.frombuffer(raw, dtype=dtype)
        try:
            layer.data.foreach_set(field, values)
        except TypeError:
            if dtype != "<i2":
                raise
            layer.data.foreach_set(field, values.astype("<i4"))
        raw_bytes += count
    original_texspace = records[case["child"]]["texspace"]
clone.update()
clone.use_auto_texspace = False
clone.texspace_location = original_texspace[:3]
clone.texspace_size = original_texspace[3:6]
clone.use_auto_texspace = bool(original_texspace[6] & 1)
if tuple(clone.texspace_location) != tuple(original_texspace[:3]) or tuple(
    clone.texspace_size
) != tuple(original_texspace[3:6]):
    raise ValueError(
        (
            "Generated texture coordinates changed",
            tuple(clone.texspace_location),
            tuple(clone.texspace_size),
            original_texspace,
        )
    )
blank.user_remap(clone)
if o.data != clone or material_ptrs != [m.as_pointer() for m in clone.materials]:
    raise ValueError("Material or object bindings changed")
bpy.data.meshes.remove(blank)
clone.name = child_name
actual = [len(clone.vertices), len(clone.edges), len(clone.polygons), len(clone.loops)]
if actual != case["dimensions"]:
    raise ValueError("Mesh geometry census changed")
bpy.data.libraries.write(str((out / "hydrated.blend").resolve()), {o}, compress=False)
(out / "native.json").write_text(
    json.dumps(
        dict(
            nativeBlender=bpy.app.version_string,
            empty=empty,
            hydrated=actual,
            sourceChild=case["child"],
            rawBytesFromOriginal=raw_bytes,
            changedLayers=case["different"],
            originalMaterialCount=len(material_names),
            testObjectRemapAndShellMaterialPointersPreserved=True,
            originalTextureSpacePreserved=True,
        ),
        indent=2,
    )
)
print("Native deferred hydration completed", empty, actual, raw_bytes, flush=True)
