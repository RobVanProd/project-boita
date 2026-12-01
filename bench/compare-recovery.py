#!/usr/bin/env python3
r"""Package BIOTA's controlled native recovery comparison without changing claims.

Requires Python 3.10+, NumPy and Pillow. Example (from the project checkout):

  python bench/compare-recovery.py \
    --baseline /path/to/baseline/bench/results/csm-convergence-v0 \
    --fixed /path/to/fixed/bench/results/motion-fix-v0 \
    --baseline-command-file /path/to/observed-baseline-command.txt \
    --fixed-command-file /path/to/observed-fixed-command.txt \
    --baseline-published-commit FULL_SHA \
    --probe vegetation-motion=/path/to/fixed/bench/results/vegetation-motion \
    --probe custom-motion-audit=/path/to/fixed/bench/results/custom-motion-audit

The default output is public/evidence/recovery. The baseline must be the CSM-only
65-frame capture; fixed must contain corrected frames 16, 63, 64 and 65. Commands
are copied as observed-command records supplied by the caller, never executed or
inferred from missing diagnostic flags. --regions-json can replace the explicit
1080p regions below with [{"name": "...", "boundsPx": [left,top,right,bottom]}].

All differences use encoded PNG RGB code values (0..255), not linear radiance or
quality scores. No hardware FPS, motion-suite acceptance or reference-parity
claim can result from this script. Original diagnostics are copied byte-for-byte.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
from pathlib import Path, PurePosixPath
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone

import numpy as np
from PIL import Image, __version__ as pillow_version


DEFAULT_REGIONS = [
    {"name": "Full frame", "boundsPx": [0, 0, 1920, 1080]},
    {"name": "Right palm crowns", "boundsPx": [1560, 160, 1845, 410]},
    {"name": "Middle palm crown", "boundsPx": [1250, 210, 1445, 410]},
    {"name": "Left canopy", "boundsPx": [10, 250, 315, 435]},
    {"name": "Road and vehicle", "boundsPx": [700, 430, 1500, 1040]},
]
COMMIT_RE = re.compile(r"[0-9a-f]{40}")
SHA256_RE = re.compile(r"[0-9a-f]{64}")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def load_json(path: Path) -> dict:
    value = json.loads(path.read_text())
    if not isinstance(value, dict):
        raise ValueError(f"Expected a JSON object: {path}")
    return value


def git(repo: Path, *arguments: str, check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(["git", "-C", str(repo), *arguments], capture_output=True, check=check)


def repository_for(directory: Path, override: str | None = None) -> Path:
    location = Path(override).resolve() if override else directory
    return Path(git(location, "rev-parse", "--show-toplevel").stdout.decode().strip())


def safe_relative(value: str) -> str:
    path = PurePosixPath(value)
    if path.is_absolute() or not path.parts or ".." in path.parts or "\x00" in value:
        raise ValueError(f"Unsafe evidence-relative path: {value!r}")
    return path.as_posix()


def child_file(directory: Path, value: str) -> Path:
    path = (directory / safe_relative(value)).resolve()
    if not path.is_relative_to(directory.resolve()) or not path.is_file():
        raise ValueError(f"Evidence file is missing or outside its directory: {value}")
    return path


def commit_tree(repo: Path, commit: str) -> str:
    if not isinstance(commit, str) or not COMMIT_RE.fullmatch(commit):
        raise ValueError(f"A complete captured Git SHA is required, got {commit!r}")
    return git(repo, "rev-parse", f"{commit}^{{tree}}").stdout.decode().strip()


def tracked_files(repo: Path, commit: str) -> set[str]:
    raw = git(repo, "ls-tree", "-r", "--name-only", "-z", commit).stdout
    return {value.decode() for value in raw.split(b"\0") if value}


def audit_source(metadata: dict, repo: Path, *, full_capture: bool) -> dict:
    """Compare the captured bytes to Git objects, not today's edited source files."""
    commit = metadata.get("commit")
    tree = commit_tree(repo, commit)
    tracked = tracked_files(repo, commit)
    hashes = metadata.get("sourceHashes")
    if not isinstance(hashes, dict) or not hashes:
        raise ValueError("Capture/probe has no recorded source hashes")
    entries = []
    for filename, recorded in sorted(hashes.items()):
        filename = safe_relative(filename)
        digest_valid = isinstance(recorded, str) and SHA256_RE.fullmatch(recorded) is not None
        entry = {"path": filename, "recordedSha256": recorded, "trackedAtCapturedCommit": filename in tracked}
        if filename in tracked:
            content = git(repo, "show", f"{commit}:{filename}").stdout
            expected = hashlib.sha256(content).hexdigest()
            entry.update({"commitSha256": expected, "matches": digest_valid and recorded == expected})
        else:
            entry.update({"commitSha256": None, "matches": False})
        entries.append(entry)
    after = metadata.get("sourceHashesAtEnd", metadata.get("sourceHashesAfter"))
    after_available = isinstance(after, dict)
    after_changes = [] if not after_available else [
        filename for filename in sorted(set(hashes) | set(after)) if hashes.get(filename) != after.get(filename)
    ]
    required = set()
    if full_capture:
        required = {p for p in tracked if p.startswith("src/") or p.startswith("bench/")}
        required.update({"package.json", "package-lock.json", "assets/materials.json",
                         "public/assets/vehicles/carconcept/asset-manifest.json",
                         "public/assets/vegetation/island_tree_02/asset-manifest.json"} & tracked)
    missing = sorted(required - set(hashes))
    claimed_changes = metadata.get("sourceChangedDuringRun", metadata.get("changedSources"))
    commit_unchanged = metadata.get("commitAtEnd") == commit if "commitAtEnd" in metadata else None
    matches = all(entry["matches"] for entry in entries) and not missing
    stable = after_available and not after_changes and claimed_changes == []
    complete = matches and (not full_capture or (
        stable and commit_unchanged and metadata.get("sourceAuditComplete") is True))

    # This audit records the current checkout status separately. It cannot turn
    # an unrecorded historical status into a clean capture claim.
    current_status = [entry.decode() for entry in git(repo, "status", "--porcelain=v1", "--untracked-files=all", "-z").stdout.split(b"\0") if entry]
    ignore = git(repo, "show", f"{commit}:.gitignore", check=False)
    ignore_lines = ignore.stdout.decode().splitlines() if ignore.returncode == 0 else []
    symlink = repo / "node_modules"
    ignored_now = git(repo, "check-ignore", "--no-index", "node_modules", check=False).returncode == 0
    only_symlink = current_status == ["?? node_modules"] and symlink.is_symlink()
    symlink_explanation = None
    if metadata.get("sourceDirty") is True and only_symlink and "node_modules/" in ignore_lines and not ignored_now:
        symlink_explanation = (
            "At report time the captured checkout has exactly one dirty-status entry: an untracked node_modules symlink. "
            "The captured commit ignores node_modules/ as a directory; that pattern does not ignore this symlink. "
            "This reproduces the reported dirty flag, while the separately listed captured source hashes match Git. "
            "The capture did not save its full historical status listing, so its original dirty/clean flags remain unchanged."
        )
    return {
        "capturedCommit": commit, "capturedTree": tree, "repositoryAtAudit": str(repo),
        "recordedSourceDirty": metadata.get("sourceDirty"), "recordedSourceDirtyAtEnd": metadata.get("sourceDirtyAtEnd"),
        "recordedCleanSourceCommitEvidence": metadata.get("cleanSourceCommitEvidence"),
        "trackedSourceMatchesCapturedCommit": matches, "recordedSourceFileCount": len(entries),
        "requiredSourceHashesMissing": missing, "files": entries,
        "endHashesRecorded": after_available, "hashChangesObserved": after_changes if after_available else None,
        "recordedChangedSourcePaths": claimed_changes, "commitUnchangedDuringCapture": commit_unchanged,
        "sourceStableAccordingToRecordedHashAudit": stable if after_available else None,
        "auditPassed": bool(complete),
        "auditScope": "All tracked src/ and bench/ files plus configuration/asset registers" if full_capture else "Only the source files explicitly hashed by this probe; not a complete dependency-closure audit",
        "currentCheckoutStatusAtReportTime": current_status,
        "currentNodeModulesIsSymlink": symlink.is_symlink(),
        "currentDirtyStateExplainedOnlyByNodeModulesSymlink": bool(only_symlink and not ignored_now),
        "dirtyFlagExplanation": symlink_explanation,
    }


