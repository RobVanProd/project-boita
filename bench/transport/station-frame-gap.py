"""Associate a delivered station interval with its preceding production update and submission."""
import gzip
import json
from math import ceil
from pathlib import Path


def read(path):
    with (gzip.open(path, "rt") if path.suffix == ".gz" else path.open()) as stream:
        return json.load(stream)


def association(previous, current):
    stamp = current["interval"]
    prior_phase = previous["start"] - previous["raf"]
    current_phase = current["start"] - current["raf"]
    update_submit = previous["end"] - previous["start"]
    after = current["start"] - previous["end"]
    if abs(stamp - (prior_phase + update_submit + after - current_phase)) > .001:
        raise ValueError("Frame timestamps do not reconcile")
    return {"frame": current["frame"], "intervalMs": round(stamp, 3),
            "precedingUpdateMs": round(previous["update"], 3), "precedingSubmitMs": round(previous["submit"], 3),
            "precedingCpuStepMs": round(update_submit, 3), "fromPreviousStepEndToCurrentStartMs": round(after, 3),
            "previousStartMinusRafMs": round(prior_phase, 3), "currentStartMinusRafMs": round(current_phase, 3)}


def quantile(data, fraction):
    return sorted(data)[ceil(len(data) * fraction) - 1]


def station_report(station):
    frames = station["frames"]
    if len(frames) != 480 or station["mode"] != "pace" or station["variant"] != "first-playable":
        raise ValueError("Expected the ordinary four-pass station gate")
    if not all(station["witnesses"][n*120:(n+1)*120] == station["witnesses"][:120] for n in range(1,4)):
        raise ValueError("Mismatched station geometry witnesses")
    laps = []
    for i in range(4):
        rows = frames[120*i:120*(i+1)]
        if [r["frame"] for r in rows] != list(range(120)) or any(r["run"] != i for r in rows):
            raise ValueError("Noncontiguous registered station samples")
        paired = [association(a,b) for a,b in zip(rows,rows[1:])]
        phases = {}
        for name, group in [("stationaryCamera",paired[:44]),("movingCamera",paired[44:])]:
            gaps = [r["intervalMs"] for r in group]
            phases[name] = {"count": len(gaps), "fps": round(len(gaps)*1000/sum(gaps),3),
                            "p95Ms": quantile(gaps,.95), "p99Ms": quantile(gaps,.99)}
        laps.append({"lap": i, "slowIntervals": [r for r in paired if r["intervalMs"] > 33.333333 + .2],
                     "poses73to75": paired[72:75], "poses113to116": paired[112:116], "phases": phases})
    return {"source":station["settings"]["commit"], "entry":station["bundle"], "recipe":station["recipe"],
            "firstUpdateAfterReadyMs":round(frames[0]["start"]-station["settings"]["firstPlayableReadyAt"],3),
            "startup": {k:station["settings"][k] for k in ["firstDraw","settledDraw","windshieldPreparation"]},
            "allPoseFleetAndDetailFingerprintsMatched":True,"station":laps}


def tour_report(tour):
    first = tour["first"]
    return {"startToObserverCallbackMs":round(first["deliveredAt"]-tour["start"],3),
            "startToRafTimestampMs":round(first["raf"]-tour["start"],3),
            "rafTimestampToObserverCallbackMs":round(first["deliveredAt"]-first["raf"],3),
            "firstRecordedInterval":tour["diagnostics"]["telemetry"]["frames"][0],
            "longTasksDuringTour":tour["longTasks"], "startup":tour["startup"]}


if __name__ == "__main__":
    import sys
    station, tour = map(Path, sys.argv[1:])
    a,b=read(station),read(tour)
    if a["bundle"] != b["sha256"] or a["settings"]["commit"] != b["diagnostics"]["commit"]:
        raise ValueError("Mismatched station and tour source")
    print(json.dumps({**station_report(a),"separateOrdinaryV6":tour_report(b)},indent=2))
