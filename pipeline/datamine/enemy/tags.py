"""Tagi części: zapytania z reguł gry i opis części z jej tagów."""

P = "Part.Decorator."
# Kolejność: gdy część ma kilka tagów ID, nazwę daje pierwszy pasujący.
KINDS = ["Frame", "Joint", "Core", "Head", "Radar", "Thruster", "Eye", "Sensor", "Laser", "Weapon", "Turret", "Segment",
         "HatchFrame", "Hatch", "Antenna", "Claw", "Flap", "Wing", "Fan", "Spinner", "Spawner", "Vent", "Interior", "Actuator",
         "Wheel", "Hull", "Armor", "Ankle", "Foot", "Leg", "Arm", "Neck", "HeadPivot", "Subframe", "FootCollision", "NeckPivot",
         "Rollbot", "DummyRoot"]
# Typy wyrażeń w zapytaniu: 1–3 i 7–8 to tagi (od 7 dokładne), 4–6 podwyrażenia.
OF_TAGS, OF_EXPRESSIONS, EXACT = (1, 2, 3, 7, 8), (4, 5, 6), 7
ANY, ALL = (1, 4, 7), (2, 5, 8)


def match(query: dict, tags: list[str]) -> bool:
    """FGameplayTagQuery: strumień [wersja, jest_korzeń, typ, liczba, ...]."""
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
        if kind in OF_TAGS:
            vals = [has(names[i], kind >= EXACT) for i in s[pos:pos + n]]
            pos += n
        elif kind in OF_EXPRESSIONS:
            vals = [expr() for _ in range(n)]
        else:
            raise ValueError(f"unknown tag query expression {kind}")
        if kind in ANY:
            return any(vals)
        if kind in ALL:
            return all(vals)
        return not any(vals)

    return expr()


def rule_hp(rules: list[dict], tags: list[str]) -> float | None:
    """HP części; kilka pasujących reguł o różnym HP to błąd (kolejność gry jest nieznana)."""
    hits = {r["Health"] for r in rules if match(r["IdentifierQuery"], tags)}
    if len(hits) > 1:
        raise ValueError(f"{tags}: ambiguous HP {sorted(hits)}")
    return hits.pop() if hits else None


def part_class(tags: list[str], weak: bool, resistance: str | None) -> str:
    if weak:
        return "WeakPoint"
    if P + "Group.Critical" in tags:
        return "Critical"
    return resistance or "Normal"


def describe(tags: list[str], resistance: str | None) -> dict:
    """{k rodzaj, sub?, pos?, cls klasa, ind? niezniszczalna}"""
    ids = [t[len(P) + 3:] for t in tags if t.startswith(P + "ID.")]
    kind = next((k for k in KINDS if any(i == k or i.startswith(k + ".") for i in ids)), None)
    weak = P + "Group.Weakpoint" in tags or resistance == "WeakPoint"
    d: dict = {"k": kind or ("Weakpoint" if weak else "Inner")}
    if kind in ("Armor", "Weapon", "Thruster"):
        sub = next((i[len(kind) + 1:] for i in ids if i.startswith(kind + ".")), "")
        if sub:
            d["sub"] = sub
    if kind in ("Leg", "Joint", "Arm"):
        for s in ("Upper", "Lower"):
            if P + "Group.Relative." + s in tags:
                d["pos"] = s
    d["cls"] = part_class(tags, weak, resistance)
    if any("Indestruct" in t for t in tags):
        d["ind"] = 1
    return d
