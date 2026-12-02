"""Pack Unreal's exported virtual-texture blocks into a single UV set for glTF.

Unreal's glTF UV0 is already image-oriented: tile 1001 is [0,1] x [0,1],
tile 1011 is [0,1] × [-1,0]. Source PNG scanlines run in that same local V direction.
"""
from io import BytesIO
from math import ceil, sqrt
from pathlib import Path
import re

import numpy as np
from PIL import Image, ImageOps

KINDS = ("C", "N", "AORM", "Emissive")
DEFAULTS = {"C": (255, 255, 255), "N": (128, 128, 255), "AORM": (255, 255, 0), "Emissive": (0, 0, 0)}
TYPES = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDTHS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
MAX_EDGE = 4096


def source_tiles(directory):
    sets = {k: {} for k in KINDS}
    for path in sorted(Path(directory).iterdir()):
        match = re.search(r"_(C|N|AORM|Emissive)(?:[._](1\d{3}))?\.(png|tga|tif|tiff|jpg|jpeg|bmp)$", path.name, re.I)
        if not match:
            continue
        kind = next(k for k in KINDS if k.lower() == match[1].lower())
        number = int(match[2] or "1001") - 1001
        if number < 0:
            raise ValueError(f"Invalid tile {path.name}")
        cell = (number % 10, -(number // 10))
        if cell in sets[kind]:
            raise ValueError(f"Ambiguous {kind} tile {cell} in {directory}")
        sets[kind][cell] = path
    missing = [k for k in KINDS if not sets[k]]
    if missing:
        raise ValueError(f"Missing source texture families {missing} in {directory}")
    return sets


def tile_layout(sets, size):
    if size < 1:
        raise ValueError("Tile resolution must be positive")
    cells = sorted(set().union(*(blocks.keys() for blocks in sets.values())), key=lambda t: (-t[1], t[0]))
    columns = ceil(sqrt(len(cells)))
    rows = ceil(len(cells) / columns)
    pad = min(12, max(2, size // 32))
    inner = min(size, MAX_EDGE // columns - 2 * pad)
    if inner < 1:
        raise ValueError("Source contains too many UDIMs for the atlas limit")
    slot = inner + 2 * pad
    offsets = {cell: ((i % columns) * slot + pad, (i // columns) * slot + pad) for i, cell in enumerate(cells)}
    return offsets, (columns * slot, rows * slot), inner, pad


def append_view(doc, binary, data, target=None):
    binary.extend(b"\0" * (-len(binary) % 4))
    view = {"buffer": 0, "byteOffset": len(binary), "byteLength": len(data)}
    if target:
        view["target"] = target
    binary.extend(data)
    views = doc.setdefault("bufferViews", [])
    views.append(view)
    return len(views) - 1


def read_accessor(doc, binary, index):
    a = doc["accessors"][index]
    if "sparse" in a or "bufferView" not in a:
        raise ValueError("Expected dense Unreal geometry accessors")
    v = doc["bufferViews"][a["bufferView"]]
    if v["buffer"] != 0:
        raise ValueError("Expected geometry embedded in the GLB")
    dtype, width = np.dtype(TYPES[a["componentType"]]), WIDTHS[a["type"]]
    offset = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    return np.ndarray((a["count"], width), dtype, buffer=binary, offset=offset,
                      strides=(v.get("byteStride", dtype.itemsize * width), dtype.itemsize)).copy()


def put_accessor(doc, binary, values, template, target):
    array = np.ascontiguousarray(values, dtype=TYPES[template["componentType"]])
    a = {key: template[key] for key in ("componentType", "type", "normalized", "name") if key in template}
    a.update(count=len(array), bufferView=append_view(doc, binary, array.tobytes(), target))
    if "min" in template or "max" in template:
        a.update(min=array.min(axis=0).tolist(), max=array.max(axis=0).tolist())
    doc["accessors"].append(a)
    return len(doc["accessors"]) - 1


def clip_side(polygon, source, dim, bound, sign):
    if not polygon:
        return []
    clipped = []
    a = polygon[-1]
    da = (a @ source[:, dim] - bound) * sign
    for b in polygon:
        db = (b @ source[:, dim] - bound) * sign
        if (da < 0) != (db < 0):
            clipped.append(a + da / (da - db) * (b - a))
        if db >= 0:
            clipped.append(b)
        a, da = b, db
    return clipped


def adapt_primitive(doc, binary, prim, offsets, dims, inner):
    if prim.get("mode", 4) != 4:
        raise ValueError("Expected triangle-list vehicle geometry")
    attrs = prim["attributes"]
    uv_access = doc["accessors"][attrs["TEXCOORD_0"]]
    uv = read_accessor(doc, binary, attrs["TEXCOORD_0"])
    if uv_access.get("normalized"):
        uv = np.maximum(uv / np.iinfo(uv.dtype).max, -1)
    uv = uv.astype(np.float64)
    if not np.isfinite(uv).all():
        raise ValueError("Non-finite source texture coordinates")
    ix = read_accessor(doc, binary, prim["indices"]).ravel() if "indices" in prim else np.arange(len(uv))
    triangles = ix.reshape(-1, 3)
    tri_uv = uv[triangles]
    centers = np.floor(tri_uv.mean(axis=1)).astype(int)
    low, high = tri_uv.min(axis=1), tri_uv.max(axis=1)
    inside = np.all((low >= centers) & (high <= centers + 1), axis=1)
    # Deduplication is local to a primitive and chart. One source vertex on an
    # integer boundary can legitimately have a different output UV on each side.
    cache, joins, originals, uv_out, out_indices = {}, [], [], [], []
    eye = np.eye(3)

    def mapped(source_uv, tile):
        # The rim in vehicle02 spills slightly over an unauthored neighbouring block.
        # Extend its own border into the missing region without wrapping to another part.
        return (np.clip(source_uv - tile, 0., 1.) * inner + offsets[tile]) / dims

    def original(i, tile):
        key = (int(i), tile)
        if key not in cache:
            cache[key] = len(uv_out)
            originals.append(i)
            uv_out.append(mapped(uv[i], tile))
        return cache[key]

    def boundary_vertex(tri, weights, tile):
        k = weights.argmax()
        if weights[k] >= 1 - 1e-12:
            return original(tri[k], tile)
        index = len(uv_out)
        originals.append(tri[k])
        uv_out.append(mapped(weights @ uv[tri], tile))
        joins.append((index, tri, weights))
        return index

    for n, tri in enumerate(triangles):
        tile = tuple(centers[n])
        if inside[n] and tile in offsets:
            out_indices.extend(original(i, tile) for i in tri)
            continue
        source = tri_uv[n]
        # Clip in barycentric space so UV-degenerate but physically valid
        # triangles are preserved and positions, normals and other UVs interpolate together.
        lo = np.floor(low[n]).astype(int)
        hi = np.maximum(lo, np.ceil(high[n]).astype(int) - 1)
        if np.prod(hi - lo + 1) > 256:
            raise ValueError("Unexpectedly large UV span on a vehicle triangle")
        pieces = []
        for y in range(lo[1], hi[1] + 1):
            for x in range(lo[0], hi[0] + 1):
                poly = list(eye)
                for dim, bound, sign in [(0,x,1), (0,x+1,-1), (1,y,1), (1,y+1,-1)]:
                    poly = clip_side(poly, source, dim, bound, sign)
                for k in range(1, len(poly) - 1):
                    bary = np.array([poly[0], poly[k], poly[k+1]])
                    area = np.linalg.det(bary)
                    if area > 1e-13:
                        pieces.append(((x,y), bary, area))
        found = [(area, loc) for loc, _, area in pieces if loc in offsets]
        fallback = max(found)[1] if found else min(offsets, key=lambda loc: (np.linalg.norm(centers[n] - loc), loc))
        if not pieces:
            raise ValueError(f"Failed to split UV triangle {n}")
        for loc, bary, _ in pieces:
            target = loc if loc in offsets else fallback
            out_indices.extend(boundary_vertex(tri, w, target) for w in bary)

    # The usual case needs only an independent UV accessor. Leave any shared
    # POSITION, index, morph or other original accessor untouched.
    if len(originals) == len(set(originals)) and not joins:
        sorted_uv = np.zeros((len(uv), 2), dtype="<f4")
        sorted_uv[np.asarray(originals)] = uv_out
        # Retain source vertex numbering, including unused vertices.
        attrs["TEXCOORD_0"] = put_accessor(doc, binary, sorted_uv, {"componentType":5126,"type":"VEC2"}, 34962)
        return
    for is_delta, attributes in [(False,attrs), *((True,t) for t in prim.get("targets", []))]:
        for name, old in list(attributes.items()):
            if name == "TEXCOORD_0" and not is_delta:
                continue
            original_data = read_accessor(doc,binary,old)
            values = original_data[originals].copy()
            for index, tri, weights in joins:
                src = original_data[tri]
                if name.startswith(("JOINTS_", "WEIGHTS_")) and not np.all(src == src[0]):
                    raise ValueError("A split crosses varying skin influences; export the rigid vehicle components")
                blend = weights @ src
                if not is_delta and name in {"NORMAL","TANGENT"}:
                    length = np.linalg.norm(blend[:3])
                    if length:
                        scale = np.iinfo(values.dtype).max if np.issubdtype(values.dtype, np.integer) else 1.
                        blend[:3] *= scale / length
                    if name == "TANGENT":
                        blend[3] = src[weights.argmax(),3]
                values[index] = np.rint(blend) if np.issubdtype(values.dtype,np.integer) else blend
            attributes[name] = put_accessor(doc,binary,values,doc["accessors"][old],34962)
    attrs["TEXCOORD_0"] = put_accessor(doc,binary,np.asarray(uv_out),{"componentType":5126,"type":"VEC2"},34962)
    typ = 5123 if len(originals) <= 65535 else 5125
    prim["indices"] = put_accessor(doc,binary,np.asarray(out_indices)[:,None],{"componentType":typ,"type":"SCALAR"},34963)


def append_texture(doc, binary, kind, blocks, offsets, dims, inner, pad, flip_green):
    # Each block is resized in isolation. Its boundary pixels fill its mip gutters.
    packed_lights = kind == 'Emissive'
    atlas = Image.new('RGBA' if packed_lights else 'RGB', dims, (0,0,0,0) if packed_lights else DEFAULTS[kind])
    for tile, filename in blocks.items():
        with Image.open(filename) as original:
            if packed_lights:
                # These are four independent masks. RGBA resampling premultiplies RGB by the
                # unrelated running-light channel and erases headlamps where it is zero.
                rgb = original.convert('RGB').split()
                running = original.getchannel('A') if 'A' in original.getbands() else Image.new('L', original.size, 0)
                part = Image.merge('RGBA', [band.resize((inner,inner), Image.Resampling.LANCZOS) for band in (*rgb,running)])
            else:
                part = original.convert("RGB").resize((inner,inner), Image.Resampling.LANCZOS)
        if kind == "N" and flip_green:
            r,g,b = part.split()
            part = Image.merge("RGB",(r,ImageOps.invert(g),b))
        border = Image.fromarray(np.pad(np.asarray(part), ((pad,pad),(pad,pad),(0,0)), mode="edge"))
        x,y = offsets[tile]
        atlas.paste(border,(x-pad,y-pad))
    data = BytesIO()
    # Lossless channels keep data maps, light masks, badges and thin paint details intact.
    atlas.save(data, "PNG", compress_level=4)
    view = append_view(doc,binary,data.getvalue())
    images,textures = doc.setdefault("images",[]),doc.setdefault("textures",[])
    source = len(images)
    images.append({"name":f"Vehicle {kind} UDIM atlas","mimeType":"image/png","bufferView":view})
    textures.append({"source":source,"name":f"Vehicle {kind}"})
    return len(textures)-1


def add_atlases(doc, binary, directory, size, flip_green):
    """Embed source atlases in binary and redirect each vehicle primitive's UV0. Return texture indices."""
    sets = source_tiles(directory)
    offsets,dims,inner,pad = tile_layout(sets,size)
    for mesh in doc["meshes"]:
        for prim in mesh["primitives"]:
            adapt_primitive(doc,binary,prim,offsets,dims,inner)
    return {kind:append_texture(doc,binary,kind,sets[kind],offsets,dims,inner,pad,flip_green) for kind in KINDS}
