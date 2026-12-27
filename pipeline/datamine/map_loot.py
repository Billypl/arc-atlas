#!/usr/bin/env python3
"""Pojemniki z łupem, wraki i punkty spawnu na mapach ARC Raiders (z pozycjami).

Trzy źródła na każdej mapie:
  socket  – zwykłe siatki (szafki, biurka, auta, kosze…) z socketem `Socket.LootContainer.*`;
            gra tworzy w nim pojemnik wg `DA_LootContainer_*` (tag → klasa). Także instancje HISM/ISM.
  placed  – aktorzy postawieni w poziomie, którzy mają komponent łupu (sterty wraków, głowy barona…).
  spawn   – spawnery (`WeightedActorTypes`): skrytki łupieżców, plecaki, skrzynie, wraki ARC…;
            aktywność (`ActivityNode`) losuje, ile z nich zadziała (min/max) i w jakich wariantach rundy.

Użycie (z pipeline/datamine):
  dotnet run -- json '<regex map>' out/maps        # komórki + główne .umap (patrz EXTRACTING.md)
  python3 map_loot.py scan                         # → out/maploot/cache/*.json + out/maploot/refs.txt
  dotnet run -- json @out/maploot/refs.txt out/assets
  python3 map_loot.py scan                         # drugi raz: dociąga rodziców klas (aż refs pusty)
  python3 map_loot.py build                        # → out/maploot/<Mapa>.json + summary.md
  (opcjonalnie drugi argument: lista map po przecinku, np. `scan TheDam_02,Spaceport_01`)
Szczegóły: EXTRACTING.md, sekcja 6.
"""
import json
import math
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
MAPS = OUT / "maps/PioneerGame/Content/Pioneer/Maps"
ASSETS = OUT / "assets"
DST = OUT / "maploot"
CACHE = DST / "cache"
I18N = OUT / "i18n"

MAP_IDS = [m for m in (sys.argv[2].split(",") if len(sys.argv) > 2 else []) ] or ["TheDam_02", "Spaceport_01", "BuriedCity_01", "TheBlueGate_01", "FrozenTrail_01", "RivenTides_01", "MountainCompound"]
MAP_NAMES = {  # klucze nazw map w lokalizacji
    "TheDam_02": ("ST_MapSelection", "ID_MAPSELECTION_DAM_SHORT"),
    "Spaceport_01": ("ST_MapSelection", "ID_MAPSELECTION_SPACEPORT_SHORT"),
    "BuriedCity_01": ("ST_MapSelection", "ID_MAPSELECTION_BURIEDCITY_SHORT"),
    "TheBlueGate_01": ("ST_MapSelection", "ID_MAPSELECTION_THEBLUEGATE_SHORT"),
    "FrozenTrail_01": ("ST_Location_FrozenTrail", "ID_LOCATION_FROZENTRAIL"),
    "RivenTides_01": ("ST_Location_RivenTides", "ID_LOCATION_RIVENTIDES"),
    "MountainCompound": ("ST_Location_MountainCompound", "ID_LOCATION_MOUNTAINCOMPOUND"),
}
# Socket.LootContainer.<kategoria>.… → tag łupu wyświetlany w grze (ST_ItemDisplayTags)
CATEGORY_KEYS = {"Tech": "TECHNOLOGICAL", "Technological": "TECHNOLOGICAL"}
BASE_LAYERS = {"Gameplay_Salvage", "Navmesh_Salvage", "SmartObjects_Default", "BirdsAndTumbleweeds"}
LOOT_COMPONENTS = {"LootInteractionComponent", "ItemContainerComponent", "DynamicLootComponent"}
MESH_COMPONENTS = {"StaticMeshComponent", "InstancedStaticMeshComponent", "HierarchicalInstancedStaticMeshComponent",
                   "SplineMeshComponent", "ScatterMeshComponent"}


# ---------- ścieżki i klucze ----------

def okey(objname: str) -> str:
    """"Type'Pkg:PersistentLevel.Actor.Comp'" -> "Actor.Comp" (klucz obiektu w poziomie)."""
    inner = objname.split("'", 1)[1].rstrip("'") if "'" in objname else objname
    inner = inner.split(":", 1)[-1]
    return inner[len("PersistentLevel"):].lstrip(".") if inner.startswith("PersistentLevel") else inner


def asset_file(obj_path: str) -> Path | None:
    """/Game/A/B.C(.N) -> out/assets/PioneerGame/Content/A/B.json"""
    if not obj_path or not obj_path.startswith("/Game/"):
        return None
    p = obj_path[len("/Game/"):]
    p = p.split(".", 1)[0]
    f = ASSETS / "PioneerGame/Content" / (p + ".json")
    return f if f.exists() else _ci_index().get(str(f).lower(), f)


