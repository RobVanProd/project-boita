"""Build and audit the private full-street shell and its ordered native hydration recipe."""

import argparse
from collections import Counter
import gzip
import hashlib
import importlib.util
import json
import mmap
import os
from pathlib import Path
import re
import struct

import deferred_mesh_blocks as blocks

spec = importlib.util.spec_from_file_location(
    "footprint", Path(__file__).with_name("blend-footprint.py")
)
footprint = importlib.util.module_from_spec(spec)
spec.loader.exec_module(footprint)
CHUNK = 4 * 1024 * 1024
OWNER_COUNTS = {"OB": 909, "ME": 753, "MA": 360, "IM": 290, "SC": 1, "WO": 1}
ID_KIND = {"OB", "ME", "MA", "IM", "SC", "WO", "CA", "LA", "WM", "WS", "SN"}
STRIDES = {0: 1, 2: 4, 3: 4, 4: 8, 5: 4, 6: 8, 7: 12, 10: 16}
EDITABLE = {
    "position": (7, 0),
    "custom_normal": (2, 3),
    "UV": (6, 3),
    "Baked": (6, 3),
    "ThreeTangent": (7, 0),
    "ThreeHandedness": (5, 0),
    "Color": (10, 0),
}
DNA_FIELDS = {
    "ID": {"name[258]": 40, "*properties": 344},
    "Object": {
        "*parent": 496,
        "*data": 560,
        "**mat": 720,
        "*matbits": 728,
        "totcol": 736,
    },
    "Image": {"name[1024]": 416, "*packedfile": 1504, "packedfiles": 1512},
    "Mesh": {
        "*adt": 408,
        "*key": 416,
        "**mat": 424,
        "totvert": 432,
        "totedge": 436,
        "totpoly": 440,
        "totloop": 444,
        "*poly_offset_indices": 448,
        "attribute_storage": 456,
        "*texcomesh": 1512,
        "loc[3]": 1520,
        "size[3]": 1532,
        "texflag": 1544,
        "face_sets_color_seed": 1560,
        "*active_color_attribute": 1568,
        "*default_color_attribute": 1576,
        "*active_uv_map_attribute": 1584,
        "*default_uv_map_attribute": 1592,
        "*stencil_uv_map_attribute": 1600,
        "*clone_uv_map_attribute": 1608,
        "totcol": 1618,
    },
    "Attribute": {
        "*name": 0,
        "data_type": 8,
        "domain": 10,
        "storage_type": 11,
        "*data": 16,
    },
    "AttributeArray": {"*data": 0, "size": 16, "is_single": 24},
    "AttributeSingle": {"*data": 0},
    "AttributeStorage": {"*dna_attributes": 0, "dna_attributes_num": 8, "*runtime": 16},
}


def write_json(path, data):
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def utf8(data, start, count):
    raw = data[start : start + count]
    if b"\0" not in raw:
        raise ValueError("Unterminated native string")
    return raw.split(b"\0", 1)[0].decode("utf-8")


def u64(data, start):
    return struct.unpack_from("<Q", data, start)[0]


def bounded(feed, data, start, end):
    if start < 0 or end < start or end > len(data):
        raise ValueError("Read outside source")
    for pos in range(start, end, CHUNK):
        feed(memoryview(data)[pos : min(pos + CHUNK, end)])


def digest_range(data, start, size):
    h = hashlib.sha256()
    bounded(h.update, data, start, start + size)
    return h.hexdigest()


