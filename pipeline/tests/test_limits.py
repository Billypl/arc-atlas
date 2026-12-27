"""Rozmiar kodu z CLAUDE.md dla Pythona, C# i skryptów powłoki: długość pliku, szerokość linii, jedna instrukcja w linii.

Starsze pliki ponad limitem są w limits.json, a ich liczby mogą tylko maleć. Obniża je:
LOWER_LIMITS=1 python3 pipeline/tests/test_limits.py
"""
import ast
import json
import os
import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
LIST = Path(__file__).resolve().parent / "limits.json"
MAX_WIDTH = 140
# Ile wolno: linii w pliku, linii szerszych niż MAX_WIDTH, instrukcji dopisanych w tej samej linii.
LIMIT = {"lines": 300, "wide": 0, "packed": 0}

CS_TEXT = re.compile(
    r'"""[\s\S]*?"""'                 # surowy napis
    r'|\$?@\$?"(?:[^"]|"")*"'         # napis dosłowny
    r'|\$?"(?:\\.|[^"\\\n])*"'        # zwykły napis
    r"|'(?:\\.|[^'\\\n])+'"           # znak
    r"|//[^\n]*|/\*[\s\S]*?\*/"       # komentarz
)


def packed_python(code):
    """Instrukcje zaczynające się w linii, w której skończyła się poprzednia."""
    count = 0
    for node in ast.walk(ast.parse(code)):
        for field in ("body", "orelse", "finalbody"):
            block = getattr(node, field, None)
            if isinstance(block, list):
                count += sum(a.end_lineno == b.lineno for a, b in zip(block, block[1:]))
    return count


def packed_csharp(code):
    """Średniki, po których w tej samej linii jest dalszy kod. Pomija for (…;…;…), { get; set; } i napisy."""
    code = CS_TEXT.sub("_", code)
    code = re.sub(r"\{\s*(?:(?:private |protected |internal )?(?:get|set|init);\s*)+\}", "_", code)
    count = depth = 0
    for i, char in enumerate(code):
        if char in "([":
            depth += 1
        elif char in ")]":
            depth -= 1
        elif char == ";" and depth == 0:
            rest = code[i + 1:].split("\n", 1)[0]
            count += bool(rest.strip(" \t\r_});,"))
    return count


PACKED = {".py": packed_python, ".cs": packed_csharp, ".sh": lambda code: 0}


def measure(path):
    code = path.read_text(encoding="utf-8")
    lines = code.splitlines()
    return {
        "lines": len(lines),
        "wide": sum(len(line) > MAX_WIDTH for line in lines),
        "packed": PACKED[path.suffix](code),
    }


def code_files():
    """Kod poza stroną, także jeszcze niedodany do gita. Bez testów i cudzych skilli z .agents/."""
    args = ["git", "ls-files", "--cached", "--others", "--exclude-standard", "--deduplicate", "--", "*.py", "*.cs", "*.sh"]
    names = subprocess.run(args, cwd=ROOT, check=True, capture_output=True, text=True).stdout.splitlines()
    return [n for n in names if not n.startswith((".", "pipeline/tests/")) and (ROOT / n).exists()]


def lowered(listed, now):
    """Zostawia na liście tylko to, co nadal jest ponad limitem, i nigdy nie podnosi liczby."""
    result = {}
    for name, old in listed.items():
        over = {m: min(n, now[name][m]) for m, n in old.items() if name in now and now[name][m] > LIMIT[m]}
        if over:
            result[name] = over
    return result


def problems(listed, now):
    found = []
    for name, counts in now.items():
        for metric, count in counts.items():
            allowed = listed.get(name, {}).get(metric, LIMIT[metric])
            if count > allowed:
                found.append(f"{name}: {metric} {count}, allowed {allowed}. Extract, don't squeeze.")
    return found


class SizeLimits(unittest.TestCase):
    maxDiff = None

    def test_packed_python(self):
        self.assertEqual(packed_python("a = 1\nb = 'x; y'  # c; d\nif a: b()\n"), 0)
        self.assertEqual(packed_python("a = 1; b = 2; c = 3\n"), 2)
        self.assertEqual(packed_python("if a: b(); c()\n"), 1)

    def test_packed_csharp(self):
        self.assertEqual(packed_csharp('for (int i = 0; i < 2; i++) A();\nvar s = "a; b"; // c; d\n'), 0)
        self.assertEqual(packed_csharp("public int X { get; set; }\nif (a) { B(); }\n"), 0)
        self.assertEqual(packed_csharp("{ skip++; continue; }\n"), 1)

    def test_every_file_and_the_list_only_shrinks(self):
        now = {name: measure(ROOT / name) for name in code_files()}
        listed = json.loads(LIST.read_text(encoding="utf-8"))
        self.assertEqual(problems(listed, now), [])

        tight = lowered(listed, now)
        if os.environ.get("LOWER_LIMITS"):
            LIST.write_text(json.dumps(tight, indent=2) + "\n", encoding="utf-8")
        else:
            self.assertEqual(listed, tight, "the code got smaller: lower the list (see the top of this file)")


if __name__ == "__main__":
    unittest.main()
