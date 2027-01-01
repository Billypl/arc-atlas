"""Przejście przez poziom: pojemniki w sprzętach, postawieni aktorzy, spawnery i zagnieżdżone instancje poziomów."""
from dataclasses import dataclass, field
from collections.abc import Callable

from .activities import activity_index
from .assets import LOOT_COMPONENTS, class_has_loot, mesh_sockets
from .files import cls_name
from .groups import Groups
from .scan import sublevel
from .transforms import IDENT, mul, xform
from .world import MESH_COMPONENTS, World

BASE_LAYERS = {"Gameplay_Salvage", "Navmesh_Salvage", "SmartObjects_Default", "BirdsAndTumbleweeds"}
MAX_NESTED = 4  # instancji poziomów w sobie


def method_of(placement: dict) -> str:
    """Sposób ustawiania; gra nie zapisuje wartości domyślnej."""
    return placement.get("PlacementMethod", "SpawnerLocation").split("::")[-1]


@dataclass
class MapLoot:
    """Wynik zbierany z całej mapy i to, czego do tego trzeba."""
    das: dict[str, list[str]]  # tag socketu → klasy pojemników
    missing: set
    groups: Groups
    place: Callable            # (transformacja, punkt) → punkt w wyniku
    spawners: list[dict] = field(default_factory=list)


class Level:
    """Poziom mapy albo jego instancja: `base` ustawia ją na mapie, `layer` to warunek obecności, `source` jej nazwa."""

    def __init__(self, loot: MapLoot, data: dict, base=IDENT, layer: str = "", source: str = "", depth: int = 0):
        self.loot, self.data, self.base = loot, data, base
        self.layer, self.source, self.depth = layer, source, depth
        self.w = World(data, loot.missing)
        self.objs, self.children = self.w.objs, data["children"]

    def collect(self) -> None:
        self.furniture()
        self.placed_actors()
        self.spawner_actors()
        self.nested_levels()

    def layer_of(self, key: str) -> str:
        """Warunek obecności: wariant rundy / pogoda; pusty = zawsze (warstwy techniczne pomijamy)."""
        actor = self.objs.get(key.split(".", 1)[0], {})
        layers = self.data.get("cell_layers", {}).get(actor.get("f", ""), [])
        own = [x.removeprefix("RoundConfiguration_") for x in layers if x not in BASE_LAYERS]
        return "+".join(([self.layer] if self.layer else []) + own)

    def at(self, xf, p=(0, 0, 0)) -> list:
        return self.loot.place(mul(self.base, xf), list(p))

    def named(self, key: str) -> str:
        """Klucz obiektu wyjątkowy na całej mapie."""
        return f"{self.source}:{key}" if self.source else key

    def furniture(self) -> None:
        """1) siatki z socketami pojemników"""
        for k, r in self.objs.items():
            if r["t"] not in MESH_COMPONENTS:
                continue
            mesh = self.w.props(k).get("StaticMesh")
            if not isinstance(mesh, dict) or not mesh.get("ObjectPath", "").startswith("/Game/"):
                continue
            sockets = mesh_sockets(mesh["ObjectPath"], self.loot.missing)
            if sockets:
                self.add_sockets(k, r, sockets)

    def add_sockets(self, k: str, r: dict, sockets: list[tuple[str, list]]) -> None:
        component, layer = self.w.world(k), self.layer_of(k)
        instances = [xform(t) for t in r.get("inst", [])] or [IDENT]
        for tag, offset in sockets:
            classes = self.loot.das.get(tag)
            if not classes:
                self.loot.missing.add(f"#tag {tag}")
                continue
            g = self.loot.groups.get(classes[0].split(".", 1)[0].rsplit("/", 1)[-1], "socket", classes[0], tag)
            for it in instances:
                self.loot.groups.add_point(g, self.at(mul(component, it), offset), layer, self.source)

    def placed_actors(self) -> None:
        """2) postawieni aktorzy z komponentem łupu"""
        for k, r in self.objs.items():
            if r["o"] or not r["t"].endswith("_C"):
                continue
            if any(self.objs[c]["t"] in LOOT_COMPONENTS for c in self.children.get(k, [])):
                g = self.loot.groups.get(r["t"].removesuffix("_C"), "placed", self.w.class_paths.get(r["t"]))
                self.loot.groups.add_point(g, self.at(self.w.actor_root(k)), self.layer_of(k), self.source)

    def spawner_actors(self) -> None:
        """3) spawnery"""
        activities = activity_index(self.w)
        for k, r in self.objs.items():
            types = [] if r["o"] else self.loot_types(r)
            if not types:
                continue
            spawner = self.spawner(k, r, types, activities.get(k, []))
            if not self.loot.groups.on_map(spawner["pos"]):
                continue
            self.loot.spawners.append(spawner)
            for t in types:
                g = self.loot.groups.get(t["class"], "spawn", t["path"])
                self.loot.groups.add_point(g, spawner["pos"], spawner["layer"], self.source)
                self.loot.groups.add_activities(g, spawner["activities"])

    def loot_types(self, r: dict) -> list[dict]:
        """Co spawner może postawić, bez rzeczy, w których nie ma łupu."""
        types = []
        for x in r["p"].get("WeightedActorTypes") or []:
            path = x["ActorType"]["ObjectPath"]
            if class_has_loot(path, self.loot.missing):
                types.append({"class": cls_name(x["ActorType"]["ObjectName"]).removesuffix("_C"), "path": path,
                              "w": x.get("Weight", 1)})
        return types

    def placement(self, k: str) -> dict:
        """Pola komponentu spawnera, razem z ustawionymi w jego blueprincie."""
        comp = next((c for c in self.children.get(k, []) if self.objs[c]["t"] == "ActorSpawnerComponent"), None)
        return self.w.props(comp) if comp else {}

    def spawn_points(self, k: str, root) -> list[list]:
        """Lista punktów liczy się tylko przy metodzie PointList; bez niej obiekt staje w miejscu spawnera,
        a lista jest nieużywaną pozostałością."""
        placement = self.placement(k)
        if method_of(placement) != "PointList":
            return []
        return [self.at(mul(root, xform(p["Transform"]))) for p in placement.get("PlacementPointList") or []]

    def spawner(self, k: str, r: dict, types: list[dict], activities: list[dict]) -> dict:
        root = self.w.actor_root(k)
        points = self.spawn_points(k, root)
        named = [{**a, "pool": self.named(a["pool"]), "choices": [{**c, "node": self.named(c["node"])} for c in a["choices"]]}
                 for a in activities]
        return {"id": self.named(k), "pos": self.at(root), "points": points,
                "types": [{"class": t["class"], "w": t["w"]} for t in types],
                "method": method_of(self.placement(k)), "activities": named,
                "layer": self.layer_of(k) or None, "source": self.source or None}

    def nested_levels(self) -> None:
        """4) instancje poziomów (fregata, trasy Walkera, zagadki…), rekurencyjnie"""
        if self.depth >= MAX_NESTED:
            return
        for k, r in self.objs.items():
            ref = r["p"].get("CookedWorldAsset") or r["p"].get("LevelInstance")
            if r["o"] or not isinstance(ref, dict) or not ref.get("AssetPathName"):
                continue
            data = sublevel(ref["AssetPathName"], self.loot.missing)
            if data is None:
                continue
            name = ref["AssetPathName"].rsplit(".", 1)[-1]
            source = f"{self.source}/{name}" if self.source else name
            Level(self.loot, data, mul(self.base, self.w.actor_root(k)), self.layer_of(k), source, self.depth + 1).collect()