_CI: dict[str, Path] = {}


def _ci_index() -> dict[str, Path]:
    """Ścieżki w paczkach mają niespójną wielkość liter (Drainpipe_01 vs DrainPipe_01)."""
    if not _CI:
        for f in ASSETS.rglob("*.json"):
            _CI[str(f).lower()] = f
    return _CI


def pak_path(obj_path: str, ext: str = ".uasset") -> str:
    return "PioneerGame/Content/" + obj_path[len("/Game/"):].split(".", 1)[0] + ext


def sublevel(path: str, missing: set) -> dict | None:
    """Instancja poziomu (LI_*.umap) → zeskanowane dane (z cache)."""
    f = asset_file(path)
    if f is None or not f.exists():
        missing.add(pak_path(path, ".umap"))
        return None
    cf = CACHE / "li" / (f.stem + ".json")
    if cf.exists() and cf.stat().st_mtime >= f.stat().st_mtime:
        return json.loads(cf.read_text(encoding="utf-8"))
    data = scan_files([f])
    cf.parent.mkdir(parents=True, exist_ok=True)
    cf.write_text(json.dumps(data), encoding="utf-8")
    return data


def cls_name(objname: str) -> str:
    m = re.search(r"'([^']+)'", objname)
    return m.group(1) if m else objname


# ---------- matematyka transformacji (konwencja UE) ----------

def rot_rotator(r: dict) -> list:
    p, y, ro = (math.radians(r.get(k, 0.0)) for k in ("Pitch", "Yaw", "Roll"))
    sp, cp, sy, cy, sr, cr = math.sin(p), math.cos(p), math.sin(y), math.cos(y), math.sin(ro), math.cos(ro)
    rows = [(cp * cy, cp * sy, sp),
            (sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, -sr * cp),
            (-(cr * sp * cy + sr * sy), cy * sr - cr * sp * sy, cr * cp)]
    return [[rows[j][i] for j in range(3)] for i in range(3)]  # kolumnowo


def rot_quat(q: dict) -> list:
    x, y, z, w = (q.get(k, 0.0) for k in "XYZW")
    return [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
            [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
            [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]]


def vec(d, default=0.0):
    return [d.get("X", default), d.get("Y", default), d.get("Z", default)] if d else [default] * 3


def affine(R, s, t):
    return ([[R[i][j] * s[j] for j in range(3)] for i in range(3)], list(t))


IDENT = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]], [0, 0, 0])


def mul(a, b):
    """a ∘ b (najpierw b, potem a)."""
    A, ta = a
    B, tb = b
    M = [[sum(A[i][k] * B[k][j] for k in range(3)) for j in range(3)] for i in range(3)]
    return M, [sum(A[i][k] * tb[k] for k in range(3)) + ta[i] for i in range(3)]


def apply(a, p):
    A, t = a
    return [sum(A[i][k] * p[k] for k in range(3)) + t[i] for i in range(3)]


def rel_props(p: dict):
    return affine(rot_rotator(p.get("RelativeRotation") or {}), vec(p.get("RelativeScale3D"), 1.0), vec(p.get("RelativeLocation")))


def xform(t: dict):
    return affine(rot_quat(t.get("Rotation") or {"W": 1}), vec(t.get("Scale3D"), 1.0), vec(t.get("Translation")))


# ---------- skan map ----------

KEEP = {"RelativeLocation", "RelativeRotation", "RelativeScale3D", "AttachParent", "StaticMesh", "RootComponent",
        "WeightedActorTypes", "PlacementMethod", "PlacementPointList", "Title", "ContentTags", "Subnodes", "SubnodesMin",
        "SubnodesMax", "Activities", "SpawnerConfigs", "SpawnersMin", "SpawnersMax", "StaticSpawners", "StaticSpawnersMin",
        "StaticSpawnersMax", "GameplayTags", "Volumes", "DataLayers", "DataLayerAsset", "CookedWorldAsset", "LevelInstance",
        "bUseWeightingForChildNodeSelection", "Weight", "SpawnerMode", "RandomActorCount"}


def map_files(mid: str) -> list[Path]:
    base = MAPS / mid
    return sorted(base.glob("*_P.json")) + sorted(base.glob("*_P/_Generated_/*.json"))


def scan_map(mid: str) -> dict:
    return scan_files(map_files(mid))


