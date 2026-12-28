"""Części przeciwnika: HP, co odpada po zniszczeniu której i skąd idą ataki."""
from .export import Look, of_type
from .tags import describe, match, rule_hp

TOLD = ("WeakPoint", "Critical")  # klasy, o których warto napisać także bez geometrii


def num(v: float) -> int | float:
    return int(v) if v == int(v) else round(v, 2)


class Parts:
    """Części o tym samym opisie i HP (lewa/prawa, przednia/tylna) są jedną pozycją z liczbą sztuk."""

    def __init__(self, look: Look, rules: list[dict]):
        self.list: list[dict] = []
        self.tags: list[list[list[str]]] = []  # tagi kolejnych sztuk
        self.by_bone: dict[str, int] = {}
        for bone, tags in look.tags.items():
            if tags:
                self.by_bone[bone] = self._add(describe(tags, look.resistance.get(bone)), tags, rule_hp(rules, tags))
        self.root = next((i for i, p in enumerate(self.list) if p["k"] in ("Frame", "DummyRoot")), 0)

    def _add(self, described: dict, tags: list[str], hp: float | None) -> int:
        if hp is not None:
            described["hp"] = num(hp)
        same = next((i for i, p in enumerate(self.list) if {k: v for k, v in p.items() if k != "n"} == described), None)
        if same is None:
            same = len(self.list)
            self.list.append({**described, "n": 0})
            self.tags.append([])
        self.list[same]["n"] += 1
        self.tags[same].append(tags)
        return same

    def of_bone(self, bones: list[dict], b: int) -> int:
        """Część kości; kość bez tagów należy do najbliższego rodzica z tagami."""
        while b >= 0:
            if bones[b]["name"] in self.by_bone:
                return self.by_bone[bones[b]["name"]]
            b = bones[b]["parent"]
        return self.root

    def matching(self, query: dict) -> list[int]:
        return [i for i, pieces in enumerate(self.tags) if any(match(query, tags) for tags in pieces)]

    def hp(self) -> int | float | None:
        """HP całości: kadłuba, a bez niego części zastępczej."""
        for kind in ("Frame", "DummyRoot"):
            found = [p["hp"] for p in self.list if p["k"] == kind and "hp" in p]
            if found:
                return found[0]
        return None

    def worth_showing(self, triangles: dict[int, int]) -> list[int]:
        """Części bez geometrii (osie, kolizje) zostają tylko, gdy są słabym punktem albo coś o nich mówi."""
        return [i for i, p in enumerate(self.list) if triangles.get(i) or (p["cls"] in TOLD and "hp" in p)]


def breaks(parts: Parts, blueprint: list[dict]) -> set[tuple[int, int]]:
    """(część, co odpada po jej zniszczeniu)"""
    out = set()
    for service in of_type(blueprint, "HealthService"):
        for event in service.get("ChainDestructionEventDefinitions") or []:
            gone = parts.matching(event["PartsToDestroyQuery"])
            out |= {(a, b) for a in parts.matching(event["TriggerEvent"]["AffectedPartQuery"]) for b in gone if a != b}
    return out


def attacks(parts: Parts, damage: list[dict]) -> list[dict]:
    return [{"dmg": num(a["Damage"]), "type": a["DamageType"].split("::")[1], "parts": parts.matching(a["IdentifierQuery"])}
            for a in damage if a.get("Damage")]
