"""Hash every authoritative input and runtime readback in an exported fixture."""

import hashlib, json, sys
from pathlib import Path

root = Path(sys.argv[1])
bundle = Path(sys.argv[2]) if len(sys.argv) > 2 else None
for case in sorted(x for x in root.iterdir() if (x / "scene.json").is_file()):
    files = {}
    for p in sorted(case.iterdir()):
        if not p.is_file() or p.name == "sha256.json":
            continue
        with p.open("rb") as fp:
            files[p.name] = {
                "bytes": p.stat().st_size,
                "sha256": hashlib.file_digest(fp, "sha256").hexdigest(),
            }
    sky = json.loads((case / "scene.json").read_text(encoding="utf-8-sig"))["lighting"]["sky"]
    sky_path = Path(sky["path"])
    with sky_path.open("rb") as f:
        actual_sky = hashlib.file_digest(f, "sha256").hexdigest()
    if actual_sky.lower() != sky["sha256"].lower():
        raise ValueError("Source sky asset hash no longer matches fixture")
    out = {"files": files, "skySHA256": actual_sky}
    if bundle:
        with bundle.open("rb") as f:
            out["privateBundle"] = {
                "name": bundle.name,
                "sha256": hashlib.file_digest(f, "sha256").hexdigest(),
            }
    (case / "sha256.json").write_text(json.dumps(out, indent=2))
