"""Register both native station captures before encoding a labelled 3840x1080 MP4."""
import argparse
from fractions import Fraction
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import shutil
from PIL import ImageFont

def digest(data):
    return sha256(data).hexdigest()

def signature(values):
    return digest(json.dumps(values, separators=(",", ":")).encode())

def inspect_movie(path, expected_width, recipe):
    cmd = ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_streams", "-show_frames",
           "-show_entries", "stream=codec_name,width,height,avg_frame_rate,time_base,color_space,color_range:"
                            "frame=best_effort_timestamp", "-of", "json", str(path)]
    info = json.loads(subprocess.check_output(cmd))
    fields = ["codec_name", "width", "height", "avg_frame_rate", "time_base", "color_space", "color_range"]
    stream = {k:info["streams"][0][k] for k in fields}
    fps = Fraction(stream["avg_frame_rate"])
    pts = [int(f["best_effort_timestamp"]) for f in info["frames"]]
    if (stream["width"], stream["height"], fps, len(pts)) != (expected_width, recipe["height"], recipe["fps"], recipe["frames"]):
        raise ValueError(f"Unexpected movie dimensions or sample count for {path}: {stream}, {len(pts)} frames")
    if any(t * Fraction(stream["time_base"]) != i / fps for i, t in enumerate(pts)):
        raise ValueError(f"Movie has repeated, missing or shifted presentation samples: {path}")
    return {"sha256": digest(path.read_bytes()), "bytes": path.stat().st_size,
            "frames": len(pts), **stream}

def main():
    p = argparse.ArgumentParser(description=__doc__)
    for name in ["before", "after", "output"]:
        p.add_argument(name, type=Path)
    args = p.parse_args()
    recipe_path = Path(__file__).with_name("station-replay.json")
    recipe = json.loads(recipe_path.read_text())
    capture_paths = [folder/"capture.json" for folder in (args.before, args.after)]
    left, right = [json.loads(path.read_text()) for path in capture_paths]
    settings = [dict(c["settings"]) for c in [left, right]]
    commits = [s.pop("commit") for s in settings]
    if settings[0] != settings[1] or commits[0] == commits[1]:
        raise ValueError("Comparison requires two revisions and identical weather, camera settings and hardware")
    if left["recipeSHA256"] != right["recipeSHA256"] or right["recipeSHA256"] != digest(recipe_path.read_bytes()):
        raise ValueError("Station recipe drifted")
    for field in ["fleetFiles","signatures","detailSignatures"]:
        if left[field] != right[field]:
            raise ValueError(f"{field} differs between captures")
    for capture in [left, right]:
        if not all(len(capture[k]) == recipe["frames"] for k in ["states", "signatures", "detailSignatures"]):
            raise ValueError("Incomplete station witness series")
    rows = []
    for i, (a, b) in enumerate(zip(left["states"], right["states"])):
        for field in ["camera", "projection", "positions", "t", "detail"]:
            if a[field] != b[field]:
                raise ValueError(f"Frame {i} differs in {field}")
        if len(a["positions"]) != settings[0]["vehicles"] or a["t"] != recipe["startTime"] + i/recipe["fps"]:
            raise ValueError(f"Unexpected traffic or clock at frame {i}")
        rows.append({"frame": i, "seconds": a["t"], "eye": a["camera"][12:15],
                     "world": left["signatures"][i], "detail": left["detailSignatures"][i]})
    if any(r["eye"] != recipe["eyeStart"] for r in rows[:recipe["stationaryFrames"]]) or rows[-1]["eye"] != recipe["eyeEnd"]:
        raise ValueError("Registered eye positions do not match the recipe")

    args.output.mkdir(exist_ok=True, parents=True)
    source_movies = [(f/"replay.mp4").resolve() for f in [args.before,args.after]]
    sources = [inspect_movie(path, recipe["width"], recipe) for path in source_movies]
    # Preserve the two source raster sizes and full-range YCbCr interpretation.
    color_tags = [(s["color_space"],s["color_range"]) for s in sources]
    if color_tags != [("bt470bg", "pc")] * 2:
        raise ValueError(f"Unexpected input color metadata: {color_tags}")
    filters = []
    for i, name in enumerate(["Before","After"]):
        label = f"{name}    {commits[i][:8]}"
        filters.append(f"[{i}:v]drawtext=fontfile=label.ttf:text='{label}':fontsize=28:fontcolor=white:x=30:y=25:"
                       f"box=1:boxcolor=black@0.72:boxborderw=10[v{i}]")
    filters.append("[v0][v1]hstack=inputs=2:shortest=1[out]")
    movie = (args.output/"wet-station-replay.mp4").resolve()
    cmd = ["ffmpeg","-hide_banner","-loglevel","error","-y","-i",str(source_movies[0]),"-i",str(source_movies[1]),
           "-filter_complex",";".join(filters),"-map","[out]","-an","-c:v","libx264","-preset","medium",
           "-crf","17","-pix_fmt","yuvj420p","-colorspace","bt470bg","-color_range","pc","-movflags","+faststart",str(movie)]
    with TemporaryDirectory() as work:
        for family in ["segoeui.ttf", "DejaVuSans.ttf", "Arial.ttf"]:
            try:
                font = ImageFont.truetype(family, 28)
                break
            except OSError:
                continue
        else:
            raise ValueError("Install Segoe UI, DejaVu Sans or Arial for the comparison labels")
        # A relative fontfile works in headless ffmpeg without Fontconfig,
        # including Windows builds where a drive-letter colon splits filters.
        shutil.copyfile(font.path, Path(work)/"label.ttf")
        subprocess.run(cmd, check=True, cwd=work)
    result = inspect_movie(movie, recipe["width"]*2, recipe)
    if (result["color_space"], result["color_range"]) != color_tags[0]:
        raise ValueError("Output color metadata differs from the native input streams")
    for i, source in enumerate(sources):
        c = [left,right][i]
        source.update({"revision":commits[i],"bundleSha256":c["bundle"],"captureJsonSha256":digest(capture_paths[i].read_bytes())})
    receipt = {"method":"Each panel is a native station replay capture. Thirty fixed simulation samples per second are encoded for playback.",
               "recipeSha256":right["recipeSHA256"],"settings":settings[1],"fleetFiles":right["fleetFiles"],
               "matchedSamples":len(rows),"checkedVehicleTransforms":len(rows)*settings[0]["vehicles"],
               "stationaryOpeningSamples":recipe["stationaryFrames"],"openingFleetDetail":right["states"][0]["detail"],
               "detailSwitchFrames":[i for i in range(1,len(rows)) if rows[i]["detail"]!=rows[i-1]["detail"]],
               "firstEye":rows[0]["eye"],"lastEye":rows[-1]["eye"],
               "worldSignaturesSha256":signature(right["signatures"]),"detailSignaturesSha256":signature(right["detailSignatures"]),
               "before":sources[0],"after":sources[1],"output":result,"samples":rows}
    (args.output/"wet-station-replay.json").write_text(json.dumps(receipt,indent=2)+"\n",encoding="utf8")
    print(json.dumps({k:receipt[k] for k in ["matchedSamples","checkedVehicleTransforms","firstEye","lastEye","output"]},indent=2))

if __name__ == "__main__":
    main()