def _dup_actor_names(files: list[Path]) -> set[str]:
    """top-level actor names used in more than one World Partition cell (e.g. MergedScatterActor_0)"""
    seen: dict[str, str] = {}
    dup = set()
    rx = re.compile(r'"Name": "([^"]+)",\s*"Flags": "[^"]*",\s*"Class": "[^"]*",\s*"Outer": \{\s*"ObjectName": "Level\'[^\']*:PersistentLevel\'"')
    for f in files:
        if f.parent.name != "_Generated_":
            continue
        for name in set(rx.findall(f.read_text(encoding="utf-8"))):
            if name in seen:
                dup.add(name)
            seen[name] = f.stem
    return dup


def scan_files(files: list[Path]) -> dict:
    objs: dict[str, dict] = {}
    cell_layers: dict[str, list[str]] = {}
    # actors with the same name in several cells would overwrite each other (and their components' parents):
    # key them as "<name>@<cell>" and rewrite references inside that cell
    dups = _dup_actor_names(files)
    for f in files:
        cell = f.stem if f.parent.name == "_Generated_" else ""
        text = f.read_text(encoding="utf-8")
        if cell and dups:
            for name in dups:
                text = text.replace(f"PersistentLevel.{name}.", f"PersistentLevel.{name}@{cell}.")
                text = text.replace(f"PersistentLevel.{name}'", f"PersistentLevel.{name}@{cell}'")
                text = text.replace(f'"Name": "{name}",', f'"Name": "{name}@{cell}",')
        for e in json.loads(text):
            if not cell and e["Type"] == "WorldPartitionRuntimeLevelStreamingCell":
                cell_layers[e["Name"]] = ((e.get("Properties") or {}).get("DataLayers") or {}).get("DataLayers", [])
            outer = e.get("Outer")
            okey_outer = okey(outer["ObjectName"]) if isinstance(outer, dict) else ""
            key = f"{okey_outer}.{e['Name']}" if okey_outer else e["Name"]
            props = e.get("Properties") or {}
            rec = {"t": e["Type"], "o": okey_outer, "p": {k: v for k, v in props.items() if k in KEEP}}
            if e.get("PerInstanceSMData"):
                rec["inst"] = [i["TransformData"] for i in e["PerInstanceSMData"]]
            if isinstance(e.get("Template"), dict):
                rec["tpl"] = e["Template"].get("ObjectPath")
            if not okey_outer and cell:
                rec["f"] = cell
            objs[key] = rec
    children = defaultdict(list)
    for k, r in objs.items():
        if r["o"]:
            children[r["o"]].append(k)

    # klasy aktorów → ścieżki BP (do pobrania przy brakujących właściwościach)
    class_paths = {}
    for k, r in objs.items():
        if r["t"].endswith("_C") and r.get("tpl"):
            class_paths[r["t"]] = r["tpl"]
    # komórka → nazwy warstw danych (DataLayerInstance → asset, np. RoundConfiguration_Frigate)
    dl_names = {k.rsplit(".", 1)[-1]: cls_name(r["p"]["DataLayerAsset"]["ObjectName"]) for k, r in objs.items()
                if r["t"].startswith("DataLayerInstance") and isinstance(r["p"].get("DataLayerAsset"), dict)}
    layers = {c: sorted(dl_names.get(x, x) for x in v) for c, v in cell_layers.items()}
    return {"objs": objs, "children": dict(children), "class_paths": class_paths, "cell_layers": layers}


# ---------- zasoby (BP, siatki, DA) ----------

_asset_cache: dict[Path, list | None] = {}


def load_asset(path: Path | None):
    if path is None:
        return None
    if path not in _asset_cache:
        _asset_cache[path] = json.loads(path.read_text(encoding="utf-8")) if path.exists() else None
    return _asset_cache[path]


def class_chain(bp_path: str, missing: set) -> list[list]:
    """Eksporty BP i jego rodziców (dziecko pierwsze)."""
    out, cur = [], bp_path
    while cur and cur.startswith("/Game/"):
        exp = load_asset(asset_file(cur))
        if exp is None:
            missing.add(pak_path(cur))
            break
        out.append(exp)
        gen = next((e for e in exp if e["Type"] == "BlueprintGeneratedClass"), None)
        cur = ((gen or {}).get("SuperStruct") or {}).get("ObjectPath", "")
    return out


