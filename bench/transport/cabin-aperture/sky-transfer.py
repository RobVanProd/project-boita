"""Test a reduced angular sky transfer against exact registered aperture paths."""
import argparse
import gzip
import json
import zipfile
from pathlib import Path

import numpy as np

from cabin_sky import sha, sky

Y = np.array([.2126, .7152, .0722])
GRIDS = [(1, 1), (8, 2), (8, 4), (16, 4), (16, 8)]
RANKS = [1, 2, 4, 8]
TIMES = [42, 101.5]


def stream(file, digest, dtype):
    data = gzip.decompress(file.read_bytes())
    if sha(data) != digest:
        raise ValueError(f"Changed stream {file}")
    return np.frombuffer(data, dtype)


def unit_rows(registered, view):
    exits = view["exits"]
    rows = stream(registered / exits["filename"], exits["rawSHA256"], "<f4").reshape(-1, 12)
    flags = exits["rigidFlags"]
    rigid = stream(registered / flags["filename"], flags["rawSHA256"], "u1")
    keep = (rows[:, 10] == 0) & (rows[:, 4] > 0)
    rows = rows[keep]
    if not np.all(rows[:, 6:9] == 1):
        raise ValueError("A colored direct window needs an RGB transfer")
    return dict(origin=rows[:, :3], direction=rows[:, 3:6], receiver=rows[:, 9].astype(int),
                blocked=rigid[keep] != 0, launched=np.array([r["launched"] for r in exits["summary"]]))


def local_directions(direction, hero):
    rotation = np.asarray(hero).reshape(4, 4).T[:3, :3]
    return direction @ rotation


def sectors(direction, hero, az, el):
    local = local_directions(direction, hero)
    h = np.clip((local[:, 1] * el).astype(int), 0, el - 1)
    lon = np.arctan2(local[:, 2], local[:, 0]) / (2 * np.pi)
    return h * az + np.minimum(((lon % 1) * az).astype(int), az - 1)


def visibility(registered, probes, donor_dir, donor_receipt, out):
    # Embree stays outside the scorer. All further representation experiments use compact cached hits.
    from importlib.util import module_from_spec, spec_from_file_location
    spec = spec_from_file_location("canopy", Path(__file__).with_name("foliage-visibility.py"))
    mod = module_from_spec(spec)
    spec.loader.exec_module(mod)
    donor = json.loads((donor_dir / "donors.json").read_bytes())
    receipt = json.loads(donor_receipt.read_bytes())
    if sha((donor_dir / "donors.json").read_bytes()) != receipt["sourceManifestSHA256"]:
        raise ValueError("Changed source manifest")
    import hashlib
    digest = hashlib.sha256()
    for file in sorted(donor_dir.iterdir(), key=lambda f: f.name):
        if file.is_file() and file.name != "content-digest.json":
            with file.open("rb") as fp:
                checksum = hashlib.file_digest(fp, "sha256").hexdigest()
            digest.update((file.name + " " + checksum + "\n").encode())
    if digest.hexdigest() != receipt["contentSHA256"]:
        raise ValueError("Changed geometry or materials")
    recipe = json.loads((registered / "street-registration.json").read_bytes())
    if donor["provenance"]["fieldSHA256"] != recipe["decodedFieldSHA256"]:
        raise ValueError("Changed scene field")
    reference = {x["id"] + "/" + str(x["time"]): x for x in recipe["views"]}
    for time in TIMES:
        name = "external-" + str(time)
        probe = json.loads((probes / (name + ".json")).read_bytes())
        dirs = stream(probes / (name + "-dir.f32.gz"), probe["directionsSHA256"], "<f4").reshape(-1, 3)
        rigid = stream(probes / (name + "-rigid.u8.gz"), probe["rigidSHA256"], "u1").reshape(-1, len(dirs))
        pane_origins = np.asarray([p["world"] for p in probe["origins"]])
        views = [reference[v + "/" + str(time)] for v in ["V5", "V7"]]
        if views[0]["hero"] != probe["hero"] or views[0]["fleetDetail"] != views[1]["fleetDetail"]:
            raise ValueError("Different traffic pose or detail")
        rows = [unit_rows(registered, v) for v in views]
        min_y = min(pane_origins[:, 1].min(), *(r["origin"][:, 1].min() for r in rows))
        for weather, config in recipe["weather"].items():
            canopy = mod.Canopy(donor_dir, donor, time, config["wind"], min_y)
            saved = {}
            for v, r in zip(views, rows):
                cut, _ = canopy.first(r["origin"], r["direction"])
                saved[v["id"]] = np.asarray(~r["blocked"] & (cut == 0), dtype="u1")
            outer = []
            for pos, block in zip(pane_origins, rigid):
                cut, _ = canopy.first(np.broadcast_to(pos, dirs.shape), dirs)
                outer.append((block == 0) & (cut == 0))
            saved["pane"] = np.asarray(outer, dtype="u1")
            del canopy
            file = out / f"hits-{time}-{weather}.npz"
            np.savez_compressed(file, **saved)
            print(file, flush=True)


def error(prediction, target):
    return dict(predictedMean=float(prediction.mean()), targetMean=float(target.mean()),
                bias=float((prediction - target).sum() / target.sum()),
                absoluteError=float(abs(prediction - target).sum() / target.sum()),
                normalizedWorst=float(abs(prediction - target).max() / target.mean()))


def angular_transfer(rows, anchors, hero, az, el, pane_count):
    n_sector = az * el
    result = []
    for r in rows:
        pane = np.zeros(len(r["receiver"]), int) if pane_count == 1 else np.argmin(
            np.linalg.norm(r["origin"][:, None] - anchors[None], axis=2), axis=1)
        sector = sectors(r["direction"], hero, az, el)
        index = (r["receiver"] * pane_count + pane) * n_sector + sector
        weights = np.bincount(index, minlength=len(r["launched"]) * pane_count * n_sector)
        result.append(weights.reshape(len(r["launched"]), -1) / r["launched"][:, None])
    return np.concatenate(result)


