"""Validate a generated or unzipped atlas without third-party dependencies."""

import hashlib
import json
from pathlib import Path


def check(root):
    meta = json.loads((root / "atlas.json").read_text())
    version = hashlib.sha256(
        json.dumps(meta["sha256"], sort_keys=True).encode()
    ).hexdigest()[:16]
    if version != meta["version"]:
        raise ValueError("Atlas version mismatch")
    for i in range(2):
        for name in (
            "ndvi.png",
            "cover.png",
            "heat.png",
            "confidence.png",
            "rgb.png",
            "cells.bin",
            "samples.csv",
            "observations.tif",
        ):
            if f"{i}/{name}" not in meta["sha256"]:
                raise ValueError(f"Missing {name}")
        if (root / version / str(i) / "cells.bin").stat().st_size != 20 * meta[
            "size"
        ] ** 2:
            raise ValueError("Invalid cell grid")
    for path, digest in meta["sha256"].items():
        target = (root / version / path).resolve()
        if (
            not target.is_relative_to((root / version).resolve())
            or hashlib.sha256(target.read_bytes()).hexdigest() != digest
        ):
            raise ValueError(f"Corrupt asset {path}")
    for z in range(8, 11):
        for x in range(721 >> (10 - z), (722 >> (10 - z)) + 1):
            for y in range(457 >> (10 - z), (458 >> (10 - z)) + 1):
                if (
                    not (root / "terrain" / f"{z}-{x}-{y}.png")
                    .read_bytes()
                    .startswith(b"\x89PNG\r\n\x1a\n")
                ):
                    raise ValueError("Invalid terrain tile")
    if (root/"december.json").exists():
        recent = json.loads((root/"december.json").read_text())
        checksums = recent["sha256"]
        key = hashlib.sha256(json.dumps(checksums,sort_keys=True).encode()).hexdigest()[:16]
        expected = {f"{i}/{f}" for i in (2,3) for f in ("ndvi.png","rgb.png","observations.tif","cells.bin")}
        if set(checksums)!=expected or key!=recent["version"]:
            raise ValueError("Invalid December manifest")
        for file,digest in checksums.items():
            if hashlib.sha256((root/key/file).read_bytes()).hexdigest()!=digest:
                raise ValueError(f"Invalid December asset {file}")
        print("Verified December 2026",key)
    print("Verified", version, len(meta["sha256"]), "atlas assets and terrain tiles")


if __name__ == "__main__":
    check(Path("data"))
