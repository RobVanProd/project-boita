"""Read Blender 5.2 mesh blocks and address identical arrays without opening the renderer.

The optional replay hashes the byte stream after substituting the first on-disk
copy of each identical array. It does not rewrite the source blend or alter scene data.
"""

import argparse
from collections import Counter, defaultdict
import hashlib
import json
import mmap
from pathlib import Path
import struct

from PIL import Image


HEADER = struct.Struct("<4siQqq")
EXPECTED = "bc7216fa573f8804647f49f74ed6b2d24f9d4af5c42bba88a230c02572280d4c"


def dna(raw):
    if raw[:8] != b"SDNANAME":
        raise ValueError("Unknown DNA layout")
    off = 8

    def strings(marker=None):
        nonlocal off
        if marker:
            if raw[off : off + 4] != marker:
                raise ValueError(marker)
            off += 4
        (count,) = struct.unpack_from("<I", raw, off)
        off += 4
        values = []
        for _ in range(count):
            end = raw.index(0, off)
            values.append(raw[off:end].decode())
            off = end + 1
        off = (off + 3) & ~3
        return values

    names = strings()
    types = strings(b"TYPE")
    if raw[off : off + 4] != b"TLEN":
        raise ValueError("Missing type sizes")
    off += 4
    sizes = struct.unpack_from("<" + "H" * len(types), raw, off)
    off = (off + 2 * len(types) + 3) & ~3
    if raw[off : off + 4] != b"STRC":
        raise ValueError("Missing structures")
    (count,) = struct.unpack_from("<I", raw, off + 4)
    off += 8
    structs = []
    for _ in range(count):
        t, n = struct.unpack_from("<HH", raw, off)
        off += 4
        member = struct.unpack_from("<" + "H" * (n * 2), raw, off)
        off += 4 * n
        structs.append(
            (
                types[t],
                [(types[i], names[j]) for i, j in zip(member[::2], member[1::2])],
            )
        )
    return dict(zip(types, sizes)), structs


def image_dimensions(file):
    if file.suffix.lower() != ".exr":
        with Image.open(file) as im:
            return im.width, im.height, len(im.getbands())
    with file.open("rb") as f:
        header = f.read(16384)
    if int.from_bytes(header[:4], "little") != 20000630:
        raise ValueError("Invalid EXR " + str(file))
    i = 8
    attrs = {}
    while header[i]:
        end = header.index(0, i)
        name = header[i:end].decode()
        i = header.index(0, end + 1) + 1
        (size,) = struct.unpack_from("<I", header, i)
        i += 4
        attrs[name] = header[i : i + size]
        i += size
    box = struct.unpack("<4i", attrs["dataWindow"])
    channels = attrs["channels"]
    i = 0
    stride = 0
    while channels[i]:
        i = channels.index(0, i) + 1
        kind = struct.unpack_from("<I", channels, i)[0]
        i += 16
        stride += {0: 4, 1: 2, 2: 4}[kind]
    return box[2] - box[0] + 1, box[3] - box[1] + 1, stride


