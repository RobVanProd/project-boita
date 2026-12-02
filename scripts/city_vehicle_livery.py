"""Bake Epic's independent left and right delivery graphics onto the vehicle's paint."""
from io import BytesIO
from math import ceil, sqrt
from pathlib import Path

import numpy as np
from PIL import Image

from city_vehicle_udim import append_view, put_accessor, read_accessor, source_tiles, tile_layout


def add_livery(doc, binary, directory, tile_size, finish, matrices):
    directory = Path(directory)
    offsets, dims, inner, padding = tile_layout(source_tiles(directory), tile_size)
    # The shared PBR atlas includes every part. This atlas needs just the original
    # blocks carrying artwork, with one spare solid-colour swatch for the others.
    graphics = {}
    for side, suffix in [(1, "Graphic"), (-1, "GraphicR")]:
        sources = sorted(directory.glob(f"*_{suffix}.*.png"))
        if not sources:
            raise ValueError(f"Missing exported {suffix} blocks")
        for source in sources:
            number = int(source.stem.split(".")[-1]) - 1001
            tile = (number % 10, -(number // 10))
            with Image.open(source) as image:
                if image.getchannel("A").getbbox():
                    graphics[(side, tile)] = source
    if not graphics:
        raise ValueError("No delivery graphic coverage")
    detail, edge = 480, 12
    stride = detail + 2*edge
    columns = ceil(sqrt(len(graphics)+1))
    size = np.array([columns, ceil((len(graphics)+1)/columns)])*stride
    atlas = Image.new("RGB",tuple(size), "#"+finish)
    origins = {}
    for n,(key,source) in enumerate(graphics.items(),start=1):
        with Image.open(source) as image:
            # Source alpha masks only the graphic. The underlying vehicle paint stays opaque.
            painted = Image.alpha_composite(Image.new("RGBA",image.size,"#"+finish),image.convert("RGBA"))
            ink = painted.convert("RGB").resize((detail,detail),Image.Resampling.LANCZOS)
        x,y = (n%columns)*stride,(n//columns)*stride
        expanded = np.pad(np.asarray(ink),((edge,edge),(edge,edge),(0,0)),mode="edge")
        atlas.paste(Image.fromarray(expanded),(x,y))
        origins[key] = np.array([x+edge,y+edge])
    png=BytesIO()
    atlas.save(png,"PNG",compress_level=6)
    image_index=len(doc["images"])
    doc["images"].append({"name":"Original delivery graphics","mimeType":"image/png","bufferView":append_view(doc,binary,png.getvalue())})
    texture_index=len(doc["textures"])
    doc["textures"].append({"source":image_index,"name":"Delivery paint and original markings"})
    origin_by_slot = {tuple(np.asarray(xy)//(inner+2*padding)):cell for cell,xy in offsets.items()}
    painted_faces=0
    for node_index,node in enumerate(doc["nodes"]):
        if "mesh" not in node:
            continue
        mesh=doc["meshes"][node["mesh"]]
        sections=[]
        for prim in mesh["primitives"]:
            material=doc["materials"][prim["material"]]
            if "carpaint" not in material["name"].lower():
                sections.append(prim)
                continue
            attrs=prim["attributes"]
            channel=next(i for i in range(4) if f"TEXCOORD_{i}" not in attrs)
            material["pbrMetallicRoughness"].update(baseColorFactor=[1,1,1,1],baseColorTexture={"index":texture_index,"texCoord":channel})
            xyz=read_accessor(doc,binary,attrs["POSITION"])
            matrix=matrices[node_index]
            lateral=xyz@matrix[0,:3]+matrix[0,3]
            triangles=read_accessor(doc,binary,prim["indices"]).reshape(-1,3)
            left=lateral[triangles].mean(axis=1)>=0
            pixels=read_accessor(doc,binary,attrs["TEXCOORD_0"])*dims
            slots=(pixels//(inner+2*padding)).astype(int)
            for side,selection in [(1,left),(-1,~left)]:
                if not selection.any():
                    continue
                uv=np.broadcast_to((stride*.5)/size,(len(xyz),2)).copy()
                for slot,cell in origin_by_slot.items():
                    if (side,cell) not in origins:
                        continue
                    mask=(slots==slot).all(axis=1)
                    local=np.clip((pixels[mask]-offsets[cell])/inner,0,1)
                    uv[mask]=(origins[(side,cell)]+detail*local)/size
                section={**prim,"attributes":dict(attrs)}
                section["attributes"][f"TEXCOORD_{channel}"]=put_accessor(doc,binary,uv,{"type":"VEC2","componentType":5126},34962)
                section["indices"]=put_accessor(doc,binary,triangles[selection].reshape(-1,1),doc["accessors"][prim["indices"]],34963)
                sections.append(section)
                painted_faces+=int(selection.sum())
        mesh["primitives"]=sections
    if painted_faces==0:
        raise ValueError("Delivery graphics did not bind to the source paint")
