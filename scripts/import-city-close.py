"""Rebuild the measured close pickup from the licensed City Sample source on Windows.
Use the same Unreal glTF exporter and 384 px atlas tiles as the fleet import.
Python 3.11+, NumPy and Pillow are required. Run with --help for input paths.
"""

import argparse
import ctypes as c
import hashlib
import io
import json
import mmap
import os
import re
from pathlib import Path
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image
from city_vehicle_udim import (
    adapt_primitive,
    append_view,
    put_accessor,
    read_accessor,
    source_tiles,
    tile_layout,
)

SOURCE_SHA = "162df51caa08f9c6ccb155009453aee571ea4e1b38bdfe363fba83fbb38f3304"
HIGH_SHA = "20d656cab17eb6f8aaea457454995091cbfd12101dd444cec6f86094531107e8"
BASE_SHA = "982cfdb6bf78a2bf72f8eba5a5eb3cf1ecd3f1e7da60199029be1b89bb3700bf"


def verify(path, expected):
    with path.open("rb") as file:
        actual = hashlib.file_digest(file, "sha256").hexdigest()
    if actual != expected:
        raise ValueError(f"Unsupported source revision for {path.name}: {actual}")


def extract_description(package, oodle, work):
    # Only the pinned City pickup uses the bulk-data location and layout checked below.
    verify(package, SOURCE_SHA)
    source = package.read_bytes()
    dll = c.CDLL(str(oodle.resolve()))
    decompress = dll.OodleLZ_Decompress
    decompress.restype = c.c_ssize_t
    decompress.argtypes = [
        c.c_void_p,
        c.c_ssize_t,
        c.c_void_p,
        c.c_ssize_t,
        c.c_int,
        c.c_int,
        c.c_int,
        c.c_void_p,
        c.c_ssize_t,
        c.c_void_p,
        c.c_void_p,
        c.c_void_p,
        c.c_ssize_t,
        c.c_int,
    ]
    header = next(
        m.start()
        for m in re.finditer(bytes.fromhex("b7756362"), source)
        if source[m.start() + 8] == 3
    )
    _, _, method, codec, level, exponent, count, rawsize, packedsize = (
        struct.unpack_from(">IIBBBBIQQ", source, header)
    )
    sizes = struct.unpack_from(">" + str(count) + "I", source, header + 64)
    offset = header + 64 + 4 * count
    dest = work / "mesh-description.bin"
    with dest.open("wb") as f:
        for size in sizes:
            raw = min(1 << exponent, rawsize - f.tell())
            chunk = source[offset : offset + size]
            if size == raw:
                f.write(chunk)
            else:
                out = c.create_string_buffer(raw)
                written = decompress(
                    chunk,
                    len(chunk),
                    out,
                    raw,
                    1,
                    0,
                    0,
                    None,
                    0,
                    None,
                    None,
                    None,
                    0,
                    3,
                )
                if written != raw:
                    raise ValueError((offset, written, raw))
                f.write(out.raw)
            offset += size
    assert dest.stat().st_size == rawsize
    verify(dest, "f90e0b3e1799551a7d7251422972d513355ec4fe5441c711316c04bdc9a29005")
    return dest


def source_normals(description, gltf, blob):
    # The UE source-model export omits normals on paint and chrome. Establish
    # matching corner order from position, tangent, UV and polygon group.
    with (
        description.open("rb") as file,
        mmap.mmap(file.fileno(), 0, access=mmap.ACCESS_READ) as data,
    ):

        def attribute(name, dtype, width):
            marker = name.encode() + bytes([0])
            start = data.find(marker)
            if start < 0:
                raise ValueError("Missing mesh attribute " + name)
            offset = start + len(marker)
            tag = struct.unpack_from("<7i", data, offset)
            count = tag[6] // (3 if tag[4] == 3 else 1)
            return np.ndarray(
                (count, width), dtype=dtype, buffer=data, offset=offset + 28
            )

        positions = attribute("Position ", "<f4", 3)
        vertices = attribute("VertexIndex", "<i4", 1).ravel()
        normals = attribute("Normal", "<f4", 3)
        tangents = attribute("Tangent", "<f4", 3)
        uvs = attribute("TextureCoordinate", "<f4", 2)
        faces = attribute("VertexInstanceIndex", "<i4", 3)
        groups = attribute("PolygonGroupIndex", "<i4", 1).ravel()
        recovered = {}
        for section in (1, 7):
            primitive = gltf["meshes"][0]["primitives"][section]
            corners = faces[groups == section].ravel()
            idx = read_accessor(gltf, blob, primitive["indices"]).ravel()
            if not np.array_equal(idx, np.arange(len(corners))):
                raise ValueError("Unrecognized source vertex order")
            for key, expected in [
                (
                    "POSITION",
                    positions[vertices[corners]][:, [0, 2, 1]] * np.float32(0.01),
                ),
                ("TANGENT", tangents[corners][:, [0, 2, 1]]),
                ("TEXCOORD_0", uvs[corners]),
            ]:
                actual = read_accessor(gltf, blob, primitive["attributes"][key])[
                    :, : expected.shape[1]
                ]
                if np.max(np.abs(expected - actual)) >= 2e-5:
                    raise ValueError("Corner mismatch for " + key)
            recovered[section] = normals[corners][:, [0, 2, 1]].copy()
        return recovered


