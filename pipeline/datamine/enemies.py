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
"""
import glob
import json
import os
import re
import struct
import sys
from array import array
from collections import Counter
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
P = "Part.Decorator."
SKIP_TYPES = {"SnitchDrone_Onboarding"}  # wariant samouczka, ten sam model
SKIP_MATS = re.compile(r"decal|scandisplay", re.I)  # naklejki i ekrany leżą tuż nad powierzchnią i migoczą
# Kolejność: gdy część ma kilka tagów ID, nazwę daje pierwszy pasujący.
KINDS = ["Frame", "Joint", "Core", "Head", "Radar", "Thruster", "Eye", "Sensor", "Laser", "Weapon", "Turret", "Segment", "HatchFrame", "Hatch",
         "Antenna", "Claw", "Flap", "Wing", "Fan", "Spinner", "Spawner", "Vent", "Interior", "Actuator", "Wheel", "Hull", "Armor",
         "Ankle", "Foot", "Leg", "Arm", "Neck", "HeadPivot", "Subframe", "FootCollision", "NeckPivot", "Rollbot", "DummyRoot"]


def match(query: dict, tags: list[str]) -> bool:
    """FGameplayTagQuery: strumień [wersja, jest_korzeń, typ, liczba, ...]; typy 1–3 i 7–8 to tagi, 4–6 podwyrażenia."""
    names = [t["TagName"] for t in query.get("TagDictionary") or []]
    s = query.get("QueryTokenStream") or []
    if len(s) < 4 or not s[1]:
        return False
    pos = 2

    def has(tag: str, exact: bool) -> bool:
        return any(t == tag or (not exact and t.startswith(tag + ".")) for t in tags)

    def expr() -> bool:
        nonlocal pos
        kind, n = s[pos], s[pos + 1]
        pos += 2
        if kind in (1, 2, 3, 7, 8):
            vals = [has(names[i], kind >= 7) for i in s[pos:pos + n]]
            pos += n
        elif kind in (4, 5, 6):
            vals = [expr() for _ in range(n)]
        else:
            raise ValueError(f"unknown tag query expression {kind}")
        return any(vals) if kind in (1, 4, 7) else all(vals) if kind in (2, 5, 8) else not any(vals)

    return expr()


def rule_hp(rules: list[dict], tags: list[str]) -> float | None:
    """HP części; kilka pasujących reguł o różnym HP to błąd (kolejność gry jest nieznana)."""
    hits = {r["Health"] for r in rules if match(r["IdentifierQuery"], tags)}
    if len(hits) > 1:
        raise ValueError(f"{tags}: ambiguous HP {sorted(hits)}")
    return hits.pop() if hits else None


def num(v: float):
    return int(v) if v == int(v) else round(v, 2)


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def describe(tags: list[str], res: str | None) -> dict:
    ids = [t[len(P) + 3:] for t in tags if t.startswith(P + "ID.")]
    d: dict = {}
    kind = next((k for k in KINDS if any(i == k or i.startswith(k + ".") for i in ids)), None)
    weak = P + "Group.Weakpoint" in tags or res == "WeakPoint"
    d["k"] = kind or ("Weakpoint" if weak else "Inner")
    if kind in ("Armor", "Weapon", "Thruster"):
        sub = next((i[len(kind) + 1:] for i in ids if i.startswith(kind + ".")), "")
        if sub:
            d["sub"] = sub
    if kind in ("Leg", "Joint", "Arm"):
        for s in ("Upper", "Lower"):
            if P + "Group.Relative." + s in tags:
                d["pos"] = s
    d["cls"] = "WeakPoint" if weak else "Critical" if P + "Group.Critical" in tags else res or "Normal"
    if any("Indestruct" in t for t in tags):
        d["ind"] = 1
    return d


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
        return sorted("/Game/" + str(Path(f).relative_to(self.root))[:-5] for f in glob.glob(str(self.root / pattern), recursive=True))


def of_type(exports: list[dict], *types: str) -> list[dict]:
    return [x.get("Properties") or {} for x in exports if x["Type"] in types]


def read_mesh(skel: Path, name: str):
    meta = json.loads((skel / f"{name}.json").read_text())
    raw = (skel / f"{name}.bin").read_bytes()
    n = meta["verts"]
    pos = array("f", raw[:n * 12])
    bone = array("H", raw[n * 12:n * 14])
    idx = array("I", raw[n * 14:])
    return meta, pos, bone, idx


def build_model(skel: Path, name: str, part_of_bone, out: Path) -> tuple[dict, Counter]:
    """Skleja wierzchołki jednej części (szwy UV i normalnych są zbędne), kwantuje do 16 bitów, sortuje trójkąty po częściach.
    Plik: u16 x,y,z na wierzchołek (0…65535 w obrębie `size`), potem u16 indeksy. Osie three.js: UE (x, y, z) → (x, z, y) cm."""
    meta, pos, bone, idx = read_mesh(skel, name)
    tris: dict[int, list] = {}
    for s in meta["sections"]:
        if SKIP_MATS.search(s["mat"] or ""):
            continue
        for i in range(s["first"], s["first"] + s["faces"] * 3, 3):
            t = idx[i:i + 3]
            parts = [part_of_bone(bone[v]) for v in t]
            tris.setdefault(Counter(parts).most_common(1)[0][0], []).append(t)
    used = {v for ts in tris.values() for t in ts for v in t}
    lo = [min(pos[v * 3 + a] for v in used) for a in range(3)]
    hi = [max(pos[v * 3 + a] for v in used) for a in range(3)]
    q = 65535 / max(hi[a] - lo[a] for a in range(3))
    verts, index, groups = [], [], []
    for part in sorted(tris):
        seen: dict = {}
        start = len(index)
        for t in tris[part]:
            face = []
            for v in t:
                key = tuple(round((pos[v * 3 + a] - lo[a]) * q) for a in (0, 2, 1))
                if key not in seen:
                    seen[key] = len(verts)
                    verts.append(key)
                face.append(seen[key])
            if len(set(face)) == 3:  # zamiana osi odbija model, ale UE ma odwrotny kierunek ścian: kolejność zostaje
                index += face
        groups.append([part, start, len(index) - start])
    if len(verts) > 65535:
        raise ValueError(f"{name}: {len(verts)} vertices do not fit 16-bit indices")
    flat = [c for v in verts for c in v]
    out.write_bytes(struct.pack(f"<{len(flat)}H{len(index)}H", *flat, *index))
    return ({"v": len(verts), "i": len(index), "cm": round(65535 / q, 1),
             "size": [round(hi[a] - lo[a]) for a in (0, 2, 1)], "groups": groups}, Counter({p: len(t) for p, t in tris.items()}))


def main() -> None:
    game = Game(Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "out/enemies")
    skel = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE / "out/skel"
    models = ROOT / "assets/models"
    models.mkdir(exist_ok=True)
    names = {k: v for f in sorted((HERE / "out/i18n").glob("*.json")) if f.name != "index.json"
             for table in json.loads(f.read_text()).values() for k, v in table.items() if k.startswith(("ID_ENEMY", "ID_WORLDOBJECT"))}
    balance = {}
    for f in game.find("Pioneer/Enemies/**/DA_Balancing_C_*.json"):
        if "Enemies_Archive" not in f:
            for p in of_type(game.load(f), "BalancingEntryDataAsset"):
                if "EntryName" in p:
                    balance[p["EntryName"]] = p
    meta_names = {}
    for f in game.find("Pioneer/Enemies/**/DA_EnemyMetaData_*.json"):
        for p in of_type(game.load(f), "UIEnemyMetaDataItem"):
            if p.get("PersistenceDataAsset") and p.get("EnemyName"):
                meta_names[p["PersistenceDataAsset"]["ObjectPath"]] = p["EnemyName"]["Key"]

    enemies = []
    for f in game.find("Pioneer/Enemies/**/DA_EnemyType_*.json"):
        code = f.rsplit("DA_EnemyType_", 1)[1]
        et = of_type(game.load(f), "EnemyTypeDataAsset")[0]
        if et.get("DevelopmentAvailability") != "EDevelopmentAvailability::UserFacing" or code in SKIP_TYPES:
            continue
        cls_path = et["EnemyTypeClass"]["AssetPathName"]
        cls = cls_path.rsplit(".", 1)[1][:-2]
        key = meta_names.get((et.get("PersistenceDataAsset") or {}).get("ObjectPath"))
        if not key:
            print(f"! {code}: no name in DA_EnemyMetaData, skipped", file=sys.stderr)
            continue
        text = names[key]
        eid = slug(text["en"])
        bal = balance[cls]
        rules = bal["AttributeData"]
        blueprint = game.load(cls_path)
        styles = sorted(set(re.findall(r"/Game/[^\"]*?/CS_[A-Za-z0-9_]+(?=\.)", json.dumps(blueprint))), key=lambda s: ("Infected" in s, s))
        style = game.load(styles[0])
        sk = of_type(style, "SkeletalMeshStyleComponent")
        if sk:
            conf = of_type(game.load(sk[0]["CSSC_File"]["ObjectPath"]), "ConstructableSkeletalMeshStyleTagConfig")[0]
            tagmap = {e["Key"]: [t for t in e["Value"] if t.startswith("Part.")]
                      for e in conf.get("MergedBoneNameToPartTagsMap") or conf["BoneNameToPartTagsMap"]}
            res = {e["Key"]: e["Value"].split("::")[1] for e in conf.get("BoneNameToPartResistanceGroup") or []}
            mesh_path = sk[0]["SkeletalMesh"]["ObjectPath"]
        else:  # Tick: jedna część (statyczna bryła), a widoczny model ze szkieletem jest osobno
            frame = of_type(style, "StaticMeshStyleComponent")[0]
            mesh_path = of_type(style, "SkeletalMeshComponent")[0]["SkeletalMesh"]["ObjectPath"]
            tagmap, res = {"": frame["PartTags"]}, {}
        mesh = mesh_path.split(".")[0].rsplit("/", 1)[1]
        bones = json.loads((skel / f"{mesh}.json").read_text())["bones"]

        # części o tym samym opisie i HP (lewa/prawa, przednia/tylna) są jedną pozycją z liczbą sztuk
        parts: list[dict] = []
        part_tags: list[list[list[str]]] = []
        by_bone: dict[str, int] = {}
        for bone, tags in tagmap.items():
            if not tags:
                continue
            d = describe(tags, res.get(bone))
            hp = rule_hp(rules, tags)
            if hp is not None:
                d["hp"] = num(hp)
            same = next((i for i, x in enumerate(parts) if {k: v for k, v in x.items() if k != "n"} == d), None)
            if same is None:
                same = len(parts)
                parts.append({**d, "n": 0})
                part_tags.append([])
            parts[same]["n"] += 1
            part_tags[same].append(tags)
            by_bone[bone] = same
        root = next((i for i, p in enumerate(parts) if p["k"] in ("Frame", "DummyRoot")), 0)

        def part_of_bone(b: int) -> int:
            while b >= 0:
                if bones[b]["name"] in by_bone:
                    return by_bone[bones[b]["name"]]
                b = bones[b]["parent"]
            return root

        model, count = build_model(skel, mesh, part_of_bone, models / f"{eid}.bin")

        # co odpada po zniszczeniu części
        breaks = set()
        for hs in of_type(blueprint, "HealthService"):
            for ev in hs.get("ChainDestructionEventDefinitions") or []:
                trig = [i for i, ts in enumerate(part_tags) if any(match(ev["TriggerEvent"]["AffectedPartQuery"], t) for t in ts)]
                gone = [i for i, ts in enumerate(part_tags) if any(match(ev["PartsToDestroyQuery"], t) for t in ts)]
                breaks |= {(a, b) for a in trig for b in gone if a != b}
        attacks = []
        for a in bal.get("DamageData") or []:
            if a.get("Damage"):
                hit = [i for i, ts in enumerate(part_tags) if any(match(a["IdentifierQuery"], t) for t in ts)]
                attacks.append({"dmg": num(a["Damage"]), "type": a["DamageType"].split("::")[1], "parts": hit})

        # części bez geometrii (osie, kolizje) zostają tylko, gdy są słabym punktem albo coś o nich mówi
        keep = [i for i, p in enumerate(parts) if count.get(i) or (p["cls"] in ("WeakPoint", "Critical") and "hp" in p)]
        new = {old: i for i, old in enumerate(keep)}
        frame_hp = [p["hp"] for p in parts if p["k"] == "Frame" and "hp" in p] or [p["hp"] for p in parts if p["k"] == "DummyRoot" and "hp" in p]
        for old in breaks:
            if old[0] in new and old[1] in new:
                parts[old[0]].setdefault("breaks", []).append(new[old[1]])
        for p in parts:
            if "breaks" in p:
                p["breaks"].sort()
        for i, p in enumerate(parts):
            if not count.get(i):
                p["nogeo"] = 1
        model["groups"] = [[new[g[0]], *g[1:]] for g in model["groups"]]
        enemies.append({
            "id": eid, "code": code, "name": {"en": text["en"], "pl": text.get("pl") or text["en"]},
            **({"hp": frame_hp[0]} if frame_hp else {}),
            "parts": [parts[i] for i in keep],
            "attacks": [{**a, "parts": [new[i] for i in a["parts"] if i in new]} for a in attacks],
            "model": model,
        })
    ids = [e["id"] for e in enemies]
    if len(set(ids)) != len(ids):
        raise SystemExit(f"duplicate ids: {ids}")
    for old in models.glob("*.bin"):
        if old.stem not in ids:
            old.unlink()
    enemies.sort(key=lambda e: e["name"]["en"])
    version = (Path(os.environ.get("ARC_KEYS", "/mnt/d/ArcRaiders-backup/build-26619995/keys")) / "VERSION")
    out = {"version": version.read_text().strip() if version.is_file() else "", "enemies": enemies}
    (ROOT / "data/enemies.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")).replace('{"id"', '\n{"id"') + "\n", encoding="utf-8")
    size = sum(p.stat().st_size for p in models.glob("*.bin"))
    print(f"{len(enemies)} enemies → enemies.json, models/ {size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
