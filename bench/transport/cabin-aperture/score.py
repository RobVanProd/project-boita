from pathlib import Path
import json, sys, gzip
import numpy as np

Y = np.array([0.2126, 0.7152, 0.0722])
direc = Path(sys.argv[1])
pub = Path(sys.argv[2])


def read(n):
    return json.loads((direc / f"paths-{n}.json").read_text())


def l(a):
    return float(np.array(a) @ Y)


def summarize(rows):
    assert rows

    def avg(key, stat):
        return float(
            np.mean(
                [
                    a[stat] if isinstance(a[stat], int) else l(a[stat])
                    for row in rows
                    for a in row["trials"][key]
                ]
            )
        )

    def pct(a, b):
        return 100 * (a / b - 1)

    def rep(arm, r):
        return float(
            np.mean(
                [
                    l(s["trials"][arm][r]["glassAperture"])
                    + l(s["trials"][arm][r]["glassBounce"])
                    for s in rows
                ]
            )
        )

    def best(arm):
        return avg(arm, "glassAperture") + avg(arm, "glassBounce")

    def hist(arm):
        sums = {}
        for r in rows:
            for a in r["trials"][arm]:
                for k, v in a["firstHit"].items():
                    sums[k] = sums.get(k, 0) + v
                sums["open sky"] = sums.get("open sky", 0) + a["firstSky"]
        t = sum(sums.values())
        return {k: 100 * v / t for k, v in sorted(sums.items(), key=lambda a: -a[1])}

    common = {
        k: avg("full", k)
        for k in [
            "unobstructedDome",
            "aperture",
            "throughShell",
            "throughGround",
            "shellAndGround",
            "glassAperture",
            "glassBounce",
        ]
    }
    a, b = (best(k) for k in ["occupant", "full"])
    return dict(
        count=len(rows),
        **common,
        losslessGlassAperture=avg("scattering", "aperture"),
        losslessGlassBounce=avg("scattering", "glassBounce"),
        losslessGlassTotal=best("scattering"),
        losslessGlassVsShellFreePct=pct(best("scattering"), best("occupant")),
        losslessGlassReplicateDiffPct=100
        * abs(rep("scattering", 0) - rep("scattering", 1))
        / best("scattering"),
        shellFreeAperture=avg("occupant", "aperture"),
        shellFreeBounce=avg("occupant", "glassBounce"),
        opaqueShellApertureLossPct=-pct(
            common["aperture"], avg("occupant", "aperture")
        ),
        glazedCombined=best("full"),
        shellFreeCombined=best("occupant"),
        shellAndGlazingChangePct=pct(b, a),
        fullTransmissionReplicateDifferencePct=100
        * abs(rep("full", 0) - rep("full", 1))
        / b,
        fieldSkyVisibility=float(np.mean([r["fieldSkyVisibility"] for r in rows])),
        outdoorFieldDiffuseBounceUnitAlbedo=float(
            np.mean([l(r["fieldSkyBounce"]) for r in rows])
        ),
        actualHeadNativeIndirect=float(np.mean([r["nativeIndirect"] for r in rows])),
        firstObstruction=hist("full"),
        depthFiveSharePct=100
        * float(
            np.mean([l(a["depth"][-1]) for row in rows for a in row["trials"]["full"]])
        )
        / sum(
            common[k]
            for k in ["aperture", "throughShell", "throughGround", "shellAndGround"]
        ),
    )


def projection(rows, lighting, name):
    actual = []
    predicted = []
    for row in rows:
        arms = row["trials"]["scattering"]
        values = []
        targets = []
        for a in arms:
            weights = np.array(a["skyTransfer"]) + np.array(a["bounceTransfer"])
            value = (weights * np.array(lighting[name])).sum(axis=0)
            ref = (
                np.array(a["aperture"]) + np.array(a["glassBounce"])
                if name == "noon"
                else a["holdout"][name]
            )
            values.append(l(value))
            targets.append(l(ref))
        predicted.append(np.mean(values))
        actual.append(np.mean(targets))
    base = np.asarray(actual)
    delta = np.asarray(predicted) - base
    return {
        "meanExactY": float(base.mean()),
        "meanProjectedY": float(np.mean(predicted)),
        "signedBiasPct": float(100 * delta.sum() / base.sum()),
        "normalizedAbsoluteErrorPct": float(100 * np.abs(delta).sum() / base.sum()),
        "maxPerReceiverRelativeErrorPct": float(
            100 * np.max(np.abs(delta) / np.maximum(base, 1.0e-8))
        ),
    }


hi = read(8192)
lo = read(2048)
assert hi["gripHash"] == lo["gripHash"]
out = {
    "evidence": "CPU registered diffuse transport, not a native acceptance run",
    "raysPerReceiverPerArm": 2 * 8192,
    "sky": hi["sky"],
    "fieldSha256": hi["fieldSha"],
    "gripAssetSha256": hi["gripHash"],
    "geometry": {
        "fullSha256": hi["shellSha"],
        "occupantSha256": hi["occupantSha"],
        "opaqueTriangles": sum(hi["materialTriangles"].values()),
        "occupantTriangles": sum(hi["occupantTriangles"].values()),
        "glassTriangles": sum(hi["glassTriangles"].values()),
    },
    "views": {},
}
for view, data in hi["views"].items():
    rows = data["accepted"]
    summary = summarize(rows)
    lower = summarize(lo["views"][view]["accepted"])
    summary["angularProjection"] = {
        n: projection(rows, hi["domeMeans"], n) for n in ("noon", "overcast", "sunset")
    }
    summary["sampleCountChangePct"] = 100 * (
        summary["glazedCombined"] / lower["glazedCombined"] - 1
    )
    summary["losslessGlassSampleCountChangePct"] = 100 * (
        summary["losslessGlassTotal"] / lower["losslessGlassTotal"] - 1
    )
    out["views"][view] = {
        "summary": summary,
        "perPatch": {
            q: summarize([r for r in rows if r["group"] == q])
            for q in sorted(set(r["group"] for r in rows))
        },
        "poseMatrixMaxDifference": data["matrixError"],
        "rejected": data["rejected"],
    }
pub.mkdir(parents=True, exist_ok=True)
(pub / "summary.json").write_text(json.dumps(out, indent=2) + "\n")
for f in ["paths-8192", "paths-2048", "witnesses"]:
    raw = (direc / (f + ".json")).read_bytes()
    (pub / (f + ".json.gz")).write_bytes(gzip.compress(raw, mtime=0))
for v, data in out["views"].items():
    print(
        v,
        json.dumps(
            {
                k: round(z, 5)
                for k, z in data["summary"].items()
                if isinstance(z, (int, float))
            }
        ),
    )
    print(
        "patch attenuation",
        [
            (n, round(y["shellAndGlazingChangePct"], 1))
            for n, y in data["perPatch"].items()
        ],
    )
    print("nearest", list(data["summary"]["firstObstruction"].items())[:5])