def class_component_templates(bp_path: str, missing: set) -> dict[str, dict]:
    """nazwa komponentu → właściwości szablonu (z rodzicami; dziecko nadpisuje)."""
    res: dict[str, dict] = {}
    for exp in reversed(class_chain(bp_path, missing)):
        for e in exp:
            name = e["Name"].removesuffix("_GEN_VARIABLE")
            outer = (e.get("Outer") or {}).get("ObjectName", "")
            if e["Name"].endswith("_GEN_VARIABLE") or "Default__" in outer:
                res.setdefault(name, {"t": e["Type"]}).update(e.get("Properties") or {})
    return res


def class_has_loot(bp_path: str, missing: set) -> bool:
    return any(e["Type"] in LOOT_COMPONENTS for exp in class_chain(bp_path, missing) for e in exp)


def class_ping_title(bp_path: str, missing: set):
    for exp in class_chain(bp_path, missing):
        for e in exp:
            da = (e.get("Properties") or {}).get("PingInfoDataAsset")
            if isinstance(da, dict):
                d = load_asset(asset_file(da.get("ObjectPath", "")))
                if d is None:
                    missing.add(pak_path(da["ObjectPath"]))
                    continue
                t = (d[0].get("Properties") or {}).get("Title")
                if t:
                    return t
    return None


def mesh_sockets(mesh_path: str, missing: set) -> list[tuple[str, list]]:
    """[(tag LootContainer, pozycja w siatce)]"""
    exp = load_asset(asset_file(mesh_path))
    if exp is None:
        missing.add(pak_path(mesh_path))
        return []
    out = []
    for e in exp:
        if e["Type"] == "StaticMeshGameplayTagSocket":
            p = e.get("Properties") or {}
            for t in p.get("GameplayTags", []):
                if t.startswith("Socket.LootContainer."):
                    out.append((t, vec(p.get("RelativeLocation"))))
    return out


def loot_container_das() -> dict[str, list[str]]:
    """tag → [ścieżka klasy]"""
    res = {}
    for f in ASSETS.glob("**/DA_LootContainer_*.json"):
        for e in load_asset(f) or []:
            if e["Type"] == "LootContainerDataAsset":
                p = e["Properties"]
                res[p["LootContainerTag"]["TagName"]] = [c["ObjectPath"] for c in p.get("ContainerClasses", [])]
    return res


# ---------- budowa ----------

class World:
    def __init__(self, data: dict, missing: set):
        self.objs, self.children, self.class_paths = data["objs"], data["children"], data["class_paths"]
        self.missing = missing
        self._w: dict[str, tuple] = {}
        self._tpl: dict[str, dict] = {}

    def templates(self, actor_key: str) -> dict:
        a = self.objs.get(actor_key)
        if not a or not a["t"].endswith("_C"):
            return {}
        cls = a["t"]
        if cls not in self._tpl:
            path = self.class_paths.get(cls)
            self._tpl[cls] = class_component_templates(path, self.missing) if path else {}
        return self._tpl[cls]

    def props(self, key: str) -> dict:
        r = self.objs.get(key)
        if not r:
            return {}
        tpl = self.templates(r["o"]).get(key.rsplit(".", 1)[-1], {}) if r["o"] else {}
        merged = {k: v for k, v in tpl.items() if k in KEEP}
        merged.update(r["p"])
        return merged

    def world(self, comp_key: str, depth=0):
        if comp_key in self._w:
            return self._w[comp_key]
        p = self.props(comp_key)
        local = rel_props(p)
        parent = p.get("AttachParent")
        w = local
        if isinstance(parent, dict) and depth < 32:
            w = mul(self.world(okey(parent["ObjectName"]), depth + 1), local)
        self._w[comp_key] = w
        return w

    def actor_root(self, actor_key: str):
        r = self.objs.get(actor_key) or {}
        root = (r["p"].get("RootComponent") or {}).get("ObjectName")
        if not root:
            return IDENT
        return self.world(okey(root))


def rnd(p):
    return [round(c) for c in p]


