"""Compare matched public-world frames and summarize native GPU timestamp runs."""

import argparse, hashlib, json, os, subprocess
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont


def read_json(f):
    return json.loads(f.read_text(encoding="utf-8-sig"))

def capture_files(folder, *modes):
    return sorted(f for mode in modes for f in folder.glob(f"{mode}-*.json") if f.name != "timing-summary.json")


def font(size, bold=False):
    for name in (
        ("segoeuib.ttf" if bold else "segoeui.ttf"),
        ("DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"),
    ):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


def gpu(root):
    samples = {}
    for f in capture_files(root, "timing", "paired"):
        r = read_json(f)
        for shot in r["shots"]:
            frames = shot.get("frames", [])
            if not frames:
                continue
            key = (r["weather"], shot["view"])
            samples.setdefault(key, []).extend(frames)
    result = {}
    for (weather, view), rows in samples.items():
        ms = np.array([r["passMs"] for r in rows])
        span = np.array([r["gpuSpanMs"] for r in rows])
        p = np.array([r["passCount"] for r in rows])
        result[f"{weather}/{view}"] = {
            "frames": len(ms),
            "observedTimestampStepNs": int(
                np.gcd.reduce(np.rint(ms * 1e6).astype(np.int64))
            ),
            "passesPerFrame": round(float(np.median(p)), 1),
            "passSumP50ms": round(float(np.median(ms)), 3),
            "passSumP95ms": round(float(np.percentile(ms, 95)), 3),
            "GPUtimelineSpanP50ms": round(float(np.median(span)), 3),
        }
    return result


def temporal_residual(frames):
    # Dense bidirectional flow excludes disoccluded surfaces. View-dependent
    # reflections, moving water and shading are still genuine scene changes.
    import cv2

    cv2.setNumThreads(1)
    h, w = frames[0].shape
    X, Y = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    errors = []
    for a, b in zip(frames, frames[1:]):
        ab = cv2.calcOpticalFlowFarneback(a, b, None, 0.5, 3, 15, 3, 5, 1.2, 0)
        ba = cv2.calcOpticalFlowFarneback(b, a, None, 0.5, 3, 15, 3, 5, 1.2, 0)
        x = X + ba[..., 0]
        y = Y + ba[..., 1]
        forward = cv2.remap(ab, x, y, cv2.INTER_LINEAR)
        mask = (
            (x >= 1)
            & (x < w - 1)
            & (y >= 1)
            & (y < h - 1)
            & (np.linalg.norm(ba + forward, axis=2) < 1)
        )
        if mask.sum() < 2000:
            continue
        predicted = cv2.remap(a, x, y, cv2.INTER_LINEAR)
        residual = np.abs(predicted.astype(float) - b)
        errors.append(
            [np.mean(residual[mask]), np.mean(residual[mask] > 12), mask.mean()]
        )
    v = np.array(errors)
    return {
        "workResolution": [w, h],
        "qualifiedPairs": len(v),
        "consistentAreaMean": round(float(v[:, 2].mean()), 4),
        "matchedPixelMAEFrameP50P95Max": np.round(
            np.percentile(v[:, 0], [50, 95, 100]), 3
        ).tolist(),
        "matchedAreaErrorAbove12FrameP50P95": np.round(
            np.percentile(v[:, 1], [50, 95]), 4
        ).tolist(),
    }


