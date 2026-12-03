"""Download and verify the three independently measured MERL swatches used for the holdout."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import os
from pathlib import Path
from urllib.request import urlopen

TARGET = Path(os.environ["BIOTA_PAINT_STUDY"]).resolve()
TARGET.mkdir(parents=True, exist_ok=True)
BASE_URL = "https://people.csail.mit.edu/wojciech/BRDFDatabase/brdfs/"
SOURCE_HASHES = {
    "green-metallic-paint": "90d2ee46c0d0f224a87849796241c946ab8cf33c17f07177339d037f6fa945b7",
    "green-metallic-paint2": "2f5af652e6f1de7281e59995f3d0921f7a773455d380938ff4984e239ed19ab3",
    "blue-metallic-paint": "e6a87a32c16f314b5e56f79ccb122002e8f82501ae741b84f306328b24785c20",
}


def download(name):
    path = TARGET / f"{name}.binary"
    if path.is_file():
        raw = path.read_bytes()
    else:
        with urlopen(BASE_URL + path.name, timeout=60) as response:
            raw = response.read()
    if len(raw) != 34992012 or sha256(raw).hexdigest() != SOURCE_HASHES[name]:
        raise ValueError(f"Input does not match the registered MERL data for {name}")
    if not path.is_file():
        path.write_bytes(raw)
    print(f"{path.name}: {len(raw)} bytes verified", flush=True)


with ThreadPoolExecutor(max_workers=3) as executor:
    list(executor.map(download, SOURCE_HASHES))
