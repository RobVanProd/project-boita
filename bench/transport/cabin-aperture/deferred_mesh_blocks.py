"""Plan a lossless deferred-mesh street import at the native Blender file boundary.

This writer never opens the frozen world in Blender. The derived file retains all source
IDs, objects and material-slot references. Selected child meshes become explicit empty
placeholders until their exact geometry is hydrated from the original source.
"""

import argparse
from collections import Counter
import hashlib
import json
import mmap
from pathlib import Path
import struct

HEADER = struct.Struct("<4siQqq")


def groups(data):
    pos = 17
    if data[:pos] != b"BLENDER17-01v0502":
        raise ValueError("Expected Blender 5.2 layout")
    current = []
    while pos + HEADER.size <= len(data):
        kind, dna, old, size, count = HEADER.unpack_from(data, pos)
        kind = kind.rstrip(b"\0").decode()
        start = pos + HEADER.size
        if kind != "DATA" and current:
            yield current
            current = []
        current.append((kind, old, start, size, count))
        pos = start + size
    if pos != len(data):
        raise ValueError("Invalid native block boundary")
    if current:
        yield current


def ranges_for_mesh(data, blocks):
    kind, mesh_id, start, struct_size, _ = blocks[0]
    if kind != "ME" or struct_size != 1960:
        raise ValueError("Invalid Mesh DNA")
    # The ID remains the original Mesh ID. The material slot array remains owned by it.
    anim, keys, slots = struct.unpack_from("<3Q", data, start + 408)
    if anim or keys:
        raise ValueError("Unsupported animation or keys")
    by_ptr = {b[1]: b for b in blocks[1:]}
    removed = set()
    layers = {}
    face, attr, count = struct.unpack_from("<QQi", data, start + 448)
    dims = struct.unpack_from("<4i", data, start + 432)
    if not count or not attr:
        raise ValueError("Source mesh is already empty")

    def remove(pointer):
        if pointer:
            removed.add(pointer)

    remove(face)
    remove(attr)
    for i in range(count):
        offset = by_ptr[attr][2] + i * 24
        name_ptr, typ, domain, storage_kind, storage = struct.unpack_from(
            "<Qhbb4xQ", data, offset
        )
        _, _, pos, n, _ = by_ptr[name_ptr]
        name = data[pos : pos + n].split(b"\0", 1)[0].decode()
        (raw,) = struct.unpack_from("<Q", data, by_ptr[storage][2])
        remove(name_ptr)
        remove(storage)
        remove(raw)
        if raw:
            _, _, value, size, _ = by_ptr[raw]
            layers[name] = {
                "offset": value,
                "size": size,
                "type": typ,
                "domain": domain,
                "storage": storage_kind,
            }
    if slots in removed:
        raise ValueError("A geometry block also holds the material-slot table")
    if face:
        _, _, off, n, _ = by_ptr[face]
        layers["face_offsets"] = {"offset": off, "size": n}
    omit = [(by_ptr[p][2] - HEADER.size, by_ptr[p][2] + by_ptr[p][3]) for p in removed]
    return {
        "geometry": dims,
        "texspace": struct.unpack_from("<6fB", data, start + 1520),
        "layers": layers,
        "meshID": mesh_id,
        "slotArrayID": slots,
    }, omit


def partition(data, targets):
    edits = []
    records = {}
    owners = Counter()
    ids = {}
    for blocks in groups(data):
        kind, addr, start, size, n = blocks[0]
        owners[kind] += 1
        if kind not in ("ME", "OB", "MA", "IM"):
            continue
        name = data[start + 42 : start + 298].split(b"\0", 1)[0].decode()
        ids[(kind, name)] = addr
        if kind != "ME" or name not in targets:
            continue
        r, omit = ranges_for_mesh(data, blocks)
        records[name] = r
        # Zero four counts, pointers for face offsets/attribute array and attribute count,
        # preserving every surrounding byte of the source ID and Mesh metadata.
        edits.append((start + 432, start + 468, b"\0" * 36))
        edits.extend((a, b, b"") for a, b in omit)
    if set(records) != targets:
        raise ValueError("Expected source Mesh IDs differ")
    edits.sort()
    last = 0
    for a, b, _ in edits:
        if a < last or b <= a:
            raise ValueError("Overlapping or empty deferred blocks")
        last = b
    return edits, records, dict(owners), ids


