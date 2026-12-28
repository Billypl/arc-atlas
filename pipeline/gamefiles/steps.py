"""The commands that make game files, each run in the folder its script expects."""
import os
import shutil
import subprocess
import sys
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

PIPELINE = Path(__file__).resolve().parent.parent
REPO = PIPELINE.parent
DATAMINE = PIPELINE / "datamine"
MAPS = PIPELINE / "maps"
EXPORTER = PIPELINE / "exporter/bin/Debug/net10.0/Exporter.dll"
MISSING_ASSETS = DATAMINE / "out/maploot/refs.txt"
SCAN_ROUNDS = 8  # 3 or 4 were enough so far


@dataclass(frozen=True)
class Step:
    text: str  # what to show; for a single program, the line you would type
    run: Callable[[], None]


def dotnet() -> str:
    return shutil.which("dotnet") or str(Path.home() / ".dotnet/dotnet")


def run(folder: Path, words: list[str], env: dict[str, str] | None = None, output: Path | None = None) -> None:
    everything = {**os.environ, **(env or {})}
    if output is None:
        subprocess.run(words, cwd=folder, env=everything, check=True)
        return
    with open(output, "w", encoding="utf-8") as f:
        subprocess.run(words, cwd=folder, env=everything, check=True, stdout=f)


def shown(folder: Path, words: list[str]) -> str:
    quoted = [f"'{word}'" if any(c in word for c in "()|[]*$ ") else word for word in words]
    return f"cd {folder.relative_to(REPO)} && {' '.join(quoted)}"


def export(*words: str, output: str = "") -> Step:
    """A command of pipeline/exporter, in the datamine folder"""
    into = DATAMINE / output if output else None
    text = shown(DATAMINE, ["exporter", *words]) + (f" > {output}" if output else "")
    return Step(text, lambda: run(DATAMINE, [dotnet(), str(EXPORTER), *words], output=into))


def python(folder: Path, *words: str) -> Step:
    return Step(shown(folder, ["python3", *words]), lambda: run(folder, [sys.executable, *words]))


def shell(folder: Path, *words: str, **env: str) -> Step:
    settings = [f"{name}={value}" for name, value in env.items()]  # after "cd … &&", or the program would not get them
    return Step(shown(folder, [*settings, "bash", *words]), lambda: run(folder, ["bash", *words], env))


def scan_maps() -> None:
    """The scan lists meshes, classes and nested levels it has not seen; they are exported and bring new ones"""
    for _ in range(SCAN_ROUNDS):
        run(DATAMINE, [sys.executable, "map_loot.py", "scan"])
        if not MISSING_ASSETS.read_text(encoding="utf-8").strip():
            return
        run(DATAMINE, [dotnet(), str(EXPORTER), "json", f"@{MISSING_ASSETS}", "out/assets"])
    raise SystemExit(f"after {SCAN_ROUNDS} rounds the scan still lists missing files: {MISSING_ASSETS}")


SCAN = Step("map_loot.py scan and exporter json @refs.txt, until nothing is missing", scan_maps)


def build_exporter() -> None:
    run(PIPELINE / "exporter", [dotnet(), "build", "--nologo", "-v", "quiet"])
