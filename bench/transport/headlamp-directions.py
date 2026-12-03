"""Isolate the two lens directions at fixed irradiance on the registered night paint."""

import argparse
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np


def unit(vectors):
    return vectors / np.linalg.norm(vectors, axis=-1, keepdims=True).clip(min=1e-12)


def cosine(a, b):
    return (a * b).sum(axis=-1).clip(0, 1)


def dielectric_response(normal, view, light, roughness):
    # Isotropic Three r181 GGX, per unit of incident irradiance at the receiver.
    half = unit(light + view)
    nl, nv, nh, vh = (cosine(normal, light), cosine(normal, view),
                      cosine(normal, half), cosine(view, half))
    a2 = roughness ** 4
    distribution = a2 / (np.pi * (1 - nh**2 + a2 * nh**2)**2)
    visibility = 0.5 / (nl * np.sqrt(a2 + (1 - a2) * nv**2)
                        + nv * np.sqrt(a2 + (1 - a2) * nl**2)).clip(min=1e-6)
    fresnel = 0.04 + 0.96 * np.exp2((-5.55473 * vh - 6.98316) * vh)
    return distribution * visibility * fresnel


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("capture", type=Path, help="registered night-photometry buffer directory")
    capture = parser.parse_args().capture
    receipt = Path(__file__).resolve().parents[2] / "docs/media/night-photometry/registered.json"
    original = json.loads(receipt.read_text())
    scene = json.loads((capture / "scene.json").read_text())
    camera = scene["initial"]
    if camera["camera"] != original["camera"] or scene["bundle"] != original["privateBundle"]:
        raise ValueError("Camera or source bundle differs from the registered scene")
    x, y, width, height, step = scene["rects"]["rear"]
    if next(iter(scene["rects"])) != "rear" or [x, y, width, height, step] != [866, 697, 160, 42, 2]:
        raise ValueError("Unexpected camera sample window")
    count = len(range(0, width, step)) * len(range(0, height, step))

    def surface(name):
        filename = name + ".f32.gz"
        raw = (capture / filename).read_bytes()
        if hashlib.sha256(raw).hexdigest() != original["rawNativeFileHashes"][filename]:
            raise ValueError("Changed input " + filename)
        return np.frombuffer(gzip.decompress(raw), "<f4").reshape(-1, 4)[:count].astype(float)

    pose = surface("position")
    normal = unit(surface("normals")[:, :3])
    roughness = surface("roughness")[:, 0]
    position = pose[:, :3]
    view = unit(camera["camera"][12:15] - position)
    lamp = camera["original"][camera["follow"]]
    if lamp not in original["lightSources"]:
        raise ValueError("Following lamp no longer matches the registered source")
    center = np.array(lamp["p"])
    forward = unit(np.array(lamp["target"]) - center)
    lateral = unit(np.cross(forward, [0, 1, 0])) * lamp["halfSpacing"]
    light = [unit(origin - position) for origin in [center, center - lateral, center + lateral]]
    visible = ((pose[:, 3] > .99) & (roughness > 0) & (cosine(normal, view) > 0)
               & np.all([cosine(normal, direction) > 0 for direction in light], axis=0))
    result = {}
    for label, surface_roughness in [("captured_roughness", roughness), ("smooth_0.14_control", .14)]:
        pixel_roughness = np.broadcast_to(surface_roughness, roughness.shape)[visible]
        central, left, right = [
            dielectric_response(normal[visible], view[visible], direction[visible], pixel_roughness)
            for direction in light
        ]
        pair = (left + right) / 2
        result[label] = {
            "pair_to_center_mean": float(np.mean(pair) / np.mean(central)),
            "normalized_absolute_difference": float(np.sum(abs(pair - central)) / np.sum(central)),
            "pair_to_center_p99_response": float(np.percentile(pair, 99) / np.percentile(central, 99)),
        }
    print(json.dumps({"pixels": count, "eligible": int(visible.sum()), "models": result}, indent=2))


if __name__ == "__main__":
    main()
