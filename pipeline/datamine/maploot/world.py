"""Zeskanowany poziom: właściwości obiektów razem z szablonami klas i ich miejsce w świecie."""
from .assets import class_component_templates
from .files import okey
from .scan import KEEP
from .transforms import IDENT, mul, rel_props

MESH_COMPONENTS = {"StaticMeshComponent", "InstancedStaticMeshComponent", "HierarchicalInstancedStaticMeshComponent",
                   "SplineMeshComponent", "ScatterMeshComponent"}
MAX_DEPTH = 32  # rodziców w łańcuchu przyczepienia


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
        if isinstance(parent, dict) and depth < MAX_DEPTH:
            w = mul(self.world(okey(parent["ObjectName"]), depth + 1), local)
        self._w[comp_key] = w
        return w

    def actor_root(self, actor_key: str):
        r = self.objs.get(actor_key) or {}
        root = (r["p"].get("RootComponent") or {}).get("ObjectName")
        if not root:
            return IDENT
        return self.world(okey(root))