def activity_index(w: World) -> dict[str, list[dict]]:
    """klucz spawnera → [{activity, rounds, min, max, of, pool, choices, p}]

    Drzewo aktywności losuje na dwóch poziomach:
      * ActivityNode wybiera SubnodesMin..Max z Subnodes (równo albo wg Weight,
        gdy bUseWeightingForChildNodeSelection) — to są wzajemnie wykluczające się gałęzie;
      * kontener (ActorSpawnerActivityContainer) wybiera SpawnersMin..Max ze swoich spawnerów
        — to jest „pula”. Spawnery jednej puli nie mają wag ani reguł odległości w danych.
    `choices` = gałęzie z częściowym wyborem nad pulą (od korzenia), `p` = szansa,
    że dany spawner zadziała w rundzie, w której pula jest aktywna (średnia min/max, równy wybór).
    """
    objs = w.objs
    parent = {}
    for k, r in objs.items():
        if r["t"] == "ActivityNode":
            for s in r["p"].get("Subnodes", []) or []:
                parent[okey(s["ObjectName"])] = k

    def path(node):
        parts, tags, cur = [], None, node
        while cur:
            r = objs.get(cur, {})
            title = r.get("p", {}).get("Title")
            if title and title != "None":
                parts.append(title)
            if tags is None and r.get("p", {}).get("ContentTags"):
                tags = r["p"]["ContentTags"]
            nxt = parent.get(cur)
            if not nxt:
                parts.append(r.get("o", "").removeprefix("ActivityArea_"))
            cur = nxt
        parts = list(reversed([p for p in parts if p]))
        if len(parts) > 2:  # obszar + korzeń (np. "WaterTreatment / TheDam") nic nie mówią
            parts = parts[2:]
        return " / ".join(parts), [t.removeprefix("RoundConfiguration.") for t in (tags or [])]

    def choices(node):
        """gałęzie z częściowym wyborem (k z n) na drodze od korzenia do `node`"""
        out, prob, cur = [], 1.0, node
        while cur in parent:
            up = parent[cur]
            p = objs[up]["p"]
            subs = [okey(s["ObjectName"]) for s in p.get("Subnodes") or []]
            lo, hi, n = p.get("SubnodesMin"), p.get("SubnodesMax"), len(subs)
            if n and hi is not None and hi < n:
                k = ((lo or 0) + hi) / 2
                if p.get("bUseWeightingForChildNodeSelection"):
                    ws = [objs.get(s, {}).get("p", {}).get("Weight", 1.0) for s in subs]
                    share = min(1.0, k * objs.get(cur, {}).get("p", {}).get("Weight", 1.0) / (sum(ws) or 1))
                else:
                    share = k / n
                title = objs[cur]["p"].get("Title")
                out.append({"node": up, "title": p.get("Title"), "branch": cur,
                            "branch_title": title if title and title != "None" else None,
                            "min": lo, "max": hi, "of": n, "weighted": bool(p.get("bUseWeightingForChildNodeSelection")),
                            "p": round(share, 4)})
                prob *= share
            cur = up
        return list(reversed(out)), prob

    idx = defaultdict(list)
    for k, r in objs.items():
        p = r["p"]
        refs, lo, hi = None, None, None
        if "SpawnerConfigs" in p:
            refs = [c["Spawner"]["SubPathString"] for c in p["SpawnerConfigs"]]
            lo, hi = p.get("SpawnersMin"), p.get("SpawnersMax")
        elif "StaticSpawners" in p:
            refs = [s["SubPathString"] for s in p["StaticSpawners"]]
            lo, hi = p.get("StaticSpawnersMin"), p.get("StaticSpawnersMax")
        if refs is None:
            continue
        act, rounds = path(r["o"])
        ch, prob = choices(r["o"])
        n = len(refs)
        own = min(1.0, (((lo or 0) + (hi if hi is not None else n)) / 2) / n) if n else 0
        for ref in refs:
            idx[okey(ref)].append({"activity": act, "rounds": rounds, "min": lo, "max": hi, "of": n,
                                   "pool": k, "choices": ch, "p": round(prob * own, 4)})
    return idx


def tr(text_ref: dict | None, i18n: dict) -> dict:
    if not text_ref:
        return {}
    ns = (text_ref.get("TableId") or "").rsplit(".", 1)[-1]
    key = text_ref.get("Key")
    entry = i18n.get(ns, {}).get(key)
    if entry:
        return {"en": entry.get("en"), "pl": entry.get("pl")}
    return {"en": text_ref.get("SourceString")}


def load_i18n() -> dict:
    out = {}
    for f in I18N.glob("*.json"):
        if f.name != "index.json":
            out.update(json.loads(f.read_text(encoding="utf-8")))
    return out


def humanize(cls: str) -> str:
    s = re.sub(r"^BP_(SocketContainer_|SalvageContainer_)?", "", cls).removesuffix("_C")
    return s.replace("_", " ")


