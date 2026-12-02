"""Read single-part scanline ZIP float/half OpenEXRs written by the Cycles comparison."""

import struct
import zlib
from pathlib import Path
import numpy as np


def read_exr(path):
    with Path(path).open("rb") as f:

        def cstr(stream):
            data = bytearray()
            while True:
                ch = stream.read(1)
                if not ch:
                    raise ValueError("Truncated EXR string")
                if ch == b"\0":
                    return data.decode()
                data.extend(ch)

        if struct.unpack("<I", f.read(4))[0] != 20000630:
            raise ValueError("Expected OpenEXR image")
        (version,) = struct.unpack("<I", f.read(4))
        if version & 0x1A00:
            raise ValueError("Use a single-part, scanline ZIP OpenEXR")
        header = {}
        while key := cstr(f):
            kind = cstr(f)
            (length,) = struct.unpack("<I", f.read(4))
            header[key] = (kind, f.read(length))
        import io

        listing = io.BytesIO(header["channels"][1])
        channels = []
        while name := cstr(listing):
            dtype, linear, sx, sy = struct.unpack("<iB3xii", listing.read(16))
            if sx != 1 or sy != 1:
                raise ValueError("Unexpected EXR channel subsampling")
            channels.append((name, {0: "<u4", 1: "<f2", 2: "<f4"}[dtype]))
        x0, y0, x1, y1 = struct.unpack("<4i", header["dataWindow"][1])
        W = x1 + 1 - x0
        H = y1 + 1 - y0
        compression = header["compression"][1][0]
        rows = {3: 16, 2: 1, 0: 1}[compression]
        blocks = (H + rows - 1) // rows
        offsets = struct.unpack("<" + "Q" * blocks, f.read(8 * blocks))
        result = {name: np.empty((H, W), np.float32) for name, _ in channels}
        for pos in offsets:
            f.seek(pos)
            y, size = struct.unpack("<iI", f.read(8))
            payload = f.read(size)
            count = min(rows, y1 - y + 1)
            raw_length = count * W * sum(np.dtype(t).itemsize for _, t in channels)
            if size != raw_length:
                shuffled = np.frombuffer(zlib.decompress(payload), np.uint8)
                if len(shuffled) != raw_length:
                    raise ValueError("Malformed EXR ZIP chunk")
                tmp = np.empty_like(shuffled)
                tmp[0] = shuffled[0]
                tmp[1:] = (
                    int(shuffled[0]) + np.cumsum(shuffled[1:].astype(np.int32) - 128, dtype=np.int32)
                ) & 255
                data = np.empty_like(tmp)
                half = (raw_length + 1) // 2
                data[::2] = tmp[:half]
                data[1::2] = tmp[half:]
                payload = data
            offset = 0
            for row in range(count):
                for name, dtype in channels:
                    result[name][row + y - y0] = np.frombuffer(payload, dtype, count=W, offset=offset)
                    offset += W * np.dtype(dtype).itemsize
        return result


def layer_rgb(data, name):
    keys = [k for k in data if k.startswith("transport." + name + ".")]
    if not keys:
        raise KeyError("Missing " + name + "; channels " + str(list(data)))
    suffix = ["R", "G", "B"] if "transport." + name + ".R" in data else ["X", "Y", "Z"]
    return np.stack([data["transport." + name + "." + c] for c in suffix], axis=-1)
