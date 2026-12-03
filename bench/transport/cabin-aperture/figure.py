"""Display exact released captures alongside independent CPU diffuse-light measurements."""

from pathlib import Path
import hashlib, json, gzip, sys
from PIL import Image, ImageDraw, ImageFont

pub, frames = map(Path, sys.argv[1:])
j = json.loads((pub / "summary.json").read_text())
rays = json.loads(gzip.decompress((pub / "paths-8192.json.gz").read_bytes()))
receipt = json.loads(Path("docs/media/driver-overhand/reset-native.json").read_text())[
    "reset-final"
]["views"]
try:
    h = ImageFont.truetype("DejaVuSans.ttf", 23)
    text = ImageFont.truetype("DejaVuSans.ttf", 16)
except OSError:
    h = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 23)
    text = ImageFont.truetype("C:/Windows/Fonts/segoeui.ttf", 16)
can = Image.new("RGB", (1130, 670), "#182127")
d = ImageDraw.Draw(can)
for i, (v, title, box) in enumerate(
    [
        ("V7", "V7 · front windshield", (777, 292, 1145, 591)),
        ("V5", "V5 · inside the cabin", (0, 330, 487, 726)),
    ]
):
    x = 15 + i * 564
    f = frames / (v + "-noon.png")
    assert (
        hashlib.sha256(f.read_bytes()).hexdigest()
        == receipt[v + "-noon"]["frameSha256"]
    )
    im = Image.open(f).convert("RGB")
    d.text((x, 10), title, font=h, fill="white")
    thumb = im.resize((546, 307), Image.Resampling.LANCZOS)
    can.paste(thumb, (x, 44))
    d.rectangle(
        (
            x + box[0] * 546 / 1920,
            44 + box[1] * 307 / 1080,
            x + box[2] * 546 / 1920,
            44 + box[3] * 307 / 1080,
        ),
        outline="#f9d076",
        width=2,
    )
    crop = im.crop(box).resize((238, 193), Image.Resampling.LANCZOS)
    can.paste(crop, (x, 366))
    for row in rays["views"][v]["accepted"]:
        cx = x + (row["x"] - box[0]) * 238 / (box[2] - box[0])
        cy = 366 + (row["y"] - box[1]) * 193 / (box[3] - box[1])
        d.ellipse(
            (cx - 2.5, cy - 2.5, cx + 2.5, cy + 2.5), fill="#fbcf83", outline="#2d353a"
        )
    s = j["views"][v]["summary"]
    d.text((x + 251, 367), "CPU diffuse return (Y)", font=text, fill="#d5e3eb")
    for row, (label, key, color) in enumerate(
        [
            ("No car body", "shellFreeCombined", "#98b6bf"),
            ("Body, clear openings", None, "#8ccca6"),
            ("Body and glazing", "losslessGlassTotal", "#f6bd68"),
        ]
    ):
        value = (
            s[key]
            if key
            else sum(
                s[k]
                for k in ("aperture", "throughGround", "throughShell", "shellAndGround")
            )
        )
        y = 399 + row * 52
        d.text((x + 251, y), f"{label}    {value:.3f}", font=text, fill="white")
        d.rectangle((x + 251, y + 24, x + 251 + value * 715, y + 33), fill=color)
    d.text(
        (x, 574),
        f"{s['count']} registered skin points · two independent path sets",
        font=text,
        fill="#e5ebee",
    )
d.text(
    (15, 621),
    "Top: ordinary 1080p noon captures. Dots: sampled face and neck positions. Bars: sky-lit isolated car and road.",
    font=text,
    fill="#c3d2dc",
)
can.save(pub / "noon-receivers.jpg", quality=93, optimize=True)