def published_equivalent(repo: Path, captured: str, published: str | None) -> dict | None:
    if not published:
        return None
    first = commit_tree(repo, captured)
    second = commit_tree(repo, published)
    if first != second:
        raise ValueError("Claimed published baseline commit has a different Git tree")
    return {"capturedCommit": captured, "publishedCommit": published, "capturedTree": first,
            "publishedTree": second, "exactTreeEqualityVerified": True}


def observed_command(path: Path, repo: Path, capture_dir: Path, metadata: dict) -> dict:
    text = path.read_text().strip()
    if not text:
        raise ValueError(f"Empty observed-command record: {path}")
    tokens = shlex.split(text)
    if "bench/offscreen.ts" not in tokens:
        raise ValueError("Observed capture command must identify bench/offscreen.ts")
    options = dict(token[2:].split("=", 1) if "=" in token else (token[2:], "true")
                   for token in tokens if token.startswith("--"))
    mismatches = []
    for key in ["preset", "weather", "quality", "width", "height", "frames", "time"]:
        if key in options and str(metadata.get(key)) != options[key]:
            # JSON 42.0 and command 42 express the same numeric setting.
            same_number = False
            try:
                same_number = float(metadata.get(key)) == float(options[key])
            except (ValueError, TypeError):
                pass
            if not same_number:
                mismatches.append({"setting": key, "command": options[key], "metadata": metadata.get(key)})
    if "out" in options and (repo / options["out"]).resolve() != capture_dir.resolve():
        mismatches.append({"setting": "out", "command": options["out"], "captureDirectory": str(capture_dir)})
    return {"recordKind": "Caller-supplied observed session command; not reconstructed or executed by this script",
            "command": text, "workingDirectory": str(repo), "recordFileSha256": sha256(path),
            "diagnosticFlagExplicitInCommand": "diagnostic" in options,
            "metadataDiagnosticField": metadata.get("diagnostic"), "explicitSettingMismatches": mismatches,
            "matchesExplicitMetadataSettings": not mismatches}


