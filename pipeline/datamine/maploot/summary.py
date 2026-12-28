"""summary.md: przegląd łupu na mapach do czytania."""
from collections import Counter, defaultdict


def fmt_name(nm: dict) -> str:
    en, pl = nm.get("en") or "?", nm.get("pl")
    if not pl or pl == en:
        return en
    return pl if pl.endswith(en) else f"{pl} ({en})"


def first_few(items: list[str], most: int) -> str:
    return ", ".join(items[:most]) + ("…" if len(items) > most else "")


def cond(g: dict) -> str:
    """'zawsze' / liczby wg warunku (wariant rundy, pogoda)."""
    layers, sources = g.get("layers") or {}, g.get("sources") or {}
    base = g["count"] - sum(layers.values())
    always = [f"zawsze {base}"] if base else []
    text = first_few(always + [f"{k} {v}" for k, v in layers.items()], len(always) + 4)
    if sources:
        text += "; w instancjach: " + first_few([f"{k} {v}" for k, v in sources.items()], 3)
    return text


def activity_text(a: dict) -> str:
    text = f"{a['activity']}: {a['min']}–{a['max']} z {a['of']}"
    if not a["rounds"]:
        return text
    more = "…" if len(a["rounds"]) > 3 else ""
    return f"{text} ({', '.join(a['rounds'][:3])}{more})"


def spawn_rows(groups: list[dict]) -> list[str]:
    out = ["### Spawnery (losowane w rundzie)\n\n"
           "| Obiekt | Klasa | Punkty | Aktywność: ile spawnerów z puli (warianty rund) |\n|---|---|---|---|"]
    for g in groups:
        acts = "; ".join(activity_text(a) for a in g.get("activities", [])[:3]) or "—"
        if g.get("no_activity"):
            acts += f"; bez aktywności (skrypt/quest?): {g['no_activity']}"
        out.append(f"| {fmt_name(g['name'])} | `{g['id']}` | {g['count']} | {acts} |")
    return out


def placed_rows(groups: list[dict]) -> list[str]:
    rows = [f"| {fmt_name(g['name'])} | `{g['id']}` | {g['count']} | {cond(g)} |" for g in groups]
    return ["\n### Postawione na mapie\n\n| Obiekt | Klasa | Ile | Kiedy |\n|---|---|---|---|", *rows]


def total(groups: list[dict]) -> dict:
    """Suma punktów, warunków i instancji kilku grup."""
    layers, sources = Counter(), Counter()
    for g in groups:
        layers.update(g.get("layers") or {})
        sources.update(g.get("sources") or {})
    return {"count": sum(g["count"] for g in groups), "layers": dict(layers.most_common()), "sources": dict(sources.most_common())}


def socket_rows(groups: list[dict]) -> list[str]:
    out = ["\n### Pojemniki w sprzętach (sockety) wg kategorii łupu\n\n"
           "| Kategoria | Miejsc | Kiedy | Najczęstsze |\n|---|---|---|---|"]
    by_category: dict[str, list] = defaultdict(list)
    for g in groups:
        by_category[fmt_name(g.get("category") or {"en": "?"})].append(g)
    for category, inside in sorted(by_category.items(), key=lambda kv: -sum(g["count"] for g in kv[1])):
        top = ", ".join(f"{fmt_name(g['name'])} {g['count']}" for g in inside[:6])
        all_of = total(inside)
        out.append(f"| {category} | {all_of['count']} | {cond(all_of)} | {top} |")
    return out


def summary_md(res: dict) -> list[str]:
    kinds = {k: [g for g in res["groups"] if g["kind"] == k] for k in ("spawn", "placed", "socket")}
    return [f"\n## {fmt_name(res['name'])} — `{res['map']}`\n",
            *spawn_rows(kinds["spawn"]), *placed_rows(kinds["placed"]), *socket_rows(kinds["socket"])]
