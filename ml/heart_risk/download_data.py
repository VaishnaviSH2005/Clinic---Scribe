"""Downloads the UCI Heart Disease dataset (public, CC BY 4.0) into a local folder.

    python download_data.py --out <empty-folder>

Source : https://archive.ics.uci.edu/dataset/45/heart+disease  (Janosi, Steinbrunn, Pfisterer, Detrano)
The zip is verified against a pinned SHA-256 before anything is extracted, and only the four
plain-text `processed.*.data` files are read out of it (no code is ever executed).
"""

import argparse
import hashlib
import urllib.request
import zipfile
from pathlib import Path

URL = "https://archive.ics.uci.edu/static/public/45/heart+disease.zip"
SHA256 = "b17cd273da9ce1caa4710fce80227ea454d4dbf9fcbc8e6a9121672751563adc"
WANTED = (
    "processed.cleveland.data",
    "processed.hungarian.data",
    "processed.switzerland.data",
    "processed.va.data",
    "heart-disease.names",
)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True, type=Path)
    out: Path = parser.parse_args().out
    out.mkdir(parents=True, exist_ok=True)
    archive = out / "heart-disease.zip"
    with urllib.request.urlopen(URL, timeout=60) as response:  # noqa: S310 - fixed https URL
        archive.write_bytes(response.read())
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    if digest != SHA256:
        archive.unlink()
        raise SystemExit(f"Checksum mismatch ({digest}); refusing to use the download.")
    with zipfile.ZipFile(archive) as zf:
        for name in WANTED:
            zf.extract(name, out)
    print(f"OK: {len(WANTED)} files in {out}")


if __name__ == "__main__":
    main()
