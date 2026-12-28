#!/usr/bin/env python3
"""Files that come from the game: they are never in the repository, but it can make them again. See GAME_FILES.md.

  python3 pipeline/game_files.py status              what there is, what is missing and what makes it
  python3 pipeline/game_files.py link [folder]       links to the folder that holds the files (default: ../arc-atlas-files)
  python3 pipeline/game_files.py steps [part …]      the commands that make a part, without running them
  python3 pipeline/game_files.py make <part …>       runs them; --over when the part already has files
  python3 pipeline/game_files.py check [part …]      compares the files with the saved checksums
  python3 pipeline/game_files.py save [part …]       saves the checksums of the files as they are now

The folder can also be given as ARC_FILES. The code is in gamefiles/.
"""
import argparse
import sys
from pathlib import Path

from gamefiles import store, sums
from gamefiles.catalog import LINKS, PARTS, Part, part
from gamefiles.steps import EXPORTER, REPO, build_exporter

SHOWN = 5  # paths of each kind in a comparison


def size(paths: list[str]) -> str:
    megabytes = sum((REPO / path).stat().st_size for path in paths) / 1e6
    return f"{megabytes / 1000:.1f} GB" if megabytes >= 1000 else f"{megabytes:.1f} MB"


def status(_: argparse.Namespace) -> int:
    for one in PARTS:
        files = sums.files_of(one)
        state = f"{len(files):6} files {size(files):>9}" if files else "missing".rjust(22)
        print(f"{one.name:13}{state}  {one.about}")
    loose = [path for path in LINKS if not (REPO / path).is_symlink()]
    if loose:
        print(f"\nnot links to the store: {', '.join(loose)}")
    return 0


def link(args: argparse.Namespace) -> int:
    folder = store.store_folder(args.folder)
    changed = store.link(folder)
    print(f"{folder}: {len(changed)} links set, {len(LINKS) - len(changed)} were right")
    return 0


def print_steps(one: Part) -> None:
    needs = f"; first: {', '.join(one.needs)}" if one.needs else ""
    print(f"# {one.name}: {one.time if one.steps else 'by hand'}{needs}")
    for step in one.steps:
        print(f"  {step.text}")


def steps(args: argparse.Namespace) -> int:
    for one in args.parts or PARTS:
        print_steps(one)
    return 0


def refuse(one: Part, over: bool) -> str:
    """Why the part can't be made now; empty: it can"""
    if not one.steps:
        return f"{one.name}: {one.about}"
    empty = [name for name in one.needs if not sums.files_of(part(name))]
    if empty:
        return f"{one.name} needs {', '.join(empty)} first"
    if not over and sums.files_of(one):
        return f"{one.name} has files already: link an empty folder to make them next to the old ones, or pass --over"
    return ""


def make(args: argparse.Namespace) -> int:
    for one in args.parts:
        reason = refuse(one, args.over)
        if reason:
            raise SystemExit(reason)
        if not EXPORTER.exists():
            build_exporter()
        print_steps(one)
        for step in one.steps:
            print(f"== {step.text}", flush=True)
            step.run()
    return 0


def list_file(one: Part) -> Path:
    return store.store_folder() / "checksums" / f"{one.name}.sha256"


def save(args: argparse.Namespace) -> int:
    for one in args.parts or PARTS:
        now = sums.sums_of(one)
        if not now:
            print(f"{one.name:13} missing, nothing saved")
            continue
        list_file(one).parent.mkdir(parents=True, exist_ok=True)
        list_file(one).write_text(sums.as_text(now), encoding="utf-8")
        if one.steps:  # nothing about the keys goes to the repository
            sums.save_fingerprint(one.name, sums.fingerprint(now))
        print(f"{one.name:13}{len(now):6} files saved", flush=True)
    return 0


def print_some(label: str, paths: list[str]) -> None:
    if paths:
        more = f" … and {len(paths) - SHOWN} more" if len(paths) > SHOWN else ""
        print(f"    {len(paths)} {label}: {', '.join(paths[:SHOWN])}{more}")


def check_part(one: Part) -> bool:
    now = sums.sums_of(one)
    saved = sums.read_text(list_file(one).read_text(encoding="utf-8")) if list_file(one).exists() else None
    if now == saved or sums.saved_fingerprints().get(one.name) == sums.fingerprint(now):
        print(f"{one.name:13} the same, {len(now)} files", flush=True)
        return True
    if saved is None:
        print(f"{one.name:13} differs, and there is no list to say where ({list_file(one)})", flush=True)
        return False
    found = sums.difference(saved, now)
    fine = not one.exact and not found.missing
    print(f"{one.name:13} {'made again: pictures differ in noise' if fine else 'DIFFERS'}", flush=True)
    print_some("missing", found.missing)
    print_some("different", found.changed)
    print_some("not on the list", found.extra)
    return fine


def check(args: argparse.Namespace) -> int:
    results = [check_part(one) for one in args.parts or PARTS]
    return 0 if all(results) else 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    commands = parser.add_subparsers(required=True, metavar="command")
    commands.add_parser("status").set_defaults(run=status)
    linking = commands.add_parser("link")
    linking.add_argument("folder", nargs="?", default="")
    linking.set_defaults(run=link)
    for name, action, count in (("steps", steps, "*"), ("make", make, "+"), ("check", check, "*"), ("save", save, "*")):
        command = commands.add_parser(name)
        command.add_argument("parts", nargs=count, type=part, metavar="part")
        command.set_defaults(run=action)
        if name == "make":
            command.add_argument("--over", action="store_true", help="write over the files that are there")
    args = parser.parse_args()
    return args.run(args)


if __name__ == "__main__":
    sys.exit(main())