def write_shell(data, edits, destination):
    if destination.exists():
        raise FileExistsError(destination)
    with destination.open("xb") as out:
        end = 0
        for a, b, sub in edits:
            out.write(memoryview(data)[end:a])
            out.write(sub)
            end = b
        out.write(memoryview(data)[end:])


def verify_small(original, shell, edits, records, owners, ids):
    digest = hashlib.sha256()
    shell_pos = 0
    end = 0
    for a, b, sub in edits:
        n = a - end
        digest.update(memoryview(shell)[shell_pos : shell_pos + n])
        shell_pos += n
        if shell[shell_pos : shell_pos + len(sub)] != sub:
            raise ValueError("Bad deferred header")
        shell_pos += len(sub)
        digest.update(memoryview(original)[a:b])
        end = b
    digest.update(memoryview(shell)[shell_pos:])
    if digest.hexdigest() != hashlib.sha256(original).hexdigest():
        raise ValueError("Shell plus source ranges differ from original bytes")
    owner_counts = Counter()
    allids = {}
    empty = {}
    for blocks in groups(shell):
        kind, addr, start, size, _ = blocks[0]
        owner_counts[kind] += 1
        if kind not in ("ME", "OB", "MA", "IM"):
            continue
        name = shell[start + 42 : start + 298].split(b"\0", 1)[0].decode()
        allids[(kind, name)] = addr
        if kind == "ME" and name in records:
            dims = struct.unpack_from("<4iQQi", shell, start + 432)
            (mat,) = struct.unpack_from("<Q", shell, start + 424)
            if any(dims) or mat != records[name]["slotArrayID"]:
                raise ValueError("Broken empty Mesh or materials")
            empty[name] = True
    if dict(owner_counts) != owners or allids != ids or set(empty) != set(records):
        raise ValueError("Source ID ownership changed")
    return digest.hexdigest()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("receipt", type=Path)
    p.add_argument("--recipe", type=Path)
    p.add_argument("--mesh", action="append", default=[])
    p.add_argument("--tiny-shell", type=Path)
    a = p.parse_args()
    recipe = json.loads(a.recipe.read_bytes()) if a.recipe else None
    targets = {r["child"] for r in recipe["pairs"]} if recipe else set(a.mesh)
    if not targets:
        raise ValueError("Specify registered source meshes")
    with (
        a.source.open("rb") as f,
        mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as data,
    ):
        changes, records, owners, ids = partition(data, targets)
        removed = sum(b - a - len(sub) for a, b, sub in changes)
        result = {
            "sourceSize": len(data),
            "sourceDataBlocks": owners,
            "children": len(records),
            "deferredGeometryBytes": sum(
                layer["size"]
                for r in records.values()
                for layer in r["layers"].values()
            ),
            "omittedBlockBytes": removed,
            "derivedFileSize": len(data) - removed,
            "changedOrOmittedSpans": len(changes),
        }
        if recipe:
            actual_hash = hashlib.sha256(data).hexdigest()
            if actual_hash != recipe["sourceSHA256"]:
                raise ValueError("Different frozen-world fingerprint")
            result["sourceSHA256"] = actual_hash
            totals = Counter()
            for row in recipe["pairs"]:
                r = records[row["child"]]
                if list(r["geometry"]) != row["dimensions"] or set(
                    row["expected"]
                ) != set(r["layers"]):
                    raise ValueError("Geometry/schema changed")
                for key, (size, digest) in row["expected"].items():
                    layer = r["layers"][key]
                    if size != layer["size"]:
                        raise ValueError("Source range changed")
                    if key in row["different"]:
                        totals["rawSourceDeltas"] += size
            result.update(totals)
        if a.tiny_shell:
            if len(data) > 16 * 2**20:
                raise ValueError("This initial falsification writes tiny fixtures only")
            write_shell(data, changes, a.tiny_shell)
            with (
                a.tiny_shell.open("rb") as thin,
                mmap.mmap(thin.fileno(), 0, access=mmap.ACCESS_READ) as shell,
            ):
                result["reconstructedSourceSHA256"] = verify_small(
                    data, shell, changes, records, owners, ids
                )
                result["derivedShellSHA256"] = hashlib.sha256(shell).hexdigest()
        a.receipt.write_text(json.dumps(result, indent=2))
        print(result)
