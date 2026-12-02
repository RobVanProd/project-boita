"""Compare full, uninterrupted V6 tours and their previously localized first-visibility hitches."""

import argparse
import json
import math
from pathlib import Path


def summarize(filename):
    run = json.loads(filename.read_text(encoding="utf8"))
    telemetry = run["diagnostics"]["telemetry"]
    frames = telemetry["frames"]
    if (
        run["errors"]
        or telemetry["elapsedMs"] < 60000
        or telemetry["invalidSamples"]
        or telemetry["droppedSamples"]
    ):
        raise ValueError(f"Invalid sustained tour {filename}")
    start = frames[0]["timestampMs"]
    items = []
    for i, frame in enumerate(frames):
        items.append(
            {
                "at": (frame["timestampMs"] - start) / 1000,
                "submit": frame["cpuSubmitMs"],
                "update": frame["cpuUpdateMs"],
                "followingInterval": frames[i + 1]["intervalMs"]
                if i + 1 < len(frames)
                else None,
            }
        )
    windows = {}
    for label, minimum, maximum in [
        ("reflection", 30.85, 31.55),
        ("van", 33.15, 33.90),
        ("wholeTour", 0, 61),
    ]:
        selected = [x for x in items if minimum <= x["at"] < maximum]
        ranked = sorted(selected, key=lambda x: x["submit"])
        windows[label] = {
            "range": [minimum, maximum],
            "n": len(ranked),
            "p50Submit": ranked[(len(ranked) - 1) // 2]["submit"],
            "p95Submit": ranked[math.ceil(len(ranked) * 0.95) - 1]["submit"],
            "slowestSubmission": ranked[-1],
        }
    return {
        "sha256": run["sha256"],
        "frames": len(frames),
        "adapter": run["adapter"],
        "resolution": [run["width"], run["height"]],
        "weather": run["weather"],
        "warmupSeconds": run["warmupSeconds"],
        "loading": run.get("loading"),
        "allFrameIntervals": telemetry["frameIntervalMs"],
        "allSubmit": telemetry["cpuSubmitMs"],
        "windows": windows,
        "stalls": run["summary"]["stallsOver100"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ["reference", "candidate", "output"]:
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    reference, candidate = [summarize(p) for p in [args.reference, args.candidate]]
    for key in ["adapter", "resolution", "weather", "warmupSeconds"]:
        if reference[key] != candidate[key]:
            raise ValueError(f"Unmatched {key}")
    result = {"reference": reference, "candidate": candidate}
    args.output.write_text(json.dumps(result, indent=2))
    for kind, data in result.items():
        print(
            kind,
            data["frames"],
            {
                k: (
                    round(v["slowestSubmission"]["submit"], 2),
                    round(v["slowestSubmission"]["at"], 3),
                )
                for k, v in data["windows"].items()
            },
        )


if __name__ == "__main__":
    main()
