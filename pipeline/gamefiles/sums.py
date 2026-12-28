"""Checksums of the files of a part: the full list stays with the files, its fingerprint goes to the repository."""
import hashlib
import json
import os
import re
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from pathlib import Path

from .catalog import Part, Place
from .steps import PIPELINE, REPO

FINGERPRINTS = PIPELINE / "gamefiles/fingerprints.json"
SUFFIXES = ("", ".uasset", ".umap", ".locres")  # an exported X.json was X.uasset, X.umap or X.locres in the game
Sums = dict[str, str]  # path from the root of the repository → sha256


@dataclass(frozen=True)
class Difference:
    missing: list[str]
    extra: list[str]
    changed: list[str]


def is_listed(path: str, only: str) -> bool:
    if not only:
        return True
    stem = path.rsplit(".", 1)[0]
    return any(re.search(only, stem + suffix if suffix else path) for suffix in SUFFIXES)


def files_in(place: Place) -> Iterator[str]:
    top = REPO / place.path
    if top.is_file():
        yield place.path
        return
    for folder, _, names in os.walk(top, followlinks=True):
        inside = Path(folder).relative_to(top).as_posix()
        for name in names:
            path = "/".join(p for p in (place.path, "" if inside == "." else inside, name) if p)
            if is_listed(path, place.only):
                yield path


def files_of(part: Part) -> list[str]:
    return sorted({path for place in part.places for path in files_in(place)})


def checksum(path: str) -> str:
    with open(REPO / path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def sums_of(part: Part) -> Sums:
    files = files_of(part)
    with ThreadPoolExecutor(8) as pool:
        return dict(zip(files, pool.map(checksum, files)))


def as_text(sums: Sums) -> str:
    """The format of sha256sum, so that the list works without this program too"""
    return "".join(f"{value}  {path}\n" for path, value in sorted(sums.items()))


def read_text(text: str) -> Sums:
    pairs = (line.split("  ", 1) for line in text.splitlines())
    return {path: value for value, path in pairs}


def fingerprint(sums: Sums) -> dict:
    return {"files": len(sums), "sha256": hashlib.sha256(as_text(sums).encode()).hexdigest()}


def difference(saved: Sums, now: Sums) -> Difference:
    return Difference(
        missing=sorted(saved.keys() - now.keys()),
        extra=sorted(now.keys() - saved.keys()),
        changed=sorted(path for path in saved.keys() & now.keys() if saved[path] != now[path]),
    )


def saved_fingerprints() -> dict:
    return json.loads(FINGERPRINTS.read_text(encoding="utf-8")) if FINGERPRINTS.exists() else {}


def save_fingerprint(name: str, value: dict) -> None:
    everything = {**saved_fingerprints(), name: value}
    FINGERPRINTS.write_text(json.dumps(everything, indent=1, sort_keys=True) + "\n", encoding="utf-8")
