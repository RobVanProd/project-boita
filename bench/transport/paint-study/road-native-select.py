import gzip
import json
from argparse import ArgumentParser
from pathlib import Path

import numpy as np

parser = ArgumentParser(
    description="Select native road receivers and keep recorded positions for the exact mesh-ray test."
)
parser.add_argument("capture", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
c = args.capture.resolve()
p = args.output.resolve()
p.mkdir(parents=True, exist_ok=True)
fixture = json.loads(
    gzip.decompress(
        (
            Path(__file__).resolve().parents[3]
            / "docs/media/hero-paint/road-visibility/registered-inputs.json.gz"
        ).read_bytes()
    )
)
meta = json.loads((c / "capture.json").read_bytes())


def load(key):
    return np.frombuffer(
        gzip.decompress((c / (key + ".f32.gz")).read_bytes()), "<f4"
    ).reshape(-1, 4)


buf = {
    k: load(k)
    for k in [
        "position",
        "normals",
        "albedo",
        "roughness",
        "all",
        "no-follower",
        "no-hero",
        "neither",
        "restored",
    ]
}
assert np.array_equal(buf["all"], buf["restored"]), "Restore failed"
rows = []
ii = 0
seen = set()
for label, (left, top, w, h, step) in meta["initial"]["rects"].items():
    for py in range(top, top + h, step):
        for px in range(left, left + w, step):
            i = ii
            ii += 1
            if (px, py) in seen:
                continue
            seen.add((px, py))
            X, Y, Z, valid = buf["position"][i]
            if (
                valid <= 0.99
                or abs(Y - 2.676) >= 0.016
                or abs(X - (-34 + 9 * np.sin(Z / 108))) >= 4.225
                or abs(Z) >= 132
                or buf["normals"][i, 1] <= 0.65
            ):
                continue
            rows.append(
                dict(
                    pixel=[px, py],
                    xyz=buf["position"][i, :3].tolist(),
                    normal=buf["normals"][i, :3].tolist(),
                    albedo=buf["albedo"][i, :3].tolist(),
                    rough=float(buf["roughness"][i, 0]),
                    direct=buf["all"][i, :3].tolist(),
                    without=buf["no-follower"][i, :3].tolist(),
                    roi=label,
                    sourceIndex=i,
                )
            )
fixture["rows"] = rows
receiverPath = p / "native-input.json.gz"
receiverPath.write_bytes(
    gzip.compress(json.dumps(fixture, separators=(",", ":")).encode(), mtime=0)
)
print("Accepted", len(rows), "road samples out of", ii)
