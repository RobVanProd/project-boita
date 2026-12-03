"""Build a pose-preserving native mesh-copy plan directly from the registered file."""

from collections import Counter, defaultdict
import hashlib
import importlib.util
import json
import mmap
from pathlib import Path
import struct
import sys


SOURCE = Path(__file__).with_name("blend-footprint.py")
module = importlib.util.spec_from_file_location("footprint", SOURCE)
census = importlib.util.module_from_spec(module)
module.loader.exec_module(census)
VARIABLE = {
    "position",
    "custom_normal",
    "Color",
    "UV",
    "Baked",
    "ThreeTangent",
    "ThreeHandedness",
}


def checksum(mapping, offset, size):
    return hashlib.sha256(memoryview(mapping)[offset : offset + size]).hexdigest()


def meshes(mapping):
    if mapping[:17] != b"BLENDER17-01v0502":
        raise ValueError("Expected Blender 5.2")
    offset = 17
    owners = []
    while offset + 32 <= len(mapping):
        code, sdna, old, size, count = census.HEADER.unpack_from(mapping, offset)
        start = offset + 32
        is_data = code.rstrip(b"\0") == b"DATA"
        if not is_data:
            owners.append((code.rstrip(b"\0"), start, {}))
        owners[-1][2][old] = (start, size, sdna, count)
        offset = start + size
    if offset != len(mapping):
        raise ValueError("Unaccounted bytes")
    for kind, start, local in owners:
        if kind != b"ME":
            continue
        name = mapping[start + 42 : start + 298].split(b"\0", 1)[0].decode()
        animation, shape_keys, material_ptr = struct.unpack_from(
            "<3Q", mapping, start + 408
        )
        if animation or shape_keys:
            continue
        material_slots = ()
        if material_ptr:
            ptr, size, _, _ = local[material_ptr]
            material_slots = struct.unpack_from("<" + "Q" * (size // 8), mapping, ptr)
        dimensions = struct.unpack_from("<4i", mapping, start + 432)
        offsets_ptr, array_ptr, number = struct.unpack_from(
            "<QQi", mapping, start + 448
        )
        meta = []
        data = {}
        if offsets_ptr:
            begin, size, _, _ = local[offsets_ptr]
            data["face_offsets"] = (size, checksum(mapping, begin, size))
        for i in range(number):
            attr_start = local[array_ptr][0] + 24 * i
            attr_name, typ, domain, storage, ptr = struct.unpack_from(
                "<Qhbb4xQ", mapping, attr_start
            )
            pos, size, _, _ = local[attr_name]
            attr = mapping[pos : pos + size].split(b"\0", 1)[0].decode()
            meta.append((attr, typ, domain, storage))
            (value,) = struct.unpack_from("<Q", mapping, local[ptr][0])
            if value:
                begin, size, _, _ = local[value]
                data[attr] = (size, checksum(mapping, begin, size))
        yield name, tuple(material_slots), dimensions, tuple(meta), data


def native_object_owners(mapping):
    """Read original Mesh IDs and the Object.data bindings of this pinned Blender layout."""
    offset = 17
    mesh_names = {}
    objects = []
    while offset + 32 <= len(mapping):
        kind, _, address, size, _ = census.HEADER.unpack_from(mapping, offset)
        start = offset + 32
        kind = kind.rstrip(b"\0")
        if kind in (b"ME", b"OB"):
            name = mapping[start + 42 : start + 298].split(b"\0", 1)[0].decode()
            if kind == b"ME":
                mesh_names[address] = name
            else:
                (data,) = struct.unpack_from("<Q", mapping, start + 560)
                (parent,) = struct.unpack_from("<Q", mapping, start + 496)
                objects.append((name, data, bool(parent)))
        offset = start + size
    by_mesh = defaultdict(list)
    for name, data, parented in objects:
        if data in mesh_names:
            by_mesh[mesh_names[data]].append({"name": name, "parented": parented})
    return by_mesh


def make_plan(scene):
    classes = defaultdict(list)
    with (
        scene.open("rb") as stream,
        mmap.mmap(stream.fileno(), 0, access=mmap.ACCESS_READ) as mapped,
    ):
        actual_hash = hashlib.sha256(mapped).hexdigest()
        if actual_hash != census.EXPECTED:
            raise ValueError("Different frozen street source")
        owners = native_object_owners(mapped)
        for name, materials, dims, metadata, attrs in meshes(mapped):
            fixed = tuple(
                sorted(
                    (name, value)
                    for name, value in attrs.items()
                    if name not in VARIABLE
                )
            )
            key = (materials, dims, metadata, fixed)
            classes[key].append((name, attrs))
    plan = []
    totals = Counter()
    for (materials, dims, metadata, fixed), group in classes.items():
        if len(group) < 2:
            continue
        # A maximum-weight spanning tree maximizes bytes inherited in native copies.
        seen = {0}
        remaining = set(range(1, len(group)))
        while remaining:

            def inherit(pair):
                donor, target = pair
                return sum(
                    v[0]
                    for attr, v in group[target][1].items()
                    if group[donor][1].get(attr) == v
                )

            candidates = [(p, c) for p in sorted(seen) for c in sorted(remaining)]
            parent, child = max(candidates, key=inherit)
            old_name, old = group[parent]
            new_name, new = group[child]
            same = sorted(k for k, v in new.items() if old.get(k) == v)
            different = sorted(set(new) - set(same))
            assert set(different) <= VARIABLE
            totals.update({a: new[a][0] for a in same})
            plan.append(
                dict(
                    parent=old_name,
                    child=new_name,
                    dimensions=dims,
                    different=different,
                    expected={a: new[a] for a in new},
                    nativeSharedBytes=inherit((parent, child)),
                )
            )
            seen.add(child)
            remaining.remove(child)
    return dict(
        sourceSHA256=actual_hash,
        classes=sum(len(g) > 1 for g in classes.values()),
        sharedByLayer=totals,
        plannedSharedBytes=sum(totals.values()),
        objectsByMesh={
            name: owners[name] for r in plan for name in (r["parent"], r["child"])
        },
        pairs=plan,
    )


if __name__ == "__main__":
    scene, out = map(Path, sys.argv[1:])
    result = make_plan(scene)
    out.write_text(json.dumps(result, separators=(",", ":")))
    print(
        result["classes"],
        len(result["pairs"]),
        round(result["plannedSharedBytes"] / 2**20, 2),
        Counter(tuple(pair["different"]) for pair in result["pairs"]),
    )