def movies(root, segment="V6"):
    stats = {}
    for f in sorted(root.glob(f"{segment}-*.webm")):
        cond = f.stem.split("-")[1]
        data = json.loads(
            subprocess.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-select_streams",
                    "v",
                    "-show_entries",
                    "frame=best_effort_timestamp_time",
                    "-of",
                    "json",
                    str(f),
                ]
            )
        )
        pts = [float(a["best_effort_timestamp_time"]) for a in data["frames"]]
        dt = np.diff(pts) * 1000
        dec = subprocess.check_output(
            [
                "ffmpeg",
                "-v",
                "error",
                "-i",
                str(f),
                "-vf",
                "scale=384:216",
                "-f",
                "rawvideo",
                "-pix_fmt",
                "gray",
                "-vsync",
                "0",
                "-",
            ]
        )
        frames = np.frombuffer(dec, dtype=np.uint8).reshape(-1, 216, 384)
        if len(frames) != len(pts):
            raise ValueError("Decoded frame count mismatch")
        live = read_json(root / ("motion-" + cond + ".json"))["shots"][0]
        tele = live["telemetry"]
        lum = np.mean(frames, axis=(1, 2))
        delta = np.abs(np.diff(frames.astype("int16"), axis=0)).mean(axis=(1, 2))
        stats[cond] = {
            "motionCompensated": temporal_residual(frames),
            "decodedFrames": len(pts),
            "distinctDownsampledFrames": len(
                {hashlib.sha256(im).digest() for im in frames}
            ),
            "spanSec": round(pts[-1] - pts[0], 3),
            "PTSintervalMsP50P95Max": np.round(
                np.percentile(dt, [50, 95, 100]), 2
            ).tolist(),
            "blackFrames": int(np.sum((lum < 3) & (frames.max(axis=(1, 2)) < 24))),
            "adjacentLumaMAEP50P95Max": np.round(
                np.percentile(delta, [50, 95, 100]), 2
            ).tolist(),
            "framesWithLessThanOneGreyLevelMeanChange": int(np.sum(delta < 1)),
            "renderFrameIntervalMs": tele["frameIntervalMs"],
            "simulationStart": round(live["worldStart"], 3),
            "simulationEnd": round(live["worldEnd"], 3),
        }
        th = Image.new("RGB", (800, 4 * 248), (22, 29, 29))
        draw = ImageDraw.Draw(th)
        for i, t in enumerate(np.linspace(0, pts[-1], 8)):
            j = np.argmin(np.abs(np.asarray(pts) - t))
            x = (i % 2) * 400
            y = (i // 2) * 248
            color = subprocess.check_output(
                [
                    "ffmpeg",
                    "-v",
                    "error",
                    "-ss",
                    str(max(0, min(t, pts[-1] - 0.15))),
                    "-i",
                    str(f),
                    "-frames:v",
                    "1",
                    "-vf",
                    "scale=400:225",
                    "-f",
                    "rawvideo",
                    "-pix_fmt",
                    "rgb24",
                    "-",
                ]
            )
            if len(color) == 400 * 225 * 3:
                th.paste(Image.frombytes("RGB", (400, 225), color), (x, y))
            draw.text((x + 8, y + 225), f"{pts[j]:.2f} s", font=font(17), fill="white")
        th.save(root / f"{segment}-{cond}-filmstrip.jpg", quality=93)
    return stats


def comparison(before, after, out):
    conditions = ["noon", "sunset", "overcast", "wet"]
    chart = {}
    for view in ("V2", "V4"):
        sheet = Image.new("RGB", (2 * 640 + 23, 4 * (360 + 32) + 38), (25, 33, 33))
        draw = ImageDraw.Draw(sheet)
        for i, title in enumerate(("Frozen baseline", "Revised world")):
            draw.text((9 + i * 646, 7), title, font=font(18, True), fill="white")
        for j, weather in enumerate(conditions):
            images = []
            for i, d in enumerate((before, after)):
                src = d / f"{view}-{weather}.png"
                im = Image.open(src).convert("RGB")
                images.append(np.asarray(im, dtype=float))
                x = 8 + i * 646
                y = 35 + j * 392
                sheet.paste(im.resize((640, 360), Image.Resampling.LANCZOS), (x, y))
                draw.text(
                    (x + 3, y + 365),
                    weather.capitalize() + "  /  " + view,
                    font=font(16),
                    fill="#cfddd7",
                )
            a, b = images
            delta = np.abs(a - b).mean(2)
            la = a @ np.array([0.2126, 0.7152, 0.0722])
            lb = b @ np.array([0.2126, 0.7152, 0.0722])
            chart[f"{weather}/{view}"] = {
                "rgbDisplayMAE": round(float(delta.mean()), 3),
                "fractionPixelsMeanRGBChangeAbove8": round(
                    float((delta > 8).mean()), 4
                ),
                "displayLumaMeansBeforeAfter": np.round(
                    [la.mean(), lb.mean()], 2
                ).tolist(),
                "blackOrClippedWhiteFractionsBeforeAfter": [
                    [
                        round(float((g < 3).mean()), 5),
                        round(float((g > 252).mean()), 5),
                    ]
                    for g in [la, lb]
                ],
            }
        sheet.save(out / (view + "-four-weather.jpg"), quality=93, subsampling=0)
    return chart


def split_screen(before, after, out, weather, times, segment="V6"):
    # Match the route's simulation start in both real-time recordings. The raw
    # media keep their native PTS. Only the review copy receives a constant rate.
    starts = [times[d.name][weather]["simulationStart"] for d in (before, after)]
    common_start = max(starts)
    title = Image.new("RGB", (1280, 32), (25, 33, 33))
    draw = ImageDraw.Draw(title)
    for i, text in enumerate(("Frozen baseline", "Revised world")):
        draw.text((10 + i * 640, 3), text, fill="white", font=font(17, True))
    header = out / f"{segment}-labels.png"
    title.save(header)
    cmd = ["ffmpeg", "-v", "error", "-y"]
    for directory, start in zip((before, after), starts):
        cmd += [
            "-ss",
            f"{common_start - start:.4f}",
            "-i",
            str(directory / f"{segment}-{weather}.webm"),
        ]
    cmd += [
        "-i",
        str(header),
        "-filter_complex",
        "[0:v]setpts=PTS-STARTPTS,scale=640:360,fps=30[b];[1:v]setpts=PTS-STARTPTS,scale=640:360,fps=30[a];[b][a]hstack=shortest=1,pad=1280:392:0:32[p];[p][2:v]overlay=0:0[v]",
        "-map",
        "[v]",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "18",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(out / f"{segment}-{weather}-comparison.mp4"),
    ]
    try:
        subprocess.run(cmd, check=True)
    finally:
        header.unlink(missing_ok=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("before", type=Path)
    ap.add_argument("after", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("ablations", type=Path, nargs="*")
    ap.add_argument("--road", action="store_true", help="Compare the four real-time road drives.")
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    if args.road:
        roots = (args.before, args.after)
        motion = {root.name: movies(root, "road") for root in roots}
        lines = ["# Road motion", "",
                 "The two V6 drives start four seconds into the route. Video times come from the captured frames. Frame intervals come from the running application. Each review copy aligns the start of the two simulations.", "",
                 "| Weather | Build | Decoded / distinct | App p95, ms | Capture p95 / worst, ms |",
                 "|---|---|---:|---:|---:|"]
        weathers = ["noon", "sunset", "overcast", "wet"]
        if all("night" in motion[root.name] for root in roots):
            weathers.append("night")
        for weather in weathers:
            for root in roots:
                record = motion[root.name][weather]
                if record["blackFrames"] or record["spanSec"] < 6:
                    raise ValueError(f"Incomplete video in {root} / {weather}")
                _, p95, worst = record["PTSintervalMsP50P95Max"]
                app_p95 = record["renderFrameIntervalMs"]["p95"]
                lines.append(f"| [{weather}](road-{weather}-comparison.mp4) | {root.name} | {record['decodedFrames']} / {record['distinctDownsampledFrames']} | {app_p95:.1f} | {p95:.1f} / {worst:.1f} |")
            split_screen(*roots, args.out, weather, motion, "road")
        (args.out / "measurements.json").write_text(json.dumps(motion, indent=2), encoding="utf-8")
        (args.out / "README.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
        raise SystemExit(0)
    results = {
        "stills": comparison(args.before, args.after, args.out),
        "GPU": {d.name: gpu(d) for d in [args.before, args.after, *args.ablations]},
        "motion": {d.name: movies(d) for d in [args.before, args.after]},
    }
    (args.out / "measurements.json").write_text(json.dumps(results, indent=2) + "\n")
    lines = [
        "# Public world transport comparison",
        "",
        "Matched 1280 × 720 high-quality WebGPU renders use the same two production cameras, world time of 42 seconds and 64 settled frames. The adapter, bundle digest, asset provenance and timestamps accompany each run.",
        "",
        "[Road, vehicles and canopy](V2-four-weather.jpg) · [Launch and coastal water](V4-four-weather.jpg)",
        "",
        "## GPU time",
        "",
        "Pass times sum native timestamp-query durations for every render and compute pass in a rendered frame. The table reports medians and 95th percentiles in milliseconds. The four sampling blocks run after shader and temporal warm-up. The native Chrome clock on this adapter resolves 0.065536 ms increments. Changes of approximately one increment warrant caution.",
        "",
        "| Weather / view | Baseline frames | Final frames | Baseline median | Final median | Change | Baseline p95 | Final p95 |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    records = {}
    for label, folder in [("Baseline", args.before), ("Final", args.after)]:
        paths = capture_files(folder, "stills", "timing", "paired", "motion")
        if not paths:
            continue
        entries = [read_json(f) for f in paths]
        digests = {r["hash"] for r in entries}
        if len(digests) != 1:
            raise ValueError(f"Multiple production digests in {folder}: {digests}")
        item = next((r for r in entries if r.get("assetState")), entries[0])
        entries[0]["assetState"] = item.get("assetState", {})
        records[label] = entries[0]
    lines[3:3] = [
        f"{label} bundle `{r['bundle'].split('/')[-1]}` · SHA-256 `{r['hash']}`."
        for label, r in records.items()
    ] + [""]
    baseline = results["GPU"][args.before.name]
    final = results["GPU"][args.after.name]
    for key in baseline:
        if key in final:
            a, b = baseline[key], final[key]
            lines.append(
                f"| {key} | {a['frames']} | {b['frames']} | {a['passSumP50ms']:.2f} | {b['passSumP50ms']:.2f} | {b['passSumP50ms'] - a['passSumP50ms']:+.2f} | {a['passSumP95ms']:.2f} | {b['passSumP95ms']:.2f} |"
            )
    if args.ablations:
        lines += [
            "",
            "## Component measurements",
            "",
            "One component changes per run, using the same final build and camera. Positive added cost means the complete configuration took longer than the named alternative.",
            "",
            "| Alternative | View | Frames | Alternative median ms | Added cost in complete build, ms |",
            "| --- | --- | ---: | ---: | ---: |",
        ]
    for folder in args.ablations:
        for key, b in results["GPU"][folder.name].items():
            if key in final:
                lines.append(
                    f"| {folder.name} | {key} | {b['frames']} | {b['passSumP50ms']:.2f} | {final[key]['passSumP50ms'] - b['passSumP50ms']:+.2f} |"
                )
    if any(results["motion"].values()):
        lines += [
            "",
            "## Continuous motion",
            "",
            "The native canvas recording follows the harbor turn on the production clock. The decoder verifies individual frames and PTS cadence. Bidirectional optical-flow alignment excludes disoccluded pixels. Remaining residuals include water and camera-dependent specular changes.",
            "",
            "| Build | Decoded / distinct | Black | Capture PTS p50 / p95 / worst, ms | Matched-region luma MAE p50 / p95, 8-bit |",
            "| --- | ---: | ---: | --- | --- |",
        ]
    recordings = []
    for build, data in results["motion"].items():
        folder = args.before if build == args.before.name else args.after
        for weather, d in data.items():
            movie = folder / f"V6-{weather}.webm"
            recordings.append(
                f"[{build} / {weather}, {d['spanSec']:.1f}s]({Path(os.path.relpath(movie, args.out)).as_posix()})"
            )
            dt = " / ".join(f"{t:.1f}" for t in d["PTSintervalMsP50P95Max"])
            e = " / ".join(
                f"{t:.2f}"
                for t in d["motionCompensated"]["matchedPixelMAEFrameP50P95Max"][:2]
            )
            lines.append(
                f"| {build} | {d['decodedFrames']} / {d['distinctDownsampledFrames']} | {d['blackFrames']} | {dt} | {e} |"
            )
    for weather in sorted(
        set(results["motion"][args.before.name])
        & set(results["motion"][args.after.name])
    ):
        split_screen(args.before, args.after, args.out, weather, results["motion"])
        recordings.append(
            f"[Side-by-side review / {weather}](V6-{weather}-comparison.mp4)"
        )
    if recordings:
        lines.extend(["", " / ".join(recordings)])
    lines += [
        "",
        "[Raw summary](measurements.json). Frame timings describe this desktop GPU and resolution. Historical and revised scene materials differ, so the isolating toggles supply the component comparisons.",
    ]
    (args.out / "README.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(json.dumps(results["GPU"], indent=2))
