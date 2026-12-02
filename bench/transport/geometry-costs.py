"""Compare native production draw submissions at the same five physical tour poses."""

import argparse
from collections import Counter
import json
from pathlib import Path


def collect(directory):
    raw = json.loads((directory / "geometry-census.json").read_text(encoding="utf8"))
    rows = []
    for shot in raw["shots"]:
        draws, triangles = Counter(), Counter()
        for row in shot["draws"]:
            obj = row.get("data") or {}
            owner = obj.get("owner", "unattributed")
            if owner == "Coastal traffic and parked vehicles":
                section = "Traffic shadows" if obj["shadow"] else "Traffic beauty"
            elif owner == "Coastal vegetation":
                section = "Vegetation"
            elif owner == "reflected traffic":
                section = "Wet road donors"
            else:
                section = "Remaining geometry and image passes"
            draws[section] += 1
            triangles[section] += row["triangles"]
        if (
            sum(draws.values()) != shot["app"]["drawCalls"]
            or sum(triangles.values()) != shot["app"]["triangles"]
        ):
            raise ValueError("Native commands differ from renderer statistics")
        rows.append(
            dict(seconds=shot["point"]["time"], draws=draws, triangles=triangles)
        )
    return dict(sha256=raw["sha256"], cases=rows)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("reference", type=Path)
    parser.add_argument("candidate", type=Path, nargs="?")
    args = parser.parse_args()
    output = dict(reference=collect(args.reference))
    if args.candidate:
        output["candidate"] = collect(args.candidate)
    for setting, sample in output.items():
        print(
            setting,
            "route s | draws | traffic shadows | traffic beauty | wet donors | vegetation | vegetation triangles",
        )
        for case in sample["cases"]:
            calls = case["draws"]
            print(
                case["seconds"],
                sum(calls.values()),
                calls["Traffic shadows"],
                calls["Traffic beauty"],
                calls["Wet road donors"],
                calls["Vegetation"],
                case["triangles"]["Vegetation"],
            )
    (args.candidate or args.reference).joinpath("geometry-costs.json").write_text(
        json.dumps(output, indent=2), encoding="utf8"
    )
