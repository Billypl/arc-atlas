"""Every Blender script that renders switches the graphics card on, through the one function that does it."""
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parent.parent / "maps/scripts"
SHARED = SCRIPTS / "spot_render/cycles.py"
RENDER = "ops.render.render("
CALL = "use_gpu()"


def sources() -> dict[Path, str]:
    return {path: path.read_text(encoding="utf-8") for path in sorted(SCRIPTS.rglob("*.py"))}


def runs_with(path: Path) -> list[Path]:
    """The files that share a process with this one: its package, or only itself when it is a script of its own."""
    is_package = (path.parent / "__init__.py").exists()
    return sorted(path.parent.glob("*.py")) if is_package else [path]


def calls_it(text: str) -> bool:
    return any(line.strip().startswith(CALL) for line in text.splitlines())


class Gpu(unittest.TestCase):
    def test_every_script_that_renders_uses_the_card(self):
        texts = sources()
        renders = [path for path, text in texts.items() if RENDER in text]
        self.assertTrue(renders)
        for path in renders:
            with self.subTest(path.relative_to(SCRIPTS)):
                self.assertTrue(any(calls_it(texts[near]) for near in runs_with(path)), f"call {CALL} before rendering")

    def test_the_card_is_chosen_in_one_place(self):
        chosen = [path for path, text in sources().items() if "compute_device_type" in text]
        self.assertEqual(chosen, [SHARED])


if __name__ == "__main__":
    unittest.main()
