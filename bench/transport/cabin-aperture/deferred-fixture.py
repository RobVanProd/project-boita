"""Set up and independently score the frozen one-child native hydration test."""

import argparse
import hashlib
import importlib.util
import json
import mmap
from pathlib import Path
import struct

import deferred_mesh_blocks as blocks

file_spec = importlib.util.spec_from_file_location(
    "mesh_plan", Path(__file__).with_name("plan-shared-meshes.py")
)
plan = importlib.util.module_from_spec(file_spec)
file_spec.loader.exec_module(plan)

SOURCE_CHILD = "Coastal live oak: leaves.015"
TEST_MESH = "__audit_1"


def reference_case(recipe):
    return next(row for row in recipe["pairs"] if row["child"] == SOURCE_CHILD)


def inspect_mesh(raw, row):
    (mesh,) = plan.meshes(raw)
    name, slots, dims, schema, attrs = mesh
    if (
        name != TEST_MESH
        or list(dims) != row["dimensions"]
        or set(attrs) != set(row["expected"])
    ):
        raise ValueError(
            "The native specimen has different geometry or attribute schema"
        )
    if any(list(value) != row["expected"][key] for key, value in attrs.items()):
        raise ValueError("Native geometry bytes differ from the posed source")
    return slots, attrs


def prepare(world, recipe, precursor, out):
    if precursor.stat().st_size > 16 * 2**20:
        raise ValueError("Expected the bounded tiny oak geometry-only fixture")
    data = bytearray(precursor.read_bytes())
    inspect_mesh(data, reference_case(recipe))
    with (
        world.open("rb") as stream,
        mmap.mmap(stream.fileno(), 0, access=mmap.ACCESS_READ) as original,
    ):
        if hashlib.sha256(original).hexdigest() != recipe["sourceSHA256"]:
            raise ValueError("Unexpected world")
        _, records, _, _ = blocks.partition(original, {SOURCE_CHILD})
    source_bounds = records[SOURCE_CHILD]["texspace"]
    # The precursor validated geometry only. Install the independently indexed native source
    # texture-space record before turning this mesh into an empty loadable placeholder.
    before = None
    for group in blocks.groups(data):
        kind, _, start, _, _ = group[0]
        if kind == "ME":
            before = struct.unpack_from("<6fB", data, start + 1520)
            struct.pack_into("<6fB", data, start + 1520, *source_bounds)
    edits, selection, owner_counts, ids = blocks.partition(data, {TEST_MESH})
    empty = out / "registered-shell.blend"
    blocks.write_shell(data, edits, empty)
    with (
        empty.open("rb") as small,
        mmap.mmap(small.fileno(), 0, access=mmap.ACCESS_READ) as mapped,
    ):
        recovered = blocks.verify_small(
            data, mapped, edits, selection, owner_counts, ids
        )
        shell_hash = hashlib.sha256(mapped).hexdigest()
    return {
        "sourceSHA256": recipe["sourceSHA256"],
        "sourceMesh": SOURCE_CHILD,
        "inputMesh": TEST_MESH,
        "sourceMeshFileBytes": len(data),
        "shellBytes": empty.stat().st_size,
        "storedPrecursorBounds": before,
        "storedOriginalBounds": source_bounds,
        "restoredSourceFixtureSHA256": recovered,
        "shellSHA256": shell_hash,
    }


def verify(out, recipe):
    with (
        (out / "hydrated.blend").open("rb") as f,
        mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as data,
    ):
        slots, attrs = inspect_mesh(data, reference_case(recipe))
        owners = plan.native_object_owners(data)
        _, records, _, _ = blocks.partition(data, {TEST_MESH})
    prep = json.loads((out / "prepare.json").read_bytes())
    native = json.loads((out / "native.json").read_bytes())
    # Saving can clear the cache-evaluated flag. The stored transform and auto selection must agree.
    actual = records[TEST_MESH]["texspace"]
    expected = prep["storedOriginalBounds"]
    if actual[:6] != tuple(expected[:6]) or actual[6] & 1 != expected[6] & 1:
        raise ValueError("Stored texture transform differs")
    if len(slots) != native["originalMaterialCount"] or owners.get(TEST_MESH) != [
        {"name": "deferred source test", "parented": False}
    ]:
        raise ValueError(
            "Expected the bound standalone test object and original material-slot count"
        )
    return {
        "matchedSerializedGeometryLayers": len(attrs),
        "allSHA256AndLengthsEqual": True,
        "serializedObjectCount": len(owners[TEST_MESH]),
        "serializedMaterialSlots": len(slots),
        "geometryBytes": sum(v[0] for v in attrs.values()),
        "sameStoredTextureTransformAndSelection": True,
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("mode", choices=["prepare", "verify"])
    p.add_argument("recipe", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("--world", type=Path)
    p.add_argument("--precursor", type=Path)
    a = p.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    config = json.loads(a.recipe.read_bytes())
    result = (
        prepare(a.world, config, a.precursor, a.out)
        if a.mode == "prepare"
        else verify(a.out, config)
    )
    (a.out / (a.mode + ".json")).write_text(json.dumps(result, indent=2) + "\n")
    print(result)
