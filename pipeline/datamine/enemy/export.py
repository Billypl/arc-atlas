"""Czytanie eksportu przeciwników (out/enemies, out/i18n): nazwy, balans i wygląd."""
import glob
import json
import re
from dataclasses import dataclass
from pathlib import Path

NAME_KEYS = ("ID_ENEMY", "ID_WORLDOBJECT")


class Game:
    def __init__(self, root: Path):
        self.root = root / "PioneerGame/Content"
        self.files: dict = {}

    def load(self, path: str) -> list[dict]:
        """„/Game/X/Y.Z” albo „/Game/X/Y.0” → eksporty pakietu."""
        f = self.root / (path.split(".")[0].removeprefix("/Game/") + ".json")
        if f not in self.files:
            self.files[f] = json.loads(f.read_text())
        return self.files[f]

    def find(self, pattern: str) -> list[str]:
        found = glob.glob(str(self.root / pattern), recursive=True)
        return sorted("/Game/" + str(Path(f).relative_to(self.root))[:-5] for f in found)


def of_type(exports: list[dict], *types: str) -> list[dict]:
    return [x.get("Properties") or {} for x in exports if x["Type"] in types]


def enemy_texts(i18n: Path) -> dict[str, dict]:
    """klucz nazwy → {język: tekst}"""
    out = {}
    for f in sorted(i18n.glob("*.json")):
        if f.name == "index.json":
            continue
        for table in json.loads(f.read_text()).values():
            out.update({k: v for k, v in table.items() if k.startswith(NAME_KEYS)})
    return out


def balancing(game: Game) -> dict[str, dict]:
    """klasa przeciwnika → jego DA_Balancing_C_*"""
    files = [f for f in game.find("Pioneer/Enemies/**/DA_Balancing_C_*.json") if "Enemies_Archive" not in f]
    found = [p for f in files for p in of_type(game.load(f), "BalancingEntryDataAsset")]
    return {p["EntryName"]: p for p in found if "EntryName" in p}


def name_keys(game: Game) -> dict[str, str]:
    """PersistenceDataAsset przeciwnika → klucz nazwy z DA_EnemyMetaData_*"""
    out = {}
    for f in game.find("Pioneer/Enemies/**/DA_EnemyMetaData_*.json"):
        for p in of_type(game.load(f), "UIEnemyMetaDataItem"):
            if p.get("PersistenceDataAsset") and p.get("EnemyName"):
                out[p["PersistenceDataAsset"]["ObjectPath"]] = p["EnemyName"]["Key"]
    return out


@dataclass
class Look:
    """Model i podział szkieletu na części."""
    mesh: str
    tags: dict[str, list[str]]     # kość → tagi części
    resistance: dict[str, str]     # kość → klasa odporności


def look_of(game: Game, blueprint: list[dict]) -> Look:
    """CS_* → CSSC_*: pierwszy styl z blueprintu, zwykły przed zainfekowanym."""
    styles = set(re.findall(r"/Game/[^\"]*?/CS_[A-Za-z0-9_]+(?=\.)", json.dumps(blueprint)))
    style = game.load(min(styles, key=lambda s: ("Infected" in s, s)))
    skeletal = of_type(style, "SkeletalMeshStyleComponent")
    if not skeletal:  # Tick: jedna część (statyczna bryła), a widoczny model ze szkieletem jest osobno
        frame = of_type(style, "StaticMeshStyleComponent")[0]
        return Look(mesh_name(of_type(style, "SkeletalMeshComponent")[0]), {"": frame["PartTags"]}, {})
    conf = of_type(game.load(skeletal[0]["CSSC_File"]["ObjectPath"]), "ConstructableSkeletalMeshStyleTagConfig")[0]
    bones = conf.get("MergedBoneNameToPartTagsMap") or conf["BoneNameToPartTagsMap"]
    return Look(mesh_name(skeletal[0]),
                {e["Key"]: [t for t in e["Value"] if t.startswith("Part.")] for e in bones},
                {e["Key"]: e["Value"].split("::")[1] for e in conf.get("BoneNameToPartResistanceGroup") or []})


def mesh_name(component: dict) -> str:
    return component["SkeletalMesh"]["ObjectPath"].split(".")[0].rsplit("/", 1)[1]