def build_map(mid: str, data: dict, das: dict, i18n: dict, missing: set) -> dict:
    widget = map_widget(mid)
    groups: dict[str, dict] = {}
    spawners: list[dict] = []

    def on_map(pt) -> bool:
        if not widget:
            return True
        (x0, y0), (sx, sy) = widget["pos"], widget["size"]
        return x0 <= pt[0] <= x0 + sx and y0 <= pt[1] <= y0 + sy

    def group(gid, kind, cls_path=None, tag=None):
        if gid not in groups:
            title = class_ping_title(cls_path, missing) if cls_path else None
            nm = tr(title, i18n) if title else {}
            if not nm.get("en"):
                nm = {"en": humanize(gid)}
            if tag and (not title or nm.get("en") == "Harvestable"):
                obj = " ".join(tag.split(".")[3:])  # Socket.LootContainer.<kat>.<obiekt…>
                nm = {"en": obj, "pl": f"{nm['pl']}: {obj}"} if nm.get("en") == "Harvestable" and nm.get("pl") else {"en": obj}
            g = {"id": gid, "kind": kind, "name": nm, "class": cls_path, "points": []}
            if tag:
                seg = tag.split(".")[2]
                key = "ID_ITEMDISPLAYTAG_" + CATEGORY_KEYS.get(seg, seg.upper())
                g["tag"] = tag
                g["category"] = tr({"TableId": ".ST_ItemDisplayTags", "Key": key, "SourceString": seg}, i18n)
            groups[gid] = g
        return groups[gid]

    def add(g, pt, lay, src):
        if not on_map(pt):  # tło poza kwadratem mapy z gry (drzewa na horyzoncie itp.)
            g["offmap"] = g.get("offmap", 0) + 1
            return False
        g["points"].append(pt)
        if lay:
            g.setdefault("layers", Counter())[lay] += 1
            g.setdefault("point_layers", {})[len(g["points"]) - 1] = lay
        if src:
            g.setdefault("sources", Counter())[src] += 1
        return True

    def walk(data: dict, base, extra_layer: str, src: str, depth: int):
        w = World(data, missing)
        objs, children = w.objs, data["children"]
        cell_layers = data.get("cell_layers", {})

        def layer_of(key: str) -> str:
            """Warunek obecności: wariant rundy / pogoda; pusty = zawsze (warstwy techniczne pomijamy)."""
            a = objs.get(key.split(".", 1)[0], {})
            ls = [x.removeprefix("RoundConfiguration_") for x in cell_layers.get(a.get("f", ""), []) if x not in BASE_LAYERS]
            return "+".join(([extra_layer] if extra_layer else []) + ls)

        def at(xf, p=(0, 0, 0)):
            return rnd(apply(mul(base, xf), list(p)))

        # 1) siatki z socketami pojemników
        for k, r in objs.items():
            if r["t"] not in MESH_COMPONENTS:
                continue
            sm = w.props(k).get("StaticMesh")
            if not isinstance(sm, dict) or not sm.get("ObjectPath", "").startswith("/Game/"):
                continue
            socks = mesh_sockets(sm["ObjectPath"], missing)
            if not socks:
                continue
            cw = w.world(k)
            insts = [xform(t) for t in r.get("inst", [])] or [IDENT]
            lay = layer_of(k)
            for tag, loc in socks:
                classes = das.get(tag)
                if not classes:
                    missing.add(f"#tag {tag}")
                    continue
                g = group(classes[0].split(".", 1)[0].rsplit("/", 1)[-1], "socket", classes[0], tag)
                for it in insts:
                    add(g, at(mul(cw, it), loc), lay, src)

        # 2) postawieni aktorzy z komponentem łupu
        for k, r in objs.items():
            if r["o"] or not r["t"].endswith("_C"):
                continue
            if not any(objs[c]["t"] in LOOT_COMPONENTS for c in children.get(k, [])):
                continue
            g = group(r["t"].removesuffix("_C"), "placed", w.class_paths.get(r["t"]))
            add(g, at(w.actor_root(k)), layer_of(k), src)

        # 3) spawnery
        acts = activity_index(w)
        for k, r in objs.items():
            wat = r["p"].get("WeightedActorTypes")
            if r["o"] or not wat:
                continue
            types = []
            for x in wat:
                path = x["ActorType"]["ObjectPath"]
                if class_has_loot(path, missing):
                    types.append({"class": cls_name(x["ActorType"]["ObjectName"]).removesuffix("_C"), "path": path, "w": x.get("Weight", 1)})
            if not types:
                continue
            root = w.actor_root(k)
            comp = next((c for c in children.get(k, []) if objs[c]["t"] == "ActorSpawnerComponent"), None)
            pts = [at(mul(root, xform(pp["Transform"]))) for pp in (objs[comp]["p"].get("PlacementPointList") or [])] if comp else []
            sacts = [{**a, "pool": f"{src}:{a['pool']}" if src else a["pool"],
                      "choices": [{**c, "node": f"{src}:{c['node']}" if src else c["node"]} for c in a["choices"]]}
                     for a in acts.get(k, [])]
            sp = {"id": f"{src}:{k}" if src else k, "pos": at(root), "points": pts,
                  "types": [{"class": t["class"], "w": t["w"]} for t in types],
                  "method": (r["p"].get("PlacementMethod") or "").split("::")[-1], "activities": sacts,
                  "layer": layer_of(k) or None, "source": src or None}
            if not on_map(sp["pos"]):
                continue
            spawners.append(sp)
            for t in types:
                g = group(t["class"], "spawn", t["path"])
                add(g, sp["pos"], sp["layer"], src)
                for a in sp["activities"]:
                    ag = g.setdefault("activities", {}).setdefault(a["activity"], {
                        **{x: a[x] for x in ("activity", "rounds", "min", "max", "of", "pool", "p")}, "spawners": 0})
                    ag["spawners"] += 1
                if not sp["activities"]:
                    g["no_activity"] = g.get("no_activity", 0) + 1

        # 4) instancje poziomów (fregata, trasy Walkera, zagadki…) — rekurencyjnie
        if depth >= 4:
            return
        for k, r in objs.items():
            ref = r["p"].get("CookedWorldAsset") or r["p"].get("LevelInstance")
            if r["o"] or not isinstance(ref, dict) or not ref.get("AssetPathName"):
                continue
            sub = sublevel(ref["AssetPathName"], missing)
            if sub is None:
                continue
            name = ref["AssetPathName"].rsplit(".", 1)[-1]
            walk(sub, mul(base, w.actor_root(k)), layer_of(k), f"{src}/{name}" if src else name, depth + 1)

    walk(data, IDENT, "", "", 0)

    out_groups = []
    for g in sorted(groups.values(), key=lambda g: (g["kind"], -len(g["points"]))):
        g["count"] = len(g["points"])
        for f in ("layers", "sources"):
            if f in g:
                g[f] = dict(g[f].most_common())
        if "activities" in g:
            g["activities"] = list(g["activities"].values())
        if g["count"]:
            out_groups.append(g)
    # pule: kontener → spawnery, z których gra losuje min..max; gałęzie wyboru nad pulą
    pools: dict[str, dict] = {}
    for sp in spawners:
        for a in sp["activities"]:
            pl = pools.setdefault(a["pool"], {"id": a["pool"], **{x: a[x] for x in ("activity", "rounds", "min", "max", "of", "choices")},
                                              "p_spawner": a["p"], "spawners": []})
            pl["spawners"].append(sp["id"])
    ns, key = MAP_NAMES.get(mid, ("", ""))
    name = tr({"TableId": "." + ns, "Key": key, "SourceString": mid}, i18n)
    return {"map": mid, "name": name, "units": "cm (współrzędne świata UE)", "map_widget": widget,
            "groups": out_groups, "spawners": spawners, "pools": list(pools.values())}