def score(registered, probes, hits, evidence, out):
    recipe = json.loads((registered / "street-registration.json").read_bytes())
    standards = json.loads((evidence / "foliage-visibility.json").read_bytes())
    with zipfile.ZipFile(evidence / "cycles-noon.zip") as z:
        reference = [json.loads(z.read(p)) for p in sorted(z.namelist()) if p.startswith("street-sky-")]
    scores, controls, normal_controls = [], [], []
    baselines = {}
    for time in TIMES:
        name = "external-" + str(time)
        probe = json.loads((probes / (name + ".json")).read_bytes())
        dirs = stream(probes / (name + "-dir.f32.gz"), probe["directionsSHA256"], "<f4").reshape(-1, 3)
        anchors = np.asarray([p["world"] for p in probe["origins"]])
        views = [v for v in recipe["views"] if v["time"] == time]
        rows = [unit_rows(registered, view) for view in views]
        n_side = len(rows[0]["launched"])
        for weather, config in recipe["weather"].items():
            mask = np.load(hits / f"hits-{time}-{weather}.npz")
            truth = []
            for v, r in zip(views, rows):
                admitted = sky(r["direction"], config) @ Y
                posted = next(x for x in standards["results"] if x["view"] == v["id"] and x["time"] == time and x["weather"] == weather)
                cut = mask[v["id"]]
                if abs((1 - (admitted * cut).sum() / admitted.sum()) - posted["cutoutsPlusRigid"]) > 1e-6:
                    raise ValueError("Per-ray contour differs from the independent cutout aggregate")
                truth.append(np.bincount(r["receiver"], weights=admitted * cut,
                                         minlength=len(r["launched"])) / r["launched"])
            exact = np.concatenate(truth)
            controls.append(dict(time=time, weather=weather, contours=[a.tolist() for a in truth]))
            external = (sky(dirs, config) @ Y)[None] * mask["pane"]
            for az, el in GRIDS:
                bins = sectors(dirs, probe["hero"], az, el)
                counts = np.bincount(bins, minlength=az * el)
                if counts.min() == 0:
                    raise ValueError("Unobserved exterior angular sector")
                window = np.array([np.bincount(bins, weights=panes, minlength=az * el) / counts for panes in external])
                for pane_count in [1, len(anchors)]:
                    key = (az, el, pane_count)
                    if time == 42 and key not in baselines:
                        t = angular_transfer(rows, anchors, probe["hero"], az, el, pane_count)
                        baselines[key] = (t, np.linalg.svd(t, full_matrices=False))
                    # Hold the shell profiles at the original anatomical samples on the reverse passage.
                    transfer, (left, singular, right) = baselines[key]
                    radiance = window[:pane_count].reshape(-1)
                    projected = right @ radiance
                    if time == 101.5 and (az, el, pane_count) == (16, 8, len(anchors)):
                        # Post-sweep diagnostic: change only the phase of the local receiver-ray matrix.
                        live = angular_transfer(rows, anchors, probe["hero"], az, el, pane_count)
                        warm = transfer @ radiance
                        matched = live @ radiance
                        normal_controls.append(dict(time=time, weather=weather,
                            frozenSide=error(warm[:n_side], exact[:n_side]),
                            currentSide=error(matched[:n_side], exact[:n_side]),
                            frozenFront=error(warm[n_side:], exact[n_side:]),
                            currentFront=error(matched[n_side:], exact[n_side:])))
                    for rank in [0, *[k for k in RANKS if k < min(transfer.shape)]]:
                        pred = transfer @ radiance if rank == 0 else left[:, :rank] @ (singular[:rank] * projected[:rank])
                        record = dict(time=time, weather=weather, azimuth=az, elevation=el,
                                      windows=pane_count, rank=rank, min=float(pred.min()),
                                      side=error(pred[:n_side], exact[:n_side]), front=error(pred[n_side:], exact[n_side:]))
                        if time == 42 and weather == "noon":
                            ref = np.mean([np.array([s["rgb"] for s in p["rows"]]) @ Y for p in reference], axis=0)
                            record.update(cyclesSide=error(pred[:n_side], ref[:n_side]), cyclesFront=error(pred[n_side:], ref[n_side:]))
                        scores.append(record)
    output = dict(configurations="rank=0 retains every directional coefficient", directionalSampling="128 azimuth by 64 equal-area elevations per independent pane centre",
                  foliageReceiptSHA256=sha((evidence / "foliage-visibility.json").read_bytes()), contours=controls, scores=scores, currentReceiverControls=normal_controls)
    out.write_text(json.dumps(output, separators=(",", ":")) + "\n", encoding="utf8")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    mode = p.add_subparsers(dest="operation", required=True)
    trace = mode.add_parser("trace")
    register = mode.add_parser("score")
    for cmd in [trace, register]:
        cmd.add_argument("registered", type=Path)
        cmd.add_argument("probes", type=Path)
    for name in ["donor_dir", "donor_receipt", "hits"]:
        trace.add_argument(name, type=Path)
    for name in ["hits", "evidence", "out"]:
        register.add_argument(name, type=Path)
    a = p.parse_args()
    if a.operation == "trace":
        a.hits.mkdir(parents=True, exist_ok=True)
        visibility(a.registered, a.probes, a.donor_dir, a.donor_receipt, a.hits)
    else:
        score(a.registered, a.probes, a.hits, a.evidence, a.out)