def validate_capture(metadata: dict, label: str) -> None:
    if metadata.get("status") != "RENDERED" or metadata.get("stage") != "complete":
        raise ValueError(f"{label} capture is not a completed clean render: {metadata.get('status')}")
    if metadata.get("evidenceClass") != "SOFTWARE_DIAGNOSTIC":
        raise ValueError(f"{label} capture must retain SOFTWARE_DIAGNOSTIC classification")
    for key in ["shaderErrors", "geometryErrors", "assetErrors"]:
        if metadata.get(key):
            raise ValueError(f"{label} capture reports {key}; retain its diagnostics and resolve before packaging a comparison")
    if metadata.get("motionStep") != 0:
        raise ValueError(f"{label} must be a fixed-time capture")
    if int(metadata.get("frames", 0)) < 65:
        raise ValueError(f"{label} does not contain the required 65 rendered frames")


def selected_frame(directory: Path, metadata: dict, number: int) -> tuple[Path, dict]:
    for frame in metadata.get("frameSequence", []):
        if frame.get("frameNumber", frame.get("index", -1) + 1) == number and frame.get("image"):
            return child_file(directory, frame["image"]), frame
    raise ValueError(f"Frame {number} was not saved in {directory}")


def load_rgb(path: Path, size: tuple[int, int]) -> np.ndarray:
    with Image.open(path) as image:
        if image.format != "PNG" or image.size != size:
            raise ValueError(f"Unexpected capture format/dimensions for {path}: {image.format} {image.size}")
        return np.asarray(image.convert("RGB"), dtype=np.uint8).copy()