def map_widget(mid: str) -> dict | None:
    """Kwadrat mapy z gry: punkt (x, y) → u = (x - pos.x) / size.x, v = (y - pos.y) / size.y na teksturze."""
    for f in (MAPS / mid).glob("DA_*MapWidgetMetaData.json"):
        for e in json.loads(f.read_text(encoding="utf-8")):
            st = (e.get("Properties") or {}).get("MapWidgetSettings")
            if st:
                return {"pos": [st["WorldPosition"]["X"], st["WorldPosition"]["Y"]],
                        "size": [st["WorldSize"]["X"], st["WorldSize"]["Y"]],
                        "texture": st["MapTexture"]["AssetPathName"]}
    return None


def fmt_name(nm: dict) -> str:
    en, pl = nm.get("en") or "?", nm.get("pl")
    if not pl or pl == en:
        return en
    return pl if pl.endswith(en) else f"{pl} ({en})"


def cond(g: dict) -> str:
    """'zawsze' / liczby wg warunku (wariant rundy, pogoda)."""
    lay = g.get("layers") or {}
    base = g["count"] - sum(lay.values())
    parts = ([f"zawsze {base}"] if base else []) + [f"{k} {v}" for k, v in list(lay.items())[:4]]
    txt = ", ".join(parts) + ("…" if len(lay) > 4 else "")
    src = g.get("sources") or {}
    if src:
        txt += "; w instancjach: " + ", ".join(f"{k} {v}" for k, v in list(src.items())[:3]) + ("…" if len(src) > 3 else "")
    return txt


