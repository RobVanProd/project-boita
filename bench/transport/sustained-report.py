"""Summarize two matched, separately measured public-world tour traversals."""

import argparse, json, os
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
import numpy as np
from PIL import Image, ImageDraw, ImageFont


def read(p):
    return json.loads(p.read_text(encoding="utf8"))


def fnt(size, bold=False):
    for name in ("segoeuib.ttf" if bold else "segoeui.ttf", "DejaVuSans.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


def describe(directory, control_directory=None):
    ordinary = read(directory / "sustained-runtime.json")
    gpu = read(directory / "sustained-gpu.json")
    if ordinary["sha256"] != gpu["sha256"]:
        raise ValueError("Bundle changed between traversals")
    summary = ordinary["summary"]
    timing = gpu["summary"]
    frames = ordinary["diagnostics"]["telemetry"]["frames"]
    times = np.array([r["timestampMs"] for r in frames])
    times = (times - times[0]) / 1000
    dt = np.array([r["intervalMs"] for r in frames])
    within33 = (dt <= 33.3).mean()
    img = Image.new("RGB", (1100, 610), "#f8f7f2")
    d = ImageDraw.Draw(img)
    d.text(
        (44, 17), "Wet harbor tour  /  1920 × 1080", fill="#142928", font=fnt(25, True)
    )
    d.text(
        (45, 53),
        "Native WebGPU  ·  High quality  ·  separate uninterrupted and timestamped traversals",
        fill="#425755",
        font=fnt(16),
    )
    left, right = 64, 1040

    def panel(y, bottom, maximum, tags, title):
        d.text((left, y - 29), title, fill="#173c39", font=fnt(17, True))
        for t in tags:
            yy = bottom - (bottom - y) * t / maximum
            d.line((left, yy, right, yy), fill="#d8e0d8", width=1)
            d.text((left - 8, yy), str(t), anchor="rm", fill="#566960", font=fnt(13))
        d.line((left, bottom, right, bottom), fill="#62716a", width=1)

    def px(t):
        return left + (right - left) * min(60, max(0, t)) / 60

    def py(y0, y1, v, top):
        return y1 - (y1 - y0) * min(v, top) / top

    panel(136, 310, 100, (0, 25, 50, 75, 100), "Delivered frame intervals (ms)")
    for i in range(len(times)):
        x = px(times[i])
        y = py(136, 310, dt[i], 100)
        d.point((x, y), fill="#9eaaa2")
    for quant, col in ((0.5, "#157061"), (0.95, "#b96137")):
        mark = []
        for i in range(60):
            s = dt[(times >= i) & (times < i + 1)]
            if len(s):
                mark.append((px(i + 0.5), py(136, 310, np.quantile(s, quant), 100)))
        if len(mark) > 1:
            d.line(mark, fill=col, width=3)
    d.text((left, 318), "1-second median", font=fnt(14), fill="#157061")
    d.text((left + 148, 318), "1-second 95th percentile", font=fnt(14), fill="#b96137")
    d.text(
        (right, 318),
        "Intervals above 100 ms are capped in this panel",
        font=fnt(13),
        anchor="ra",
        fill="#566960",
    )
    phases = timing["phase"]
    ceiling = max(20, 5 * np.ceil(max(x["spanMs"]["p95"] for x in phases) / 5))
    step = 10 if ceiling <= 60 else 20
    panel(
        403,
        544,
        ceiling,
        range(0, int(ceiling) + 1, step),
        "GPU timing sampled every four seconds (ms)",
    )
    for p in phases:
        x = px(p["at"] + 0.25)
        span = p["spanMs"]["p50"]
        work = p["passMs"]["p50"]
        d.rectangle((x, py(403, 544, span, ceiling), x + 22, 544), fill="#c8d8cb")
        d.rectangle((x, py(403, 544, work, ceiling), x + 22, 544), fill="#39796c")
    for i in range(0, 61, 10):
        d.text((px(i), 548), str(i) + " s", font=fnt(13), anchor="ma", fill="#566960")
    d.text(
        (left, 578),
        "Dark green  /  GPU pass sum          Pale green  /  GPU timeline span including submission gaps",
        font=fnt(15),
        fill="#23534b",
    )
    img.save(directory / "sustained-timing.png")
    channels = [
        ("Frame interval", "interval"),
        ("CPU update", "update"),
        ("CPU submit", "submit"),
    ]
    lines = [
        "# Sustained wet V6 tour",
        "",
        f"Public bundle `{ordinary['bundle']}`, SHA-256 `{ordinary['sha256']}`. The browser reported {ordinary['adapter'].get('vendor', '')} {ordinary['adapter'].get('architecture', '')} WebGPU. Output and internal resolution were 1920 × 1080 at High quality.",
        "",
        f"The uninterrupted run captured {len(dt):,} frames in {summary['elapsedMs'] / 1000:.2f}s after 11s of warm-up. {within33:.1%} arrived within 33.3ms. {len(summary['stallsOver100'])} intervals exceeded 100ms.",
        "",
        "| Metric | Mean ms | Median ms | p95 ms | p99 ms | Worst ms |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
    ]
    for label, key in channels + [
        ("GPU pass sum", "passMs"),
        ("GPU timeline span", "spanMs"),
    ]:
        s = summary.get(key, timing.get(key))
        lines.append(
            f"| {label} | {s['mean']:.2f} | {s['p50']:.2f} | {s['p95']:.2f} | {s['p99']:.2f} | {s['max']:.2f} |"
        )
    lines.extend(
        [
            "",
            f"The second traversal sampled {timing['sampleCount']} frames inside {len(phases)} GPU timestamp windows. Pass sums exclude idle time, presentation and CPU work. A timeline span includes gaps between GPU pass boundaries. One uninstrumented traversal and one sampled GPU traversal do not complete the three-repeat benchmark protocol.",
            "",
            "[Tour timing plot](sustained-timing.png) · [Uninterrupted application telemetry](sustained-runtime.json) · [Per-pass timing windows](sustained-gpu.json)",
            "",
        ]
    )
    if control_directory:
        control_path = control_directory / "sustained-runtime.json"
        control = read(control_path)
        for key in (
            "sha256",
            "width",
            "height",
            "quality",
            "weather",
            "warmupSeconds",
            "adapter",
        ):
            if ordinary[key] != control[key]:
                raise ValueError(f"Control differs in {key}")
        candidate_query = parse_qs(urlsplit(ordinary["url"]).query)
        control_query = parse_qs(urlsplit(control["url"]).query)
        if (
            control_query.pop("roadReflections", []) != ["off"]
            or control_query != candidate_query
        ):
            raise ValueError("The reflection switch must be the only query difference")
        quiet = control["summary"]
        source_link = Path(os.path.relpath(control_path, directory)).as_posix()
        lines.extend(
            [
                "## Wet traffic reflection control",
                "",
                "The third uninterrupted traversal disabled the wet road's vehicle reflection. Each setting was measured once.",
                "",
                "| Road reflection | Frames | Mean interval ms | p95 ms | Maximum ms | CPU submit p95 ms |",
                "| --- | ---: | ---: | ---: | ---: | ---: |",
            ]
        )
        for label, record in (("Enabled", summary), ("Disabled", quiet)):
            interval = record["interval"]
            lines.append(
                f"| {label} | {record['sampleCount']:,} | {interval['mean']:.2f} | {interval['p95']:.2f} | {interval['max']:.2f} | {record['submit']['p95']:.2f} |"
            )
        lines.extend(
            [
                "",
                f"Both traversals crossed the 33.3 ms p95 target. The largest interval occurred at {summary['stallsOver100'][0]['routeSeconds']:.2f} s enabled and {quiet['stallsOver100'][0]['routeSeconds']:.2f} s disabled."
                if len(summary["stallsOver100"]) == len(quiet["stallsOver100"]) == 1
                and min(summary["interval"]["p95"], quiet["interval"]["p95"]) > 33.3
                else "",
                "",
                f"[Disabled control telemetry]({source_link})",
                "",
            ]
        )
    (directory / "README.md").write_text("\n".join(lines), encoding="utf8")
    print("\n".join(lines[4:14]))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("directory", type=Path)
    ap.add_argument("control_directory", type=Path, nargs="?")
    args = ap.parse_args()
    describe(args.directory, args.control_directory)