def regions_for(path: Path | None, size: tuple[int, int]) -> list[dict]:
    if path is None:
        if size != (1920, 1080):
            raise ValueError("Default regions are explicitly 1920x1080; supply --regions-json for another output size")
        regions = DEFAULT_REGIONS
    else:
        regions = json.loads(path.read_text())
    if not isinstance(regions, list) or not regions:
        raise ValueError("At least one explicit image region is required")
    for region in regions:
        bounds = region.get("boundsPx") if isinstance(region, dict) else None
        if not isinstance(region, dict) or not isinstance(region.get("name"), str) or not isinstance(bounds, list) or len(bounds) != 4 or any(type(n) is not int for n in bounds):
            raise ValueError("Regions need a name and four integer boundsPx coordinates")
        x0, y0, x1, y1 = bounds
        if not (0 <= x0 < x1 <= size[0] and 0 <= y0 < y1 <= size[1]):
            raise ValueError(f"Region exceeds the image: {region}")
    return regions


def region_metrics(first: np.ndarray, second: np.ndarray, regions: list[dict], changed_threshold: int) -> list[dict]:
    if first.shape != second.shape or first.ndim != 3 or first.shape[2] != 3:
        raise ValueError("Image differences require equal-sized RGB images")
    difference = np.abs(first.astype(np.int16) - second.astype(np.int16)).astype(np.uint8)
    result = []
    for region in regions:
        x0, y0, x1, y1 = region["boundsPx"]
        delta = difference[y0:y1, x0:x1]
        histogram = np.bincount(delta.reshape(-1), minlength=256)
        rank = math.ceil(.95 * delta.size)
        p95 = int(np.searchsorted(np.cumsum(histogram), rank, side="left"))
        changed = int(np.count_nonzero(np.max(delta, axis=2) > changed_threshold))
        pixels = int(delta.shape[0] * delta.shape[1])
        result.append({"name": region["name"], "boundsPx": list(region["boundsPx"]), "pixelCount": pixels,
                       "meanAbsoluteDifference": float(np.mean(delta, dtype=np.float64)),
                       "p95AbsoluteDifference": p95, "maxAbsoluteDifference": int(delta.max()),
                       "changedPixelCount": changed, "changedPixelFraction": changed / pixels,
                       "changedPixelThreshold": changed_threshold})
    return result


def compare_configuration(before: dict, fixed: dict, before_command: dict, fixed_command: dict, frames: dict) -> dict:
    keys = ["width", "height", "internalWidth", "internalHeight", "preset", "weather", "quality", "time",
            "warmupFrames", "skyOnly", "motionStep", "camera", "exposure", "renderSettings", "adapter", "nativeIcd"]
    differences = [{"setting": key, "baseline": before.get(key), "fixed": fixed.get(key)}
                   for key in keys if before.get(key) != fixed.get(key)]
    for key in ["time", "cameraPosition", "cameraQuaternion", "renderedFramesIncludingWarmup"]:
        if frames["before65"].get(key) != frames["fixed65"].get(key):
            differences.append({"setting": f"frame65.{key}", "baseline": frames["before65"].get(key), "fixed": frames["fixed65"].get(key)})
    if before_command["diagnosticFlagExplicitInCommand"] != fixed_command["diagnosticFlagExplicitInCommand"]:
        differences.append({"setting": "observed command --diagnostic", "baseline": before_command["diagnosticFlagExplicitInCommand"], "fixed": fixed_command["diagnosticFlagExplicitInCommand"]})
    fixed_frames_match = all(all(frames[key].get(field) == frames["fixed65"].get(field)
                                for field in ["time", "cameraPosition", "cameraQuaternion"])
                             for key in ["fixed16", "fixed63", "fixed64"])
    return {"equalFrameComparisonSettingsMatch": not differences, "differences": differences,
            "fixedSequenceCameraAndTimeMatch": fixed_frames_match,
            "checkedSettings": keys, "missingHistoricalDiagnosticFlagNotInferred": True}