def census(path, replay):
    with (
        path.open("rb") as file,
        mmap.mmap(file.fileno(), 0, access=mmap.ACCESS_READ) as m,
    ):
        if m[:17] != b"BLENDER17-01v0502":
            raise ValueError("Expected the registered Blender 5.2 layout")
        blocks = []
        offset = 17
        parent = None
        by_owner = Counter()
        while offset + HEADER.size <= len(m):
            code, sdna, old, size, count = HEADER.unpack_from(m, offset)
            offset += HEADER.size
            code = code.rstrip(b"\0").decode()
            if code != "DATA":
                parent = code
            by_owner[parent] += size
            blocks.append((code, sdna, old, size, count, offset))
            offset += size
            if code == "ENDB":
                break
        if offset != len(m):
            raise ValueError("Incomplete block index")
        desc = next(b for b in blocks if b[0] == "DNA1")
        sizes, structs = dna(m[desc[5] : desc[5] + desc[3]])
        if {
            k: sizes[k]
            for k in ["ID", "Mesh", "Attribute", "AttributeArray", "AttributeStorage"]
        } != {
            "ID": 408,
            "Mesh": 1960,
            "Attribute": 24,
            "AttributeArray": 32,
            "AttributeStorage": 24,
        }:
            raise ValueError("Unsupported DNA offsets")
        data = memoryview(m)
        by_layer = Counter()
        dups = Counter()
        seen = defaultdict(dict)
        used = set()
        swap = {}
        counts = Counter()
        image_bytes = Counter()
        image_count = Counter()
        for i, b in enumerate(blocks):
            if b[0] == "IM":
                raw = m[b[5] + 416 : b[5] + 1440].split(b"\0")[0].decode()
                if raw:
                    image = (
                        (path.parent / raw[2:]).resolve()
                        if raw.startswith("//")
                        else Path(raw)
                    )
                    w, h, storage = image_dimensions(image)
                    image_count[image.suffix] += 1
                    image_bytes[image.suffix] += w * h * storage
            if b[0] != "ME":
                continue
            counts["meshes"] += 1
            nv, ne, nf, nl = struct.unpack_from("<4i", m, b[5] + 432)
            for k, v in zip(["points", "edges", "faces", "corners"], [nv, ne, nf, nl]):
                counts[k] += v
            j = i + 1
            while j < len(blocks) and blocks[j][0] == "DATA":
                j += 1
            # Old addresses belonging to temporary serialization structures may recur in another ID.
            local = {entry[2]: entry for entry in blocks[i:j]}

            def store(label, entry):
                pos = entry[5]
                size = entry[3]
                if pos in used:
                    return
                used.add(pos)
                by_layer[label] += size
                signature = hashlib.sha256(data[pos : pos + size]).digest()
                known = seen[label].get(signature)
                if known is None:
                    seen[label][signature] = (pos, size)
                else:
                    original, other_size = known
                    if other_size != size:
                        raise ValueError("Size mismatch for identical digest")
                    dups[label] += size
                    swap[pos] = (original, size)

            array_ptr, n = struct.unpack_from("<Qi", m, b[5] + 456)
            arr = local[array_ptr]
            if structs[arr[1]][0] != "Attribute" or arr[4] != n:
                raise ValueError("Unresolved mesh attribute set")
            for k in range(n):
                addr = arr[5] + 24 * k
                (name_ptr,) = struct.unpack_from("<Q", m, addr)
                loc = local[name_ptr]
                label = m[loc[5] : loc[5] + loc[3]].split(b"\0")[0].decode()
                (value_ptr,) = struct.unpack_from("<Q", m, addr + 16)
                storage = local[value_ptr]
                if structs[storage[1]][0] not in ["AttributeArray", "AttributeSingle"]:
                    raise ValueError(label)
                (raw_ptr,) = struct.unpack_from("<Q", m, storage[5])
                if raw_ptr:
                    store(label, local[raw_ptr])
            (poly,) = struct.unpack_from("<Q", m, b[5] + 448)
            if poly:
                store("face_offsets", local[poly])
        result = dict(
            fileSize=len(m),
            blockCount=len(blocks),
            payloadBytesByOwner=by_owner,
            mesh=counts,
            meshAttributeBytes=by_layer,
            identicalArrayBytes=dups,
            externalImageCounts=image_count,
            externalDecodedChannelBytes=image_bytes,
        )
        if replay:
            orig = hashlib.sha256(data).hexdigest()
            out = hashlib.sha256()
            end = 0
            for position, (original, n) in sorted(swap.items()):
                out.update(data[end:position])
                out.update(data[original : original + n])
                end = position + n
            out.update(data[end:])
            reconstructed = out.hexdigest()
            if orig != EXPECTED or reconstructed != orig:
                raise ValueError("Aliased stream differs from the registered source")
            result.update(
                originalSHA256=orig,
                reconstructedSHA256=reconstructed,
                canonicalStreamBytes=len(m) - sum(dups.values()),
                aliasedBlocks=len(swap),
            )
        data.release()
        return result


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("blend", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("--replay", action="store_true")
    a = p.parse_args()
    j = census(a.blend, a.replay)
    a.out.write_text(json.dumps(j, indent=2) + "\n")
    print(
        j["mesh"],
        sum(j["meshAttributeBytes"].values()),
        sum(j["identicalArrayBytes"].values()),
    )
