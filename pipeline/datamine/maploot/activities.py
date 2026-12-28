"""Drzewo aktywności: które spawnery i z jaką szansą zadziałają w rundzie.

Losuje na dwóch poziomach:
  * ActivityNode wybiera SubnodesMin..Max z Subnodes (równo albo wg Weight, gdy bUseWeightingForChildNodeSelection):
    to są wzajemnie wykluczające się gałęzie;
  * kontener (ActorSpawnerActivityContainer) wybiera SpawnersMin..Max ze swoich spawnerów: to jest „pula”.
    Spawnery jednej puli nie mają wag ani reguł odległości w danych.
"""
from collections import defaultdict

from .files import okey
from .world import World


def shown_title(props: dict) -> str | None:
    title = props.get("Title")
    return title if title and title != "None" else None


class ActivityTree:
    def __init__(self, objs: dict[str, dict]):
        self.objs = objs
        self.parent = {okey(s["ObjectName"]): k for k, r in objs.items() if r["t"] == "ActivityNode"
                       for s in r["p"].get("Subnodes", []) or []}

    def props(self, node: str) -> dict:
        return self.objs.get(node, {}).get("p", {})

    def path(self, node: str) -> tuple[str, list[str]]:
        """(nazwa z tytułów po drodze do korzenia, warianty rundy najbliższego węzła, który je ma)"""
        parts, tags, cur = [], None, node
        while cur:
            props = self.props(cur)
            parts.append(shown_title(props))
            if tags is None and props.get("ContentTags"):
                tags = props["ContentTags"]
            above = self.parent.get(cur)
            if not above:
                parts.append(self.objs.get(cur, {}).get("o", "").removeprefix("ActivityArea_"))
            cur = above
        parts = [p for p in reversed(parts) if p]
        if len(parts) > 2:  # obszar + korzeń (np. "WaterTreatment / TheDam") nic nie mówią
            parts = parts[2:]
        return " / ".join(parts), [t.removeprefix("RoundConfiguration.") for t in (tags or [])]

    def share(self, node: str, siblings: list[str], picked: float, weighted: bool) -> float:
        """Szansa na gałąź `node`, gdy z rodzeństwa wybieranych jest średnio `picked`."""
        if not weighted:
            return picked / len(siblings)
        total = sum(self.props(s).get("Weight", 1.0) for s in siblings)
        return min(1.0, picked * self.props(node).get("Weight", 1.0) / (total or 1))

    def choices(self, node: str) -> tuple[list[dict], float]:
        """Gałęzie z częściowym wyborem (k z n) na drodze od korzenia do `node` i szansa na całą drogę."""
        out, prob, cur = [], 1.0, node
        while cur in self.parent:
            up = self.parent[cur]
            p = self.objs[up]["p"]
            siblings = [okey(s["ObjectName"]) for s in p.get("Subnodes") or []]
            lo, hi, weighted = p.get("SubnodesMin"), p.get("SubnodesMax"), bool(p.get("bUseWeightingForChildNodeSelection"))
            if siblings and hi is not None and hi < len(siblings):
                share = self.share(cur, siblings, ((lo or 0) + hi) / 2, weighted)
                out.append({"node": up, "title": p.get("Title"), "branch": cur, "branch_title": shown_title(self.objs[cur]["p"]),
                            "min": lo, "max": hi, "of": len(siblings), "weighted": weighted, "p": round(share, 4)})
                prob *= share
            cur = up
        return list(reversed(out)), prob


def pool(p: dict) -> tuple[list[str], int | None, int | None] | None:
    """(spawnery, min, max) kontenera; None, gdy obiekt nim nie jest."""
    if "SpawnerConfigs" in p:
        return [c["Spawner"]["SubPathString"] for c in p["SpawnerConfigs"]], p.get("SpawnersMin"), p.get("SpawnersMax")
    if "StaticSpawners" in p:
        return [s["SubPathString"] for s in p["StaticSpawners"]], p.get("StaticSpawnersMin"), p.get("StaticSpawnersMax")
    return None


def activity_index(w: World) -> dict[str, list[dict]]:
    """klucz spawnera → [{activity, rounds, min, max, of, pool, choices, p}]

    `choices` = gałęzie z częściowym wyborem nad pulą (od korzenia), `p` = szansa, że dany spawner zadziała
    w rundzie, w której pula jest aktywna (średnia min/max, równy wybór).
    """
    tree = ActivityTree(w.objs)
    idx = defaultdict(list)
    for k, r in w.objs.items():
        found = pool(r["p"])
        if found is None:
            continue
        refs, lo, hi = found
        activity, rounds = tree.path(r["o"])
        choices, prob = tree.choices(r["o"])
        n = len(refs)
        own = min(1.0, (((lo or 0) + (hi if hi is not None else n)) / 2) / n) if n else 0
        for ref in refs:
            idx[okey(ref)].append({"activity": activity, "rounds": rounds, "min": lo, "max": hi, "of": n,
                                   "pool": k, "choices": choices, "p": round(prob * own, 4)})
    return idx
