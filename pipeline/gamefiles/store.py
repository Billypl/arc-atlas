"""The folder of its own for game files. The repository has links to it, so no script has to know where it is."""
import os
from pathlib import Path

from .catalog import LINKS, OUT
from .steps import REPO


def linked_store() -> Path | None:
    """The folder the repository is linked to now"""
    here = REPO / OUT
    return here.resolve().parents[len(Path(OUT).parts) - 1] if here.is_symlink() else None


def store_folder(given: str = "") -> Path:
    chosen = given or os.environ.get("ARC_FILES") or linked_store() or REPO.parent / "arc-atlas-files"
    return Path(chosen).expanduser().resolve()


def is_file(path: str) -> bool:
    return bool(Path(path).suffix)


def link_problem(path: str) -> str:
    """Why the place in the repository can't become a link; empty: it can"""
    here = REPO / path
    if here.is_symlink() or not here.exists():
        return ""
    if here.is_dir() and not any(here.iterdir()):
        return ""
    return f"{path} is not a link and not empty: move it to the store first"


def link(store: Path) -> list[str]:
    """Points the repository at the store. Never touches files: a place that holds some stops everything"""
    problems = [problem for path in LINKS if (problem := link_problem(path))]
    if problems:
        raise SystemExit("\n".join(problems))
    changed = []
    for path in LINKS:
        here, there = REPO / path, store / path
        (there.parent if is_file(path) else there).mkdir(parents=True, exist_ok=True)
        if here.is_symlink() and here.resolve() == there.resolve():
            continue
        if here.is_symlink():
            here.unlink()
        elif here.is_dir():
            here.rmdir()
        here.parent.mkdir(parents=True, exist_ok=True)
        here.symlink_to(there)
        changed.append(path)
    return changed
