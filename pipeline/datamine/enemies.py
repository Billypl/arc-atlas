#!/usr/bin/env python3
"""Przeciwnicy ARC z plików gry: HP części, słabe punkty, ataki i uproszczona geometria.

Użycie (po krokach z EXTRACTING.md §7):  python3 enemies.py [out/enemies] [out/skel]
Zapisuje:  ../../data/enemies.json          dane na stronę (w repo)
           ../../assets/models/<id>.bin       geometria bez tekstur (poza repo, jak icons/)

Skąd co jest:
- DA_EnemyType_*   lista przeciwników z gry (UserFacing) i ich blueprint C_*;
- DA_Balancing_C_* HP i obrażenia: każda reguła to zapytanie o tagi części;
- CS_* → CSSC_/CSSM_*  mapa kość → tagi części i klasa odporności, oraz model SK_*;
- C_*.HealthService    co odpada po zniszczeniu której części.
Trójkąt modelu należy do części, której kość ma największą wagę; kość bez tagów należy do najbliższego rodzica z tagami.
Kod jest w enemy/.
"""
import json
import os
import re
import sys
from pathlib import Path

from enemy.export import Game, balancing, enemy_texts, look_of, name_keys, of_type
from enemy.model import bones_of, build_model
from enemy.parts import Parts, attacks, breaks

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
MODELS = ROOT / "assets/models"
KEYS = Path(os.environ.get("ARC_KEYS", "/mnt/d/ArcRaiders-backup/build-26619995/keys"))
SKIP_TYPES = {"SnitchDrone_Onboarding"}  # wariant samouczka, ten sam model


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def shown_types(game: Game) -> list[tuple[str, dict]]:
    """[(kod, DA_EnemyType_*)] przeciwników, których gra pokazuje graczom"""
    out = []
    for f in game.find("Pioneer/Enemies/**/DA_EnemyType_*.json"):
        code, data = f.rsplit("DA_EnemyType_", 1)[1], of_type(game.load(f), "EnemyTypeDataAsset")[0]
        if data.get("DevelopmentAvailability") == "EDevelopmentAvailability::UserFacing" and code not in SKIP_TYPES:
            out.append((code, data))
    return out


def renumbered(parts: Parts, keep: list[int], broken: set[tuple[int, int]], triangles: dict[int, int]) -> list[dict]:
    """Zostające części, z "breaks" w nowych numerach."""
    new = {old: i for i, old in enumerate(keep)}
    out = []
    for i in keep:
        part = dict(parts.list[i])
        falls = sorted(new[b] for a, b in broken if a == i and b in new)
        if falls:
            part["breaks"] = falls
        if not triangles.get(i):
            part["nogeo"] = 1
        out.append(part)
    return out


def enemy(game: Game, skel: Path, code: str, class_path: str, text: dict, balance: dict) -> tuple[dict, bytes]:
    """(wpis w enemies.json, plik modelu)"""
    blueprint = game.load(class_path)
    look = look_of(game, blueprint)
    parts, bones = Parts(look, balance["AttributeData"]), bones_of(skel, look.mesh)
    raw, model, triangles = build_model(skel, look.mesh, lambda b: parts.of_bone(bones, b))
    keep = parts.worth_showing(triangles)
    new = {old: i for i, old in enumerate(keep)}
    model["groups"] = [[new[g[0]], *g[1:]] for g in model["groups"]]
    out = {"id": slug(text["en"]), "code": code, "name": {"en": text["en"], "pl": text.get("pl") or text["en"]}}
    hp = parts.hp()
    if hp is not None:
        out["hp"] = hp
    out["parts"] = renumbered(parts, keep, breaks(parts, blueprint), triangles)
    out["attacks"] = [{**a, "parts": [new[i] for i in a["parts"] if i in new]} for a in attacks(parts, balance.get("DamageData") or [])]
    out["model"] = model
    return out, raw


def save_models(files: dict[str, bytes], models: Path) -> None:
    """Zapisuje modele i usuwa te po przeciwnikach, których już nie ma. Modele miejsc (place-*) należą do place_models.py."""
    for name, raw in files.items():
        (models / f"{name}.bin").write_bytes(raw)
    for old in models.glob("*.bin"):
        if old.stem not in files and not old.stem.startswith("place-"):
            old.unlink()


def save_descriptions(enemies: list[dict]) -> None:
    version = KEYS / "VERSION"
    out = {"version": version.read_text().strip() if version.is_file() else "", "enemies": enemies}
    text = json.dumps(out, ensure_ascii=False, separators=(",", ":")).replace('{"id"', '\n{"id"')
    (ROOT / "data/enemies.json").write_text(text + "\n", encoding="utf-8")


def main() -> None:
    game = Game(Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "out/enemies")
    skel = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE / "out/skel"
    MODELS.mkdir(exist_ok=True)
    texts, balance, keys = enemy_texts(HERE / "out/i18n"), balancing(game), name_keys(game)
    enemies, files = [], {}
    for code, data in shown_types(game):
        key = keys.get((data.get("PersistenceDataAsset") or {}).get("ObjectPath"))
        if not key:
            print(f"! {code}: no name in DA_EnemyMetaData, skipped", file=sys.stderr)
            continue
        class_path = data["EnemyTypeClass"]["AssetPathName"]
        described, raw = enemy(game, skel, code, class_path, texts[key], balance[class_path.rsplit(".", 1)[1][:-2]])
        if described["id"] in files:
            raise SystemExit(f"duplicate id: {described['id']}")
        enemies.append(described)
        files[described["id"]] = raw
    enemies.sort(key=lambda e: e["name"]["en"])
    save_models(files, MODELS)
    save_descriptions(enemies)
    print(f"{len(enemies)} enemies → enemies.json, models/ {sum(map(len, files.values())) / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
