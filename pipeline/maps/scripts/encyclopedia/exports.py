"""Reading the datamine output: objects of one type from many files."""
import json
import re
import sys
from collections.abc import Iterable, Iterator
from pathlib import Path

import paths

DATAMINE = paths.datamine_out()


def load_json(path: Path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def objects(files: Iterable[Path], kind: str) -> Iterator[tuple[Path, dict]]:
    """(file, object) for every object of the given type; a file that can't be read is reported and skipped"""
    for path in files:
        try:
            data = load_json(path)
        except (json.JSONDecodeError, OSError) as exc:
            print(f"  warning: failed to parse {path}: {exc}", file=sys.stderr)
            continue
        for obj in data:
            if obj.get("Type") == kind:
                yield path, obj


def object_name(ref: dict) -> str:
    """"ItemDataAsset'DA_Item_Bandage'" → "DA_Item_Bandage" """
    name = ref.get("ObjectName", "")
    match = re.search(r"'([^']+)'", name)
    return match.group(1) if match else name
