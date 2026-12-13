"""Verify the complete GitHub artifact on disk before producing unpack inputs."""

import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import tempfile
import zipfile


def receive(directory, expected):
    if directory.is_symlink() or not directory.is_dir():
        raise ValueError("Missing build download")
    downloads = list(directory.iterdir())
    if len(downloads) != 1:
        raise ValueError("Expected one raw ZIP download")
    raw = downloads[0]
    names = ("manifest.json", "site.tar")
    if raw.is_symlink() or not raw.is_file() or raw.name in names:
        raise ValueError("Unexpected ZIP download")

    # The file name comes from Content-Disposition and may lack a .zip suffix.
    if not re.fullmatch(r"[a-f0-9]{64}", expected):
        raise ValueError("Missing or invalid ZIP checksum")
    with raw.open("rb") as stream:
        digest = hashlib.sha256()
        while chunk := stream.read(1024 * 1024):
            digest.update(chunk)
        if digest.hexdigest() != expected:
            raise ValueError(f"Build ZIP checksum mismatch at {stream.tell()} bytes")
        size = stream.tell()
        with zipfile.ZipFile(stream) as archive:
            if sorted(archive.namelist()) != list(names):
                raise ValueError("Unexpected ZIP entries")
            for item in archive.infolist():
                if stat.S_IFMT(item.external_attr >> 16) not in (0, stat.S_IFREG):
                    raise ValueError("Non-file ZIP entry")
            required = sum(item.file_size for item in archive.infolist())
            if shutil.disk_usage(directory).free < required + 2 * 1024**3:
                raise ValueError("Insufficient space to extract the build ZIP")
            # ZIP64 is required for site.tar. Read both members through EOF
            # (including CRC verification) before exposing either to the next step.
            with tempfile.TemporaryDirectory(dir=directory) as tmp:
                for name in names:
                    target = Path(tmp, name)
                    with archive.open(name) as src, target.open("xb") as dst:
                        shutil.copyfileobj(src, dst, 1024 * 1024)
                    if target.stat().st_size != archive.getinfo(name).file_size:
                        raise ValueError("Incomplete ZIP member")
                for name in names:
                    Path(tmp, name).rename(directory / name)

    raw.unlink()
    print(json.dumps({"zipBytes": size, "zipSHA256": expected,
                      "tarBytes": (directory / "site.tar").stat().st_size}))


if __name__ == "__main__":
    receive(Path(".build-artifact"), os.environ.get("BUILD_ZIP_SHA256", ""))