def probe_records(arguments: list[str], expected_commit: str) -> list[dict]:
    probes = []
    seen = set()
    for argument in arguments:
        if "=" not in argument:
            raise ValueError("--probe expects a name=directory argument")
        name, location = argument.split("=", 1)
        if not re.fullmatch(r"[a-zA-Z0-9_-]+", name) or name in seen:
            raise ValueError("Probe names must be unique filename-safe labels")
        seen.add(name)
        directory = Path(location).resolve()
        repo = repository_for(directory)
        files = sorted(p for p in directory.rglob("*") if p.is_file() and (p.suffix == ".json" or ".wgsl" in p.name))
        if not files:
            raise ValueError(f"No JSON/WGSL probe evidence in {directory}")
        audits = []
        for file in files:
            if not file.resolve().is_relative_to(directory):
                raise ValueError(f"Probe artifact leaves its evidence directory: {file}")
            if file.suffix != ".json":
                continue
            data = load_json(file)
            if "sourceHashes" not in data:
                continue
            audit = audit_source(data, repo, full_capture=False)
            status_passed = data.get("status") in {"PASS", "PASSED"} and data.get("passed") is not False and not data.get("errors")
            if isinstance(data.get("cases"), list):
                status_passed = status_passed and bool(data["cases"]) and all(case.get("passed") is True for case in data["cases"])
            audits.append({"file": file.relative_to(directory).as_posix(), "reportedStatus": data.get("status"),
                           "reportedSourceDirty": data.get("sourceDirty"), "matchesFixedCaptureCommit": data.get("commit") == expected_commit,
                           "reportedCasesPassed": bool(status_passed), "sourceAudit": audit})
        if not audits:
            raise ValueError(f"Probe has no auditable result JSON: {directory}")
        probes.append({"name": name, "directory": directory, "files": files, "results": audits,
                       "auditPassed": all(a["reportedCasesPassed"] and a["matchesFixedCaptureCommit"] and a["sourceAudit"]["auditPassed"] for a in audits)})
    return probes


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--baseline", type=Path, required=True)
    parser.add_argument("--fixed", type=Path, required=True)
    parser.add_argument("--baseline-repo")
    parser.add_argument("--fixed-repo")
    parser.add_argument("--baseline-command-file", type=Path, required=True)
    parser.add_argument("--fixed-command-file", type=Path, required=True)
    parser.add_argument("--baseline-published-commit")
    parser.add_argument("--probe", action="append", default=[], metavar="NAME=DIRECTORY")
    parser.add_argument("--regions-json", type=Path)
    parser.add_argument("--changed-threshold", type=int, default=0, help="A pixel changes when any encoded RGB channel differs by more than this 0..255 value")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "public/evidence/recovery")
    args = parser.parse_args()
    if not 0 <= args.changed_threshold <= 255:
        parser.error("--changed-threshold must lie from 0 to 255")
    before_dir, fixed_dir, output = args.baseline.resolve(), args.fixed.resolve(), args.output.resolve()
    before, fixed = load_json(before_dir / "diagnostics.json"), load_json(fixed_dir / "diagnostics.json")
    validate_capture(before, "Baseline"); validate_capture(fixed, "Corrected")
    before_repo, fixed_repo = repository_for(before_dir, args.baseline_repo), repository_for(fixed_dir, args.fixed_repo)
    before_audit = audit_source(before, before_repo, full_capture=True)
    fixed_audit = audit_source(fixed, fixed_repo, full_capture=True)
    equivalent = published_equivalent(before_repo, before["commit"], args.baseline_published_commit)
    before_command = observed_command(args.baseline_command_file, before_repo, before_dir, before)
    fixed_command = observed_command(args.fixed_command_file, fixed_repo, fixed_dir, fixed)
    selected = {"before65": selected_frame(before_dir, before, 65)}
    selected.update({f"fixed{n}": selected_frame(fixed_dir, fixed, n) for n in [16, 63, 64, 65]})
    frames = {key: value[1] for key, value in selected.items()}
    settings = compare_configuration(before, fixed, before_command, fixed_command, frames)
    size = (int(fixed["width"]), int(fixed["height"]))
    images = {key: load_rgb(value[0], size) for key, value in selected.items()}
    regions = regions_for(args.regions_json, size)
    names = {"before65": "before-frame65.png", **{f"fixed{n}": f"after-frame{n}.png" for n in [16, 63, 64, 65]}}
    definitions = [
        ("before65", "fixed65", "Before65 / corrected65", "Equal-frame comparison of the instance motion correction; shared CSM fix"),
        ("fixed16", "fixed65", "Corrected16 / corrected65", "Effect of additional temporal settling in the corrected renderer"),
        ("fixed63", "fixed64", "Corrected63 / corrected64", "Late fixed-time residual; jitter, GI sampling and history can all change pixels"),
        ("fixed64", "fixed65", "Corrected64 / corrected65", "Late fixed-time residual; not a motion-sequence acceptance test"),
        ("fixed63", "fixed65", "Corrected63 / corrected65", "Late fixed-time residual over two rendered frames"),
    ]
    comparisons = [{"label": label, "purpose": purpose, "firstImage": names[first], "secondImage": names[second],
                    "settingsMatched": settings["equalFrameComparisonSettingsMatch"] if first == "before65" else settings["fixedSequenceCameraAndTimeMatch"],
                    "regions": region_metrics(images[first], images[second], regions, args.changed_threshold)}
                   for first, second, label, purpose in definitions]
    probes = probe_records(args.probe, fixed["commit"])
    audited = before_audit["auditPassed"] and fixed_audit["auditPassed"] and all(p["auditPassed"] for p in probes)
    audited = audited and settings["equalFrameComparisonSettingsMatch"] and settings["fixedSequenceCameraAndTimeMatch"]
    audited = audited and before_command["matchesExplicitMetadataSettings"] and fixed_command["matchesExplicitMetadataSettings"]
    report = {
        "schemaVersion": 1, "generatedAt": datetime.now(timezone.utc).isoformat(),
        "evidenceClass": "SOFTWARE_DIAGNOSTIC", "status": "COMPARISON_RECORDED" if audited else "COMPARISON_REQUIRES_AUDIT",
        "hardwareGate": "BLOCKED", "realtimePerformance": None, "parity": "UNVERIFIED", "motionSuitePassed": False,
        "baselineCommit": args.baseline_published_commit or before["commit"], "fixedCommit": fixed["commit"],
        "baselineCapturedCommit": before["commit"], "baselinePublishedEquivalent": equivalent,
        "baselineCleanSourceCommitEvidence": before.get("cleanSourceCommitEvidence") is True,
        "fixedCleanSourceCommitEvidence": fixed.get("cleanSourceCommitEvidence") is True,
        "cleanSourceCommitEvidence": before.get("cleanSourceCommitEvidence") is True and fixed.get("cleanSourceCommitEvidence") is True,
        "trackedSourceAuditPassed": bool(audited),
        "capture": {key: fixed.get(key) for key in ["width", "height", "internalWidth", "internalHeight", "preset", "weather", "time", "quality", "exposure", "camera", "renderSettings", "adapter", "nativeIcd"]},
        "configurationComparison": settings, "commands": {"baseline": before_command, "fixed": fixed_command},
        "provenance": {"baseline": before_audit, "fixed": fixed_audit},
        "imageDefinitions": {key: {"file": names[key], "sourceFrame": frame} for key, frame in frames.items()},
        "metricUnits": "Absolute encoded PNG RGB code-value differences, 0..255; alpha ignored",
        "metricDefinitions": {
            "meanAbsoluteDifference": "Mean absolute difference over every RGB channel in the region",
            "p95AbsoluteDifference": "Nearest-rank 95th percentile of absolute individual RGB-channel differences",
            "maxAbsoluteDifference": "Maximum absolute individual RGB-channel difference",
            "changedPixelFraction": "Fraction of pixels where any RGB channel differs by more than changedPixelThreshold",
            "boundsPx": "[left, top, right, bottom], integer pixel bounds; right and bottom excluded; no masks or rescaling",
            "interpretation": "These are image differences, not quality scores. Smaller differences do not prove better imagery or convergence.",
        },
        "comparisons": comparisons, "regions": regions, "probes": [], "artifacts": [], "undistributedArtifacts": [],
        "limitations": [
            "Native SwiftShader/Dawn software renders do not measure hardware or interactive browser performance.",
            "Legacy renderInfo.calls in preserved native diagnostics counts lifetime render invocations, not per-frame draw calls.",
            "A fixed-time still sequence cannot establish stability under moving cameras, changing wind or disocclusions.",
            "TRAA jitter and SSGI sampling change between frames; residual image differences mix those effects with temporal history.",
            "Original sourceDirty and cleanSourceCommitEvidence flags are preserved; independent tracked-source audits do not rewrite them.",
            "Native probe source audits cover their recorded files; a missing end hash audit remains unavailable.",
            "No reference-game images, parity rating or quality score are included.",
        ],
        "generator": {"file": "bench/compare-recovery.py", "sha256": sha256(Path(__file__)),
                      "argv": sys.argv, "python": sys.version, "numpy": np.__version__, "pillow": pillow_version},
    }
    # The full scene exports are large and unnecessary for inspecting this
    # focused image comparison. Preserve their identity without shipping copies.
    for label, directory, metadata in [("baseline", before_dir, before), ("fixed", fixed_dir, fixed)]:
        manifest = metadata.get("sceneManifest", {})
        if isinstance(manifest, dict) and manifest.get("file"):
            source = child_file(directory, manifest["file"])
            report["undistributedArtifacts"].append({"capture": label, "file": manifest["file"],
                "kind": "full-scene-manifest", "bytes": source.stat().st_size, "sha256": sha256(source),
                "distributed": False, "capturedCommit": metadata["commit"],
                "reproduction": "Regenerate from the pinned captured source with its recorded command; the raw local manifest is not distributed in this focused bundle."})
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".recovery-evidence-", dir=output.parent) as temporary:
        stage = Path(temporary)

        def copy_artifact(source: Path, relative: str, kind: str) -> None:
            destination = stage / safe_relative(relative)
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, destination)
            report["artifacts"].append({"file": relative, "kind": kind, "bytes": destination.stat().st_size,
                                        "sha256": sha256(destination), "source": str(source)})

        for key, (source, _) in selected.items():
            copy_artifact(source, names[key], "native-rendered-image")
        copy_artifact(before_dir / "diagnostics.json", "diagnostics/baseline.json", "original-native-diagnostics")
        copy_artifact(fixed_dir / "diagnostics.json", "diagnostics/corrected.json", "original-native-diagnostics")
        copy_artifact(args.baseline_command_file, "commands/baseline.txt", "observed-session-command")
        copy_artifact(args.fixed_command_file, "commands/corrected.txt", "observed-session-command")
        for probe in probes:
            for source in probe["files"]:
                copy_artifact(source, f"probes/{probe['name']}/{source.relative_to(probe['directory']).as_posix()}", "original-native-probe")
            report["probes"].append({"name": probe["name"], "auditPassed": probe["auditPassed"], "results": probe["results"]})
        # Preserve the original CSM-stage 16-frame capture for audit only when
        # present; it is deliberately not one of the review page's three images.
        try:
            original16, _ = selected_frame(before_dir, before, 16)
            copy_artifact(original16, "audit/csm-only-frame16.png", "supporting-CSM-stage-image")
        except ValueError:
            pass
        (stage / "report.json").write_text(json.dumps(report, indent=2, allow_nan=False) + "\n")
        output.mkdir(parents=True, exist_ok=True)
        # Publish the manifest last; never write a success record before its
        # copied images, original diagnostics and shader evidence are available.
        staged = sorted(p for p in stage.rglob("*") if p.is_file() and p != stage / "report.json")
        for source in staged:
            destination = output / source.relative_to(stage)
            destination.parent.mkdir(parents=True, exist_ok=True)
            os.replace(source, destination)
        os.replace(stage / "report.json", output / "report.json")
    print(json.dumps({"output": str(output), "status": report["status"], "trackedSourceAuditPassed": bool(audited),
                      "baselineCleanSourceCommitEvidence": report["baselineCleanSourceCommitEvidence"],
                      "fixedCleanSourceCommitEvidence": report["fixedCleanSourceCommitEvidence"],
                      "artifacts": len(report["artifacts"]), "comparisons": len(comparisons)}))
    return 0 if audited else 2


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        print(f"Evidence packaging failed: {error}", file=sys.stderr)
        raise SystemExit(1)
