"""Independently audit an existing private shell and sequential reconstruction recipe on disk."""

import argparse
from collections import Counter
import hashlib
import json
import mmap
from pathlib import Path
import struct

import deferred_mesh_blocks as blocks


def sha(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def check_order(records):
    targets = {r["child"] for r in records}
    ready = set()
    if len(targets) != len(records):
        raise ValueError("Repeated reconstruction target")
    for r in records:
        if r["template"] in targets - ready:
            raise ValueError("Source template is still empty")
        ready.add(r["child"])


def bind_names(data):
    registry = {}
    owners = {}
    meshes = {}
    images = {}
    count = Counter()
    for group in blocks.groups(data):
        kind, address, start, size, _ = group[0]
        count[kind] += 1
        if kind not in (
            "ME",
            "OB",
            "MA",
            "IM",
            "CA",
            "LA",
            "WO",
            "SC",
            "WM",
            "WS",
            "SN",
        ):
            continue
        name = data[start + 42 : start + 298].split(b"\0", 1)[0].decode()
        registry[address] = (kind, name)
        if kind == "OB":
            owners[name] = struct.unpack_from("<Q", data, start + 560)[0]
        if kind == "ME":
            meshes[name] = (group, struct.unpack_from("<4i", data, start + 432))
        if kind == "IM":
            images[name] = data[start + 416 : start + 1440].split(b"\0", 1)[0].decode()
    return count, registry, owners, meshes, images


def delta_digest(source, start, size):
    source.seek(start)
    h = hashlib.sha256()
    left = size
    while left:
        chunk = source.read(min(left, 1024 * 1024))
        if not chunk:
            raise ValueError("Truncated posed delta")
        left -= len(chunk)
        h.update(chunk)
    return h.hexdigest()


def audit(folder):
    receipt = json.loads((folder / "writer-receipt.json").read_bytes())
    manifest = folder / "hydration.json"
    shell = folder / "street-shell.blend"
    if sha(manifest) != receipt["hydrationSHA256"]:
        raise ValueError("Hydration plan differs from writer receipt")
    j = json.loads(manifest.read_bytes())
    source = Path(j["sourcePath"])
    if (
        sha(source) != receipt["reconstructedOriginalSHA256"]
        or sha(shell) != j["shellSHA256"]
    ):
        raise ValueError("Source or private shell differs")
    check_order(j["records"])
    total = 0
    delta_count = 0
    with (
        shell.open("rb") as f,
        mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as data,
        source.open("rb") as original,
    ):
        counts, ids, owners, meshes, images = bind_names(data)
        if counts != receipt["nativeIDCounts"]:
            raise ValueError("Missing ID block")
        for row in j["records"]:
            child = row["child"]
            g, dims = meshes[child]
            if dims != (0, 0, 0, 0) or g[0][1] != row["nativeMeshID"]:
                raise ValueError("Placeholder dimensions or identity differ")
            if (
                sorted(k for k, addr in owners.items() if addr == g[0][1])
                != row["objectNames"]
            ):
                raise ValueError("Unexpected object association")
            (mat,) = struct.unpack_from("<Q", data, g[0][2] + 424)
            table = next(x for x in g[1:] if x[1] == mat)
            slots = [
                ids[address][1]
                for (address,) in struct.iter_unpack(
                    "<Q", data[table[2] : table[2] + table[3]]
                )
            ]
            if slots != row["materialNames"]:
                raise ValueError("Unexpected material association")
            stored = struct.unpack_from("<6fB", data, g[0][2] + 1520)
            (seed,) = struct.unpack_from("<i", data, g[0][2] + 1560)
            if (
                list(stored) != row["texspace"]
                or seed != row["originalSculptDisplaySeed"]
            ):
                raise ValueError("Source texture-space or display metadata changed")
            for key, layer in row["changed"].items():
                if (
                    delta_digest(original, layer["offset"], layer["size"])
                    != layer["sha256"]
                ):
                    raise ValueError("Posed layer mismatch " + key)
                total += layer["size"]
                delta_count += 1
        for image in j["images"]:
            if (
                images[image["image"]] != image["resolvedPath"]
                or sha(Path(image["resolvedPath"])) != image["sha256"]
            ):
                raise ValueError("Image path or bytes changed")
    # An actual target feeds a subsequent target. Prepending the dependent case must fail closed.
    targets = {r["child"] for r in j["records"]}
    dependent = next(r for r in j["records"] if r["template"] in targets)
    bad = [dependent] + [r for r in j["records"] if r is not dependent]
    try:
        check_order(bad)
    except ValueError:
        rejected = True
    else:
        raise ValueError("Unhydrated-template mutation was accepted")
    return {
        "sourceAndShellSHA256Verified": True,
        "planSHA256Verified": True,
        "records": len(j["records"]),
        "verifiedChangedLayers": delta_count,
        "verifiedChangedBytes": total,
        "verifiedImageFiles": len(j["images"]),
        "reorderedActualDependencyRejected": rejected,
        "nativeRenderPerformed": False,
    }


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("privateFolder", type=Path)
    p.add_argument("receipt", type=Path)
    a = p.parse_args()
    r = audit(a.privateFolder)
    a.receipt.write_text(json.dumps(r, indent=2) + "\n")
    print(r)
