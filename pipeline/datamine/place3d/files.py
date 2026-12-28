"""Pliki modeli miejsc: wejście z eksportów (out/) i wyniki."""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
ROOT = HERE.parent.parent
SCENE = HERE / "out/scene"
LEVELS = HERE / "out/places"
MODELS = ROOT / "assets/models"
ENEMIES = ROOT / "data/enemies.json"
PUBLIC = ROOT / "data/place-models.json"
LOCAL = ROOT / "data/local/place-models.json"  # pełny opis, poza repo


def scene_bodies(scene: str) -> list[dict]:
    """Bryły sceny: {cls klasa aktora, name komponent, mesh bryła, m macierz}."""
    return json.loads((SCENE / f"{scene}.json").read_text())["parts"]


def level_actors(path: str) -> tuple[list[dict], dict[str, dict]]:
    """Eksporty poziomu i właściwości korzenia (RootComponent) każdego aktora po nazwie."""
    level = json.loads((LEVELS / f"{path}.json").read_text())

    def properties(ref: dict) -> dict:
        return level[int(ref["ObjectPath"].rsplit(".", 1)[1])].get("Properties") or {}

    return level, {o["Name"]: properties(o["Properties"]["RootComponent"]) for o in level
                   if (o.get("Properties") or {}).get("RootComponent")}


def model_path(pid: str, variant: str | None = None) -> Path:
    name = f"place-{pid}-{variant.replace(':', '-')}" if variant else f"place-{pid}"
    return MODELS / f"{name}.bin"
