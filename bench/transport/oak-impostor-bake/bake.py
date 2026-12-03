"""Build a below-equator-aware, relightable, one-layer depth atlas from native oak sprig geometry."""

import argparse
import gzip
import hashlib
import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("directory", type=Path)
args = parser.parse_args()
out = args.directory.resolve()
scratch = out / "input"
dest = out / "atlas"
dest.mkdir(parents=True, exist_ok=True)
source = json.loads((scratch / "input.json").read_text())
tile = 128
cols = 12
rows = 12
az = 24
elevations = [-18, -6, 2, 10, 22, 42]


def sha(b):
    return hashlib.sha256(b).hexdigest()


def unit(v):
    return v / np.linalg.norm(v)


def dump(file, data):
    file.write_text(
        json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf8"
    )


frames = []
for pitch in elevations:
    for j in range(az):
        yaw = j * 2 * np.pi / az
        e = np.deg2rad(pitch)
        n = np.array([np.sin(yaw) * np.cos(e), np.sin(e), np.cos(yaw) * np.cos(e)])
        u = unit(np.cross([0, 1, 0], n))
        v = np.cross(n, u)
        i = len(frames)
        frames.append(
            dict(
                index=i,
                column=i % cols,
                row=i // cols,
                N=n.tolist(),
                U=u.tolist(),
                V=v.tolist(),
            )
        )
packed = np.array([[f[k] for k in ("N", "U", "V")] for f in frames], dtype="<f4")
packed.tofile(scratch / "frames.f32")
metadata = dict(
    version=1,
    source=source["source"],
    width=tile * cols,
    height=tile * rows,
    tileSize=tile,
    columns=cols,
    rows=rows,
    azimuthCount=az,
    elevationDegrees=elevations,
    frames=frames,
    forms={},
    specimens=source["specimens"],
    sourceTexture=source["sourceTexture"],
    validationSamples=[],
    supersamplingPerAxis=4,
    alphaTest=0.28,
    storageRowOrigin="top",
    depth="(256 * Bbyte + Abyte) / 65535 * 2 * depthExtent - depthExtent",
    orthographicHit="center + (2*u-1)*halfExtent*U + (1-2*vTop)*halfExtent*V + signedDepth*N",
)
for form, r in source["forms"].items():
    xyz = (
        np.fromfile(scratch / (form + ".f32"), dtype="<f4")
        .reshape(-1, 11)[:, :3]
        .astype(float)
    )
    center = (xyz.max(axis=0) + xyz.min(axis=0)) / 2
    radius = np.max(np.linalg.norm(xyz - center, axis=1))
    half_extent = radius * tile / (tile - 4)
    depth_extent = radius + 0.001
    np.array([*center, half_extent, depth_extent], dtype="<f4").tofile(
        scratch / (form + ".constants")
    )
    fields = ["color", "geometry"]
    names = {k: form + "-" + k for k in fields}
    base = scratch / form
    subprocess.run(
        [
            str(scratch / "raster"),
            str(base) + ".f32",
            str(base) + ".u32",
            str(scratch / "sprigs.rgba"),
            str(source["sourceTexture"]["width"]),
            str(source["sourceTexture"]["height"]),
            str(scratch / "frames.f32"),
            str(base) + ".constants",
            str(base),
            str(tile),
            "4",
        ],
        check=True,
    )
    data = {
        k: np.fromfile(str(base) + "-" + k + ".tiles", dtype="u1").reshape(
            len(frames), tile, tile, 4
        )
        for k in fields
    }
    records = dict(
        r,
        center=center.tolist(),
        halfExtent=half_extent,
        depthExtent=depth_extent,
        files={},
    )
    assert (data["color"][:, :2, :, 3] == 0).all() and (
        data["color"][:, -2:, :, 3] == 0
    ).all()
    assert (data["color"][:, :, :2, 3] == 0).all() and (
        data["color"][:, :, -2:, 3] == 0
    ).all()
    # Fill empty RGB only within four texels *in this tile*. Regular bilinear
    # colour sampling can therefore cross an alpha fringe without a black halo.
    for slice in data["color"]:
        mask = slice[:, :, 3] > 0
        dist, inds = distance_transform_edt(~mask, return_indices=True)
        fringe = (dist > 0) & (dist <= 4)
        slice[:, :, :3][fringe] = slice[inds[0][fringe], inds[1][fringe], :3]
    for k in fields:
        image = (
            data[k]
            .reshape(rows, cols, tile, tile, 4)
            .transpose(0, 2, 1, 3, 4)
            .reshape(tile * rows, tile * cols, 4)
        )
        png = names[k] + ".png"
        raw = names[k] + ".rgba.gz"
        records[k + "Png"] = png
        records[k + "RawGzip"] = raw
        Image.fromarray(image).save(dest / png, compress_level=6)
        (dest / raw).write_bytes(
            gzip.compress(image.tobytes(), compresslevel=6, mtime=0)
        )
        assert np.array_equal(np.asarray(Image.open(dest / png)), image)
        assert gzip.decompress((dest / raw).read_bytes()) == image.tobytes()
        records["files"][png] = dict(
            bytes=(dest / png).stat().st_size, sha256=sha((dest / png).read_bytes())
        )
        records["files"][raw] = dict(
            bytes=(dest / raw).stat().st_size,
            sha256=sha((dest / raw).read_bytes()),
            decodedSha256=sha(image.tobytes()),
        )
    # Fixed cells selected independently of their colour or depth. Include
    # partially covered edge hits to check channel semantics in native readback.
    for i in [0, 13, 34, 48, 65, 87, 121, 143]:
        frame = frames[i]
        a = data["color"][i, :, :, 3]
        for field, test in [("interior", a == 255), ("edge", (a > 0) & (a < 128))]:
            yy, xx = np.nonzero(test)
            if len(yy) == 0:
                continue
            index = np.argmin(
                (xx - (tile * 0.49 + (i % 3) * 3)) ** 2 + (yy - tile * 0.45) ** 2
            )
            x, y = int(xx[index]), int(yy[index])
            g = data["geometry"][i, y, x]
            c = data["color"][i, y, x]
            z = ((int(g[2]) * 256 + int(g[3])) / 65535 * 2 - 1) * depth_extent
            u = (x + 0.5) / tile
            v = (y + 0.5) / tile
            p = (
                center
                + (2 * u - 1) * half_extent * packed[i, 1]
                + (1 - 2 * v) * half_extent * packed[i, 2]
                + z * packed[i, 0]
            )
            metadata["validationSamples"].append(
                dict(
                    form=form,
                    frame=i,
                    kind=field,
                    texel=[x, y],
                    atlasPixel=[frame["column"] * tile + x, frame["row"] * tile + y],
                    colorBytes=c.tolist(),
                    geometryBytes=g.tolist(),
                    signedDepth=z,
                    localHitAtTexelCenter=p.tolist(),
                )
            )
    metadata["forms"][form] = records
    print(
        "completed",
        form,
        "halfExtent",
        half_extent,
        "depthExtent",
        depth_extent,
        flush=True,
    )
dump(dest / "manifest.json", metadata)
print(
    "wrote",
    dest / "manifest.json",
    len(metadata["validationSamples"]),
    "validation samples",
    flush=True,
)