def read(p):
    s = p.read_bytes()
    n = struct.unpack_from("<I", s, 12)[0]
    d = json.loads(s[20 : 20 + n])
    return d, bytearray(s[n + 28 : n + 28 + d["buffers"][0]["byteLength"]])


def write(dst, d, b):
    b.extend(b"\0" * (-len(b) % 4))
    d["buffers"][0]["byteLength"] = len(b)
    j = json.dumps(d, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    dst.write_bytes(
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(j) + len(b), len(j), b"JSON")
        + j
        + struct.pack("<I4s", len(b), b"BIN\0")
        + b
    )


def rebuild(high, low, textures, description, work):
    verify(high, HIGH_SHA)
    verify(low, BASE_SHA)
    hi, hb = read(high)
    g, b = read(low)
    normals_by_section = source_normals(description, hi, hb)
    hp = hi["meshes"][0]["primitives"]
    offsets, dims, inner, _ = tile_layout(source_tiles(textures), 384)
    normal_ix = g["materials"][3]["normalTexture"]["index"]
    bv = g["bufferViews"][g["images"][g["textures"][normal_ix]["source"]]["bufferView"]]
    assert (
        Image.open(
            io.BytesIO(
                b[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv["byteLength"]]
            )
        ).size
        == dims
    )

    # Verified authored paint/chrome section and the corresponding low-mesh
    # material IDs for these two exact source revisions.
    for hi_idx, loid in [(1, 3), (7, 9)]:
        src = hp[hi_idx]
        working = src.copy()
        dest = next(x for x in g["meshes"][4]["primitives"] if x["material"] == loid)
        values = {
            key: read_accessor(hi, hb, aix)
            for key, aix in src["attributes"].items()
            if key != "COLOR_0"
        }
        assert np.all(read_accessor(hi, hb, src["attributes"]["COLOR_0"]) == 255)
        values["NORMAL"] = normals_by_section[hi_idx]
        normals = values["NORMAL"]
        length = np.linalg.norm(normals, axis=1)
        invalid = np.where(length < 1e-5)[0]
        if len(invalid):
            assert hi_idx == 1 and len(invalid) == 2
            assert np.array_equal(
                values["POSITION"][invalid[0]], values["POSITION"][invalid[1]]
            )
            # Both source zeros are the same authored corner. Reconstruct only that point from
            # the two incident faces, oriented by their other valid corners and its valid tangent.
            face = values["POSITION"].reshape(-1, 3, 3)[invalid // 3]
            area = np.cross(face[:, 1] - face[:, 0], face[:, 2] - face[:, 0])
            refs = normals.reshape(-1, 3, 3)[invalid // 3].mean(1)
            area *= np.sign((area * refs).sum(1))[:, None]
            t = values["TANGENT"][invalid[0], :3]
            direction = area.sum(0)
            direction -= t * np.dot(t, direction)
            normals[invalid] = direction / np.linalg.norm(direction)
        normals /= np.linalg.norm(normals, axis=1)[:, None]
        # Exact vertex sharing retains hard seams, alternate UVs, and different corner normals.
        keys = list(values)
        joined = np.ascontiguousarray(np.concatenate([values[k] for k in keys], axis=1))
        _, use, inverse = np.unique(
            joined.view(f"V{joined.strides[0]}").ravel(),
            return_index=True,
            return_inverse=True,
        )
        attrs = {}
        for key in keys:
            ax = src["attributes"].get(key)
            templ = (
                hi["accessors"][ax]
                if ax is not None
                else {"componentType": 5126, "type": "VEC3"}
            )
            attrs[key] = put_accessor(g, b, values[key][use], templ, 34962)
        oldIx = working["indices"]
        source_indices = read_accessor(hi, hb, oldIx).ravel()
        working["indices"] = put_accessor(
            g,
            b,
            inverse[source_indices, None],
            {"componentType": 5125 if len(use) > 65535 else 5123, "type": "SCALAR"},
            34963,
        )
        working["attributes"] = attrs
        working["material"] = loid
        adapt_primitive(g, b, working, offsets, dims, inner)
        dest.clear()
        dest.update(working)
    assert not any(k in g for k in ("skins", "animations"))
    keepA = set()
    for mesh in g["meshes"]:
        for p in mesh["primitives"]:
            assert "targets" not in p
            keepA.add(p["indices"])
            keepA.update(p["attributes"].values())
    order = sorted(keepA)
    mapA = {old: new for new, old in enumerate(order)}
    for mesh in g["meshes"]:
        for p in mesh["primitives"]:
            p["indices"] = mapA[p["indices"]]
            p["attributes"] = {k: mapA[v] for k, v in p["attributes"].items()}
    g["accessors"] = [g["accessors"][i] for i in order]
    refs = [*g["accessors"], *g["images"]]
    history = g["bufferViews"]
    g["bufferViews"] = []
    packed = bytearray()
    remap = {}
    for idx in sorted(set(a["bufferView"] for a in refs)):
        v = history[idx]
        start = v.get("byteOffset", 0)
        remap[idx] = append_view(
            g, packed, b[start : start + v["byteLength"]], v.get("target")
        )
        if "byteStride" in v:
            g["bufferViews"][-1]["byteStride"] = v["byteStride"]
    for a in refs:
        a["bufferView"] = remap[a["bufferView"]]
    dst = work / "city-04-close-shell.glb"
    write(dst, g, packed)
    return dst


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument(
        "--editor",
        type=Path,
        help="UnrealEditor-Cmd executable for the licensed project",
    )
    source.add_argument(
        "--source-glb",
        type=Path,
        help="Existing source-model export from export-city-close-unreal.py",
    )
    parser.add_argument(
        "--project",
        type=Path,
        help="Unreal project containing the original City Sample Vehicles pack (required with --editor)",
    )
    parser.add_argument(
        "--package",
        type=Path,
        required=True,
        help="Original SM_vehTruck_vehicle04_No_Wheel.uasset",
    )
    parser.add_argument(
        "--oodle",
        type=Path,
        required=True,
        help="Installed Unreal Oodle library, e.g. oo2core.dll from UnrealBuildTool",
    )
    parser.add_argument(
        "--textures",
        type=Path,
        required=True,
        help="city-04-textures directory from the City Sample fleet importer",
    )
    parser.add_argument(
        "--fleet",
        type=Path,
        default=Path("public/assets/vehicles/city-sample/city-04.glb"),
    )
    parser.add_argument(
        "--work", type=Path, default=Path("bench/results/city-close-rebuild")
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("public/assets/vehicles/city-sample/city-04-close.glb"),
    )
    parser.add_argument(
        "--ddc-graph",
        help="Optional Unreal derived-data cache graph from the source project's config",
    )
    args = parser.parse_args()
    if args.editor and not args.project:
        parser.error("--project is required with --editor")
    args.work.mkdir(exist_ok=True, parents=True)
    if args.editor:
        exporter = Path(__file__).with_name("export-city-close-unreal.py").resolve()
        high = args.work / "authored-static-body.glb"
        with TemporaryDirectory(dir=args.work, prefix="unreal-export-") as temporary:
            subprocess.run(
                [
                    str(args.editor),
                    str(args.project.resolve()),
                    "-run=pythonscript",
                    "-script=" + str(exporter),
                    "-unattended",
                    "-nop4",
                    "-NullRHI",
                    "-NoShaderCompile",
                    "-NoSound",
                    "-NoSplash",
                    "-abslog="
                    + str((args.work / "unreal-source-export.log").resolve()),
                    *(["-ddc=" + args.ddc_graph] if args.ddc_graph else []),
                ],
                check=True,
                env=dict(
                    os.environ, BIOTA_PICKUP_SOURCE_STUDY=str(Path(temporary).resolve())
                ),
            )
            result = Path(temporary) / high.name
            verify(result, HIGH_SHA)
            result.replace(high)
    else:
        high = args.source_glb
    description = extract_description(args.package, args.oodle, args.work)
    shell = rebuild(high, args.fleet, args.textures, description, args.work)
    subprocess.run(
        [
            sys.executable,
            str(Path(__file__).with_name("pack-city-close.py")),
            str(shell),
            str(args.output),
        ],
        check=True,
    )


if __name__ == "__main__":
    main()
