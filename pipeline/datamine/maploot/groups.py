"""Grupy łupu jednej mapy: ten sam pojemnik, wrak albo spawnowany obiekt razem ze swoimi punktami."""
from collections import Counter

from .assets import class_ping_title
from .names import category_name, group_name

ACTIVITY_FIELDS = ("activity", "rounds", "min", "max", "of", "pool", "p")


class Groups:
    def __init__(self, widget: dict | None, i18n: dict, missing: set):
        self.widget, self.i18n, self.missing = widget, i18n, missing
        self.by_id: dict[str, dict] = {}

    def on_map(self, pt) -> bool:
        if not self.widget:
            return True
        (x0, y0), (sx, sy) = self.widget["pos"], self.widget["size"]
        return x0 <= pt[0] <= x0 + sx and y0 <= pt[1] <= y0 + sy

    def get(self, gid: str, kind: str, cls_path: str | None, tag: str | None = None) -> dict:
        if gid not in self.by_id:
            title = class_ping_title(cls_path, self.missing) if cls_path else None
            g = {"id": gid, "kind": kind, "name": group_name(gid, title, tag, self.i18n), "class": cls_path, "points": []}
            if tag:
                g["tag"] = tag
                g["category"] = category_name(tag, self.i18n)
            self.by_id[gid] = g
        return self.by_id[gid]

    def add_point(self, g: dict, pt: list, layer: str | None, source: str) -> None:
        if not self.on_map(pt):  # tło poza kwadratem mapy z gry (drzewa na horyzoncie itp.)
            g["offmap"] = g.get("offmap", 0) + 1
            return
        g["points"].append(pt)
        if layer:
            g.setdefault("layers", Counter())[layer] += 1
            g.setdefault("point_layers", {})[len(g["points"]) - 1] = layer
        if source:
            g.setdefault("sources", Counter())[source] += 1

    def add_activities(self, g: dict, activities: list[dict]) -> None:
        """Aktywności spawnera, z liczbą spawnerów w każdej."""
        for a in activities:
            fresh = {**{x: a[x] for x in ACTIVITY_FIELDS}, "spawners": 0}
            g.setdefault("activities", {}).setdefault(a["activity"], fresh)["spawners"] += 1
        if not activities:
            g["no_activity"] = g.get("no_activity", 0) + 1

    def finished(self) -> list[dict]:
        """Grupy z punktami, najliczniejsze pierwsze w swoim rodzaju."""
        out = []
        for g in sorted(self.by_id.values(), key=lambda g: (g["kind"], -len(g["points"]))):
            g["count"] = len(g["points"])
            for f in ("layers", "sources"):
                if f in g:
                    g[f] = dict(g[f].most_common())
            if "activities" in g:
                g["activities"] = list(g["activities"].values())
            if g["count"]:
                out.append(g)
        return out