def file_hash(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def schema(data):
    group = next(g for g in blocks.groups(data) if g[0][0] == "DNA1")
    _, _, offset, size, _ = group[0]
    sizes, structures = footprint.dna(data[offset : offset + size])
    fields = dict(structures)
    for name, required in DNA_FIELDS.items():
        pos = 0
        offsets = {}
        for typ, key in fields[name]:
            offsets[key] = pos
            count = 1
            for n in re.findall(r"\[(\d+)\]", key):
                count *= int(n)
            pos += count * (8 if "*" in key else sizes[typ])
        if pos != sizes[name] or any(offsets.get(k) != v for k, v in required.items()):
            raise ValueError("Unrecognized native layout " + name)
    return [name for name, _ in structures], digest_range(data, offset, size)


def object_geometry(data, group):
    # Include every serialized Object-owned byte, including override materials and parent data.
    start = group[0][2] - blocks.HEADER.size
    end = group[-1][2] + group[-1][3]
    return digest_range(data, start, end - start)


def slot_ids(data, group):
    p = group[0][2]
    count = struct.unpack_from("<h", data, p + 1618)[0]
    ptr = u64(data, p + 424)
    if count < 0 or bool(ptr) != bool(count):
        raise ValueError("Invalid material slot table")
    if not ptr:
        return []
    matches = [row for row in group[1:] if row[1] == ptr]
    if len(matches) != 1 or matches[0][3] != 8 * count:
        raise ValueError("Unresolved material slot table")
    return list(struct.unpack_from("<" + "Q" * count, data, matches[0][2]))


def validate_layers(data, group, types):
    p = group[0][2]
    local = {b[1]: b for b in group[1:]}
    if len(local) != len(group) - 1:
        raise ValueError("Colliding addresses within one native Mesh")
    if any(u64(data, p + off) for off in (344, 352, 408, 416, 472, 1512)):
        raise ValueError(
            "Unsupported mesh metadata, animation or texture coordinate source"
        )
    dims = struct.unpack_from("<4i", data, p + 432)
    attr, count = struct.unpack_from("<Qi", data, p + 456)
    layout = local[attr]

    def native_type(row):
        return types[blocks.HEADER.unpack_from(data, row[2] - 32)[1]]

    if (
        native_type(layout) != "Attribute"
        or layout[3] != count * 24
        or layout[4] != count
    ):
        raise ValueError("Invalid attribute definitions")
    names = set()
    for i in range(count):
        name, typ, domain, kind, store = struct.unpack_from(
            "<Qhbb4xQ", data, layout[2] + 24 * i
        )
        name = utf8(data, local[name][2], local[name][3])
        storage = local[store]
        if (
            name in names
            or typ not in STRIDES
            or domain not in range(4)
            or kind not in (0, 1)
        ):
            raise ValueError("Duplicate or unsupported source layer " + name)
        names.add(name)
        expected = 1 if kind == 1 else dims[domain]
        if native_type(storage) != (
            "AttributeSingle" if kind == 1 else "AttributeArray"
        ):
            raise ValueError("Mismatched native storage")
        if kind == 0 and struct.unpack_from("<qB", data, storage[2] + 16) != (
            expected,
            0,
        ):
            raise ValueError("Mismatched array extent " + name)
        raw = local[u64(data, storage[2])]
        if raw[3] != expected * STRIDES[typ] or raw[4] != 1:
            raise ValueError("Unexpected native layer byte count " + name)
    face = local[u64(data, p + 448)]
    if face[3] != (dims[2] + 1) * 4:
        raise ValueError("Invalid face-offset table")
    record, omit = blocks.ranges_for_mesh(data, group)
    omitted = {start for start, _ in omit}
    removed = {b[1] for b in group[1:] if b[2] - 32 in omitted}
    # Any remaining serialized Mesh pointer to removed local storage is a failed dependency.
    virtual = bytearray(data[p : p + 1960])
    virtual[432:468] = bytes(36)
    if any(u64(virtual, i) in removed for i in range(0, 1960 - 7, 8)):
        raise ValueError("A retained mesh field still points into deferred geometry")
    slot = u64(data, p + 424)
    strings = {u64(data, p + off) for off in range(1568, 1609, 8)} - {0}
    for b in group[1:]:
        if b[1] in removed or b[1] == slot:
            continue
        if b[1] not in strings:
            raise ValueError("Unclassified surviving local Mesh data")
        utf8(data, b[2], b[3])
    record["activeChannels"] = [
        utf8(data, local[val][2], local[val][3]) if val else None
        for val in [u64(data, p + off) for off in range(1568, 1609, 8)]
    ]
    if record["texspace"][6] != 3:
        raise ValueError(
            "Full shell requires registered evaluated automatic texture coordinates"
        )
    # Compare all Mesh fields after the ID. Registered separately are pointer-backed arrays,
    # material slots, generated texture bounds, named layer selection, and the sculpt display seed.
    header = bytearray(data[p : p + 1960])
    record["sculptDisplaySeed"] = struct.unpack_from("<i", header, 1560)[0]
    for a, b in (
        (0, 408),
        (424, 432),
        (448, 464),
        (1520, 1545),
        (1560, 1564),
        (1568, 1616),
    ):
        header[a:b] = bytes(b - a)
    record["canonicalMeshHeaderSHA256"] = hashlib.sha256(header).hexdigest()
    return record


def inventory(data, selected, types):
    ids = {}
    id_names = set()
    counts = Counter()
    mesh_materials = {}
    objects = {}
    images = {}
    records = {}
    object_hashes = {}
    for g in blocks.groups(data):
        kind, addr, p, size, _ = g[0]
        counts[kind] += 1
        if kind not in ID_KIND:
            continue
        expected_prefix = (
            b"SR" if kind == "SN" else kind.encode()
        )  # Native Screen blocks use the historical SN file code.
        if data[p + 40 : p + 42] != expected_prefix:
            raise ValueError("Native ID prefix mismatch " + kind)
        name = utf8(data, p + 42, 256)
        if addr in ids or (kind, name) in id_names:
            raise ValueError("Colliding datablock ID or name")
        ids[addr] = (kind, name)
        id_names.add((kind, name))
        if kind == "ME":
            mesh_materials[name] = slot_ids(data, g)
            if name in selected:
                records[name] = validate_layers(data, g, types)
        elif kind == "OB":
            objects[name] = (u64(data, p + 560), u64(data, p + 496))
            object_hashes[name] = object_geometry(data, g)
        elif kind == "IM":
            if any(u64(data, p + off) for off in (1504, 1512, 1520)):
                raise ValueError("Unexpected packed image")
            images[name] = (p + 416, utf8(data, p + 416, 1024))
    if any(counts[k] != n for k, n in OWNER_COUNTS.items()):
        raise ValueError("Frozen street ID count changed")
    materials = {}
    for name, refs in mesh_materials.items():
        slots = []
        for address in refs:
            if address and ids.get(address, (None, None))[0] != "MA":
                raise ValueError("Unresolved native material slot " + name)
            slots.append(ids[address][1] if address else None)
        materials[name] = slots
    bindings = {
        name: (ids[raw] if raw else None, ids[parent] if parent else None)
        for name, (raw, parent) in objects.items()
    }
    if any(parent and parent[0] != "OB" for _, parent in bindings.values()):
        raise ValueError("Invalid native parent")
    return ids, dict(counts), materials, bindings, images, records, object_hashes


def recipe_records(data, pairs, materials, bindings, records):
    targets = {p["child"] for p in pairs}
    restored = set()
    result = []
    if len(targets) != len(pairs):
        raise ValueError("Repeated child in hydration recipe")
    for pair in pairs:
        parent, child = pair["parent"], pair["child"]
        if parent == child or (parent in targets and parent not in restored):
            raise ValueError("Template has not been hydrated: " + parent)
        record = records[child]
        base = records[parent]
        if (
            materials[parent] != materials[child]
            or base["activeChannels"] != record["activeChannels"]
        ):
            raise ValueError("Different material or attribute selection: " + child)
        if base["canonicalMeshHeaderSHA256"] != record["canonicalMeshHeaderSHA256"]:
            raise ValueError("Unclassified native Mesh metadata differs: " + child)
        if (
            list(record["geometry"]) != pair["dimensions"]
            or base["geometry"] != record["geometry"]
            or set(base["layers"]) != set(record["layers"])
            or set(record["layers"]) != set(pair["expected"])
        ):
            raise ValueError("Template structure mismatch")
        changed = {}
        same = {}
        for key, layer in record["layers"].items():
            source_size, target_hash = pair["expected"][key]
            other = base["layers"][key]
            if {k: v for k, v in layer.items() if k != "offset"} != {
                k: v for k, v in other.items() if k != "offset"
            } or source_size != layer["size"]:
                raise ValueError("Template schema mismatch: " + key)
            actual = digest_range(data, layer["offset"], source_size)
            if actual != target_hash:
                raise ValueError("Unmatched registered source checksum: " + key)
            if actual == digest_range(data, other["offset"], other["size"]):
                same[key] = target_hash
            elif (
                EDITABLE.get(key) != (layer["type"], layer["domain"])
                or layer["storage"] != 0
            ):
                raise ValueError("Unsupported distinct attribute " + key)
            else:
                changed[key] = {**layer, "sha256": actual}
        if set(changed) != set(pair["different"]):
            raise ValueError("Changed layer list differs: " + child)
        owners = sorted(
            name for name, (geom, _) in bindings.items() if geom == ("ME", child)
        )
        if not owners:
            raise ValueError("No native scene object owns this registered child")
        result.append(
            {
                "template": parent,
                "child": child,
                "nativeMeshID": record["meshID"],
                "objectNames": owners,
                "materialNames": materials[child],
                "dimensions": record["geometry"],
                "texspace": record["texspace"],
                "activeChannels": record["activeChannels"],
                "canonicalMeshHeaderSHA256": record["canonicalMeshHeaderSHA256"],
                "originalSculptDisplaySeed": record["sculptDisplaySeed"],
                "templateSculptDisplaySeed": base["sculptDisplaySeed"],
                "changed": changed,
                "sharedHashes": same,
            }
        )
        restored.add(child)
    return result


def read_images(source, images):
    assets = []
    edits = []
    seen = {}
    for name, (pos, path) in images.items():
        if not path:
            continue
        if not path.startswith("//"):
            raise ValueError("Unregistered image path " + name)
        resolved = (source.parent / path[2:]).resolve(strict=True)
        text = str(resolved).encode("utf-8")
        if len(text) >= 1024:
            raise ValueError("Absolute filename exceeds DNA Image filepath")
        if resolved not in seen:
            seen[resolved] = file_hash(resolved)
        assets.append(
            {
                "image": name,
                "sourcePath": path,
                "resolvedPath": str(resolved),
                "sha256": seen[resolved],
            }
        )
        edits.append((pos, pos + 1024, text.ljust(1024, b"\0")))
    if len(assets) != 288:
        raise ValueError("Expected 288 external images")
    return assets, edits


def lighting_sidecars(source, images, world_hash):
    folder = source.parent
    registered = json.loads((folder / "world.json").read_bytes())
    if registered["blendSHA256"] != world_hash:
        raise ValueError("Lighting sidecars belong to another frozen world")
    generated = json.loads((folder / "generated.json").read_bytes())
    if {row["name"] for row in generated["images"]} != {
        name for name, (_, p) in images.items() if not p
    }:
        raise ValueError("Missing generated source image")
    result = []
    for row in generated["images"]:
        path = (folder / row["filename"]).resolve(strict=True)
        if path.parent != folder:
            raise ValueError("Unregistered sidecar directory")
        h = hashlib.sha256()
        count = 0
        with gzip.open(path, "rb") as gz:
            while block := gz.read(CHUNK):
                count += len(block)
                h.update(block)
        if (
            h.hexdigest() != row["sha256"]
            or count != 16 * row["size"][0] * row["size"][1]
        ):
            raise ValueError("Generated pixel field differs")
        result.append(
            {
                **row,
                "resolvedPath": str(path),
                "compressedSHA256": file_hash(path),
                "decodedBytes": count,
            }
        )
    return {
        "source": generated["source"],
        "worldJSONSHA256": file_hash(folder / "world.json"),
        "generatedJSONSHA256": file_hash(folder / "generated.json"),
        "images": result,
    }


def write_checked(source, recipe, out):
    source = source.resolve(strict=True)
    recipe_bytes = recipe.read_bytes()
    registration = json.loads(recipe_bytes)
    pairs = registration["pairs"]
    out.mkdir(parents=True, exist_ok=False)
    with (
        source.open("rb") as f,
        mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as data,
    ):
        world_hash = digest_range(data, 0, len(data))
        if (
            world_hash != footprint.EXPECTED
            or world_hash != registration["sourceSHA256"]
        ):
            raise ValueError("Wrong frozen source")
        types, dna = schema(data)
        selected = {p[k] for p in pairs for k in ("parent", "child")}
        ids, counts, mats, obj, images, records, old_objects = inventory(
            data, selected, types
        )
        hydrated = recipe_records(data, pairs, mats, obj, records)
        source_assets, image_edits = read_images(source, images)
        generated = lighting_sidecars(source, images, world_hash)
        targets = {r["child"] for r in hydrated}
        edits, unused, _, _ = blocks.partition(data, targets)
        edits = sorted(edits + image_edits)
        end = 0
        output = out / "street-shell.blend.partial"
        with output.open("xb") as file:
            for a, b, sub in edits:
                if a < end or b <= a:
                    raise ValueError("Overlapping file edits")
                bounded(file.write, data, end, a)
                file.write(sub)
                end = b
            bounded(file.write, data, end, len(data))
            file.flush()
            os.fsync(file.fileno())
        with (
            output.open("rb") as f2,
            mmap.mmap(f2.fileno(), 0, access=mmap.ACCESS_READ) as shell,
        ):
            check = hashlib.sha256()
            end = 0
            shell_pos = 0
            for a, b, sub in edits:
                n = a - end
                bounded(check.update, shell, shell_pos, shell_pos + n)
                shell_pos += n
                if shell[shell_pos : shell_pos + len(sub)] != sub:
                    raise ValueError("Changed native field verification failed")
                bounded(check.update, data, a, b)
                shell_pos += len(sub)
                end = b
            bounded(check.update, shell, shell_pos, len(shell))
            if check.hexdigest() != world_hash:
                raise ValueError(
                    "Actual shell and deferred ranges cannot reconstruct the original world"
                )
            (
                other_ids,
                other_counts,
                other_mats,
                other_obj,
                other_images,
                _,
                object_hashes,
            ) = inventory(shell, set(), types)
            if (ids, counts, mats, obj, old_objects) != (
                other_ids,
                other_counts,
                other_mats,
                other_obj,
                object_hashes,
            ):
                raise ValueError(
                    "Native IDs, material assignments or exact object bytes changed"
                )
            for row in source_assets:
                if other_images[row["image"]][1] != row["resolvedPath"]:
                    raise ValueError("External texture resolves differently")
            for g in blocks.groups(shell):
                kind, _, p, _, _ = g[0]
                if (
                    kind == "ME"
                    and utf8(shell, p + 42, 256) in targets
                    and any(struct.unpack_from("<4iQQi", shell, p + 432))
                ):
                    raise ValueError("Deferred source loaded as a populated mesh")
            shell_hash = digest_range(shell, 0, len(shell))
            shell_bytes = len(shell)
    manifest = {
        "sourceSHA256": world_hash,
        "shellSHA256": shell_hash,
        "dnaSHA256": dna,
        "sourcePath": str(source),
        "meshRecipeSHA256": hashlib.sha256(recipe_bytes).hexdigest(),
        "objectsByName": obj,
        "objectRecordSHA256": old_objects,
        "meshesToMaterials": mats,
        "images": source_assets,
        "generatedLighting": generated,
        "records": hydrated,
    }
    extract = out / "hydration.json"
    write_json(extract, manifest)
    receipt = {
        "sourceSHA256": world_hash,
        "shellSHA256": shell_hash,
        "reconstructedOriginalSHA256": check.hexdigest(),
        "dnaSHA256": dna,
        "hydrationSHA256": file_hash(extract),
        "sourceBytes": source.stat().st_size,
        "shellBytes": shell_bytes,
        "ioChunkBytes": CHUNK,
        "nativeIDCounts": counts,
        "deferredMeshes": len(targets),
        "eligibleTemplatesAndChildren": len(selected),
        "templateChildrenUsedByLaterChildren": len(
            targets & {r["template"] for r in hydrated}
        ),
        "comparedObjectRecords": len(obj),
        "resolvedExternalImages": len(source_assets),
        "generatedImagesPreserved": len(images) - len(source_assets),
        "changedLayerBytes": sum(
            v["size"] for r in hydrated for v in r["changed"].values()
        ),
        "largestChangedLayerBytes": max(
            v["size"] for r in hydrated for v in r["changed"].values()
        ),
        "maximumDeltaBytesInOneMesh": max(
            sum(v["size"] for v in r["changed"].values()) for r in hydrated
        ),
        "valid": True,
        "nativeHydrationRun": False,
    }
    receipt["templateSculptDisplaySeedDiffers"] = sum(
        row["originalSculptDisplaySeed"] != row["templateSculptDisplaySeed"]
        for row in hydrated
    )
    receipt["generatedDecodedSHA256"] = {
        r["name"]: r["sha256"] for r in generated["images"]
    }
    os.rename(output, out / "street-shell.blend")
    write_json(out / "writer-receipt.json", receipt)
    return receipt


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for k in ("source", "recipe", "newPrivateOutput"):
        parser.add_argument(k, type=Path)
    a = parser.parse_args()
    result = write_checked(a.source, a.recipe, a.newPrivateOutput)
    print(json.dumps(result, indent=2))
