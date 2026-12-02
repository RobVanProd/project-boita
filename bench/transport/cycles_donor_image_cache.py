"""Cache linear Cycles donor maps by their source pixels and conversion, across weather exports."""
import hashlib
import os
from pathlib import Path
import struct
import tempfile

import numpy as np


def exr_for_donor_map(directory, output, info, key):
    """Convert a survey's little-endian RGBA half-floats to a scene-linear EXR."""
    if key not in ("surface", "normal"):
        raise ValueError("Unknown donor map " + key)
    raw = directory / info[key]
    supplied = directory / (info[key] + ".exr")
    if not raw.is_file():
        if supplied.is_file():
            return supplied
        raise FileNotFoundError(raw)
    width, height = info["width"], info["height"]
    data = raw.read_bytes()
    if len(data) != width * height * 8:
        raise ValueError("Invalid donor map byte count " + raw.name)
    digest = hashlib.sha256(data).hexdigest()
    # The basis conversion below is part of the derived image identity. Paths
    # remain independent even if two weather exports reuse a source filename.
    cache = output / "donor-bakes"
    cache.mkdir(parents=True, exist_ok=True)
    target = cache / f"{width}x{height}-{key}-v1-{digest}.exr"
    def cstring(text):
        return text.encode() + b"\x00"

    def attribute(name, kind, value):
        return cstring(name) + cstring(kind) + struct.pack("<i", len(value)) + value

    channels = b"".join(cstring(c) + struct.pack("<i4xii", 1, 1, 1) for c in "ABGR") + b"\0"
    box = struct.pack("<4i", 0, 0, width - 1, height - 1)
    header = b"".join((struct.pack("<II", 20000630, 2), attribute("channels", "chlist", channels),
        attribute("compression", "compression", b"\0"), attribute("dataWindow", "box2i", box),
        attribute("displayWindow", "box2i", box), attribute("lineOrder", "lineOrder", b"\0"),
        attribute("pixelAspectRatio", "float", struct.pack("<f", 1)),
        attribute("screenWindowCenter", "v2f", bytes(8)), attribute("screenWindowWidth", "float", struct.pack("<f", 1)), b"\0"))
    scan_size = 8 + 8 * width
    first_scan = len(header) + 8 * height
    if target.is_file() and target.stat().st_size == first_scan + height * scan_size:
        return target
    pixels = np.frombuffer(data, dtype="<f2").reshape(height, width, 4)
    if not np.isfinite(pixels).all():
        raise ValueError("Nonfinite donor map " + raw.name)
    if key == "normal":
        # The runtime's world-up Y becomes Blender +Z. Store signed normals
        # in [0,1] as expected by the donor material's world-normal decode.
        pixels = pixels[..., [0, 2, 1, 3]].astype("f4")
        pixels[..., 1] *= -1
        pixels[..., :3] = pixels[..., :3] * .5 + .5
        pixels = pixels.astype("<f2")
    temp_name = None
    try:
        with tempfile.NamedTemporaryFile(dir=cache, suffix=".exr.tmp", delete=False) as file:
            temp_name = file.name
            file.write(header)
            file.write((first_scan + np.arange(height, dtype="<u8") * scan_size).astype("<u8").tobytes())
            for y in range(height):
                file.write(struct.pack("<ii", y, width * 8))
                file.write(np.ascontiguousarray(pixels[y][:, [3, 2, 1, 0]].T, dtype="<f2").tobytes())
        os.replace(temp_name, target)
    finally:
        if temp_name is not None:
            Path(temp_name).unlink(missing_ok=True)
    return target
