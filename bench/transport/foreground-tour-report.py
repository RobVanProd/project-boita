"""Publish native first/warmed route timings, every callback and the heavy 35–55 s section."""

import argparse
import csv
import gzip
import hashlib
import io
import json
import math
from pathlib import Path
import runpy

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("capture", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
scorer = runpy.run_path(str(Path(__file__).with_name("rolling-route.py")))
tolerance = scorer["TOLERANCE_MS"]


def quantile(values, q):
    return sorted(values)[math.ceil(len(values) * q) - 1]


def timing(values):
    return {
        k: quantile(values, q)
        for k, q in [("p50", 0.5), ("p95", 0.95), ("p99", 0.99), ("max", 1)]
    }


cadence = json.loads((args.capture / "empty-page.json").read_text())
report = {
    "timerToleranceMs": tolerance,
    "emptyPage": cadence,
    "emptyPageIntervalMs": timing(cadence["intervals"]),
    "runs": [],
}
args.output.mkdir(parents=True, exist_ok=True)
raw = io.StringIO(newline="")
writer = csv.writer(raw)
writer.writerow(
    ["traversal", "frame", "relativeEndMs", "intervalMs", "cpuUpdateMs", "cpuSubmitMs"]
)
windows = io.StringIO(newline="")
window_writer = csv.writer(windows)
window_writer.writerow(
    ["traversal", "fromMs", "untilMs", "count", "fps", "meanIntervalMs"]
)
for label in ["first", "warm-1", "warm-2"]:
    payload = (args.capture / ("tour-" + label + ".json")).read_bytes()
    run = json.loads(payload)
    assert (
        run["label"] == label
        and run["focused"]
        and run["visibility"] == "visible"
        and not run["focusChanges"]
    )
    if "bundle" not in report:
        report.update(
            bundle=run["sha256"],
            release=run["diagnostics"]["commit"],
            adapter=run["adapter"],
            browser=run["diagnostics"]["browser"],
            startup=run["startup"],
            readyAtNavigationMs=run["readyAt"],
        )
    assert report["bundle"] == run["sha256"]
    timed, score = scorer["score"](run)
    for w in timed:
        window_writer.writerow([label, *w])
    rows = run["diagnostics"]["telemetry"]["frames"]
    origin = rows[0]["timestampMs"] - rows[0]["intervalMs"]
    heavy = []
    for f in rows:
        relative = f["timestampMs"] - origin
        writer.writerow(
            [
                label,
                f["index"],
                round(relative, 3),
                round(f["intervalMs"], 3),
                round(f["cpuUpdateMs"], 3),
                round(f["cpuSubmitMs"], 3),
            ]
        )
        if 35000 <= relative < 55000:
            heavy.append(f)
    duration = sum(f["intervalMs"] for f in heavy)
    first_delay = run["first"]["deliveredAt"] - run["start"]
    report["runs"].append(
        {
            "kind": label,
            "rawSourceSha256": hashlib.sha256(payload).hexdigest(),
            "readyToStartMs": run["start"] - run["readyAt"]
            if label == "first"
            else None,
            "startToFirstCallbackDeliveredMs": first_delay,
            **score,
            "cpuUpdateMs": timing([f["cpuUpdateMs"] for f in rows]),
            "cpuSubmitMs": timing([f["cpuSubmitMs"] for f in rows]),
            "heavy": {
                "count": len(heavy),
                "durationMs": duration,
                "fps": 1000 * len(heavy) / duration,
                "intervalMs": timing([f["intervalMs"] for f in heavy]),
                "cpuSubmitMs": timing([f["cpuSubmitMs"] for f in heavy]),
            },
            "over50ms": [
                [
                    f["index"],
                    round(f["timestampMs"] - origin, 3),
                    round(f["intervalMs"], 3),
                ]
                for f in rows
                if f["intervalMs"] > 50 + tolerance + 1e-8
            ],
            "longTasks": run["longTasks"],
        }
    )
report["threeRunPacingPass"] = all(
    r["passWithDeclaredTimerTolerance"] for r in report["runs"]
)
report["firstTraversalOver100ms"] = report["runs"][0]["over100Ms"]
(args.output / "timing.json").write_text(json.dumps(report, indent=2) + "\n")
for name, stream in [("frames.csv.gz", raw), ("rolling-10s.csv.gz", windows)]:
    (args.output / name).write_bytes(gzip.compress(stream.getvalue().encode(), mtime=0))