def summary_md(res: dict) -> list[str]:
    nm = res["name"]
    out = [f"\n## {fmt_name(nm)} — `{res['map']}`\n"]
    gs = {k: [g for g in res["groups"] if g["kind"] == k] for k in ("spawn", "placed", "socket")}
    out.append("### Spawnery (losowane w rundzie)\n\n| Obiekt | Klasa | Punkty | Aktywność: ile spawnerów z puli (warianty rund) |\n|---|---|---|---|")
    for g in gs["spawn"]:
        acts = "; ".join(
            f"{a['activity']}: {a['min']}–{a['max']} z {a['of']}" + (f" ({', '.join(a['rounds'][:3])}{'…' if len(a['rounds']) > 3 else ''})" if a["rounds"] else "")
            for a in g.get("activities", [])[:3]) or "—"
        if g.get("no_activity"):
            acts += f"; bez aktywności (skrypt/quest?): {g['no_activity']}"
        out.append(f"| {fmt_name(g['name'])} | `{g['id']}` | {g['count']} | {acts} |")
    out.append("\n### Postawione na mapie\n\n| Obiekt | Klasa | Ile | Kiedy |\n|---|---|---|---|")
    for g in gs["placed"]:
        out.append(f"| {fmt_name(g['name'])} | `{g['id']}` | {g['count']} | {cond(g)} |")
    out.append("\n### Pojemniki w sprzętach (sockety) wg kategorii łupu\n\n| Kategoria | Miejsc | Kiedy | Najczęstsze |\n|---|---|---|---|")
    cats: dict[str, list] = defaultdict(list)
    for g in gs["socket"]:
        cats[fmt_name(g.get("category") or {"en": "?"})].append(g)
    for cat, lst in sorted(cats.items(), key=lambda kv: -sum(g["count"] for g in kv[1])):
        top = ", ".join(f"{fmt_name(g['name'])} {g['count']}" for g in lst[:6])
        tot = {"count": sum(g["count"] for g in lst), "layers": Counter(), "sources": Counter()}
        for g in lst:
            tot["layers"].update(g.get("layers") or {})
            tot["sources"].update(g.get("sources") or {})
        tot["layers"], tot["sources"] = dict(tot["layers"].most_common()), dict(tot["sources"].most_common())
        out.append(f"| {cat} | {tot['count']} | {cond(tot)} | {top} |")
    return out


def cmd_scan() -> int:
    CACHE.mkdir(parents=True, exist_ok=True)
    das = loot_container_das()
    missing: set = set()
    for mid in MAP_IDS:
        cf = CACHE / f"{mid}.json"
        if cf.exists():
            data = json.loads(cf.read_text(encoding="utf-8"))
        else:
            if not map_files(mid):
                print(f"{mid}: brak plików w {MAPS}", file=sys.stderr)
                continue
            data = scan_map(mid)
            cf.write_text(json.dumps(data), encoding="utf-8")
        build_map(mid, data, das, {}, missing)  # tylko by zebrać brakujące zasoby
        print(f"{mid}: {len(data['objs'])} obiektów, brakujących zasobów razem {len(missing)}")
    for classes in das.values():  # klasy pojemników z DA (do nazw z PingInfo)
        for c in classes:
            class_ping_title(c, missing)
    refs = sorted(m for m in missing if not m.startswith("#"))
    (DST / "refs.txt").write_text("\n".join(refs) + "\n", encoding="utf-8")
    tags = sorted(m for m in missing if m.startswith("#"))
    print(f"refs.txt: {len(refs)} plików do pobrania; tagi bez DA: {len(tags)}")
    for t in tags[:20]:
        print("  ", t)
    return 0


def cmd_build() -> int:
    das = loot_container_das()
    i18n = load_i18n()
    missing: set = set()
    summary = ["# Łup na mapach\n"]
    for mid in MAP_IDS:
        cf = CACHE / f"{mid}.json"
        if not cf.exists():
            print(f"{mid}: brak cache — najpierw scan", file=sys.stderr)
            continue
        res = build_map(mid, json.loads(cf.read_text(encoding="utf-8")), das, i18n, missing)
        (DST / f"{mid}.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
        summary += summary_md(res)
        print(f"{mid}: {sum(g['count'] for g in res['groups'])} punktów w {len(res['groups'])} grupach, {len(res['spawners'])} spawnerów")
    (DST / "summary.md").write_text("\n".join(summary) + "\n", encoding="utf-8")
    missing = {m for m in missing if not m.startswith("#")}
    if missing:
        print(f"uwaga: {len(missing)} brakujących zasobów (uruchom scan + eksport refs)", file=sys.stderr)
    return 0


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "build"
    sys.exit({"scan": cmd_scan, "build": cmd_build}[cmd]())
