"""Summarize a complete set of three cold/warm foreground navigations without profile files."""

import argparse
import json
from hashlib import sha256
from pathlib import Path
from statistics import median
from urllib.parse import urlsplit

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("capture", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
summary = json.loads((args.capture / "loading-summary.json").read_text())
receipt = {
    "bundle": summary["bundle"],
    "cache": summary["cache"],
    "systemVideoDrivers": summary["systemVideoDrivers"],
    "trials": [],
}
for cache in ["cold", "warm"]:
    for i in range(1, 4):
        raw = (args.capture / f"{cache}-{i}.json").read_bytes()
        record = json.loads(raw)
        assert (
            record["bundle"] == summary["bundle"]
            and record["condition"] == cache
            and record["pair"] == i
        )
        assert record["preset"] == "V3" and record["weather"] == "sunset"
        assert (
            len(record["firstDraw"]) == 1
            and record["firstDraw"][0]["detail"]["launchMeshes"] == 9
        )
        first = record["firstDraw"][0]
        groups = {}
        for resource in record["network"]:
            path = urlsplit(resource["url"]).path
            group = path.split("/")[2] if path.startswith("/assets/") else "document"
            if group.startswith("index-"):
                group = "bundle"
            stats = groups.setdefault(
                group, {"resources": 0, "encodedBytes": 0, "cached": 0}
            )
            stats["resources"] += 1
            stats["encodedBytes"] += resource.get("bytes", 0)
            stats["cached"] += int(resource["disk"] or resource["servedFromCache"])
        receipt["trials"].append(
            {
                "pair": i,
                "cache": cache,
                "sourceFileSha256": sha256(raw).hexdigest(),
                "browser": record["browser"],
                "adapter": record["driver"],
                "navigationMs": record["navigation"],
                "stagesMs": record["stages"],
                "preparationMs": record.get("resourcePreparation", []),
                "firstDrawStartMs": first["start"],
                "firstDrawValidatedMs": first["duration"],
                "interactiveMs": record["ready"],
                "encodedHttpBytes": record["networkBytes"],
                "resources": groups,
            }
        )
    trials = [r for r in receipt["trials"] if r["cache"] == cache]
    med = median(r["interactiveMs"] for r in trials)
    assert med == summary[cache + "MedianMs"]
    receipt[cache] = {
        "budgetMs": 45000 if cache == "cold" else 30000,
        "medianInteractiveMs": med,
        "medianFirstDrawValidatedMs": median(r["firstDrawValidatedMs"] for r in trials),
        "pass": summary[cache + "Pass"],
    }
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text(json.dumps(receipt, indent=2) + "\n")
