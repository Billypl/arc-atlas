"""Loot table queries: the AutoDescription of a tag query as readable text and as terms to match items with.

Example: " ALL(  ALL( Item.Drop.Category.Area.Electrical,\\n Item.Drop.Type.Salvage.Material.Uncommon ),\\n  NONE( ... ) )"
"""
import re

TAG = re.compile(r"Item\.Drop\.([A-Za-z0-9_.]+)")
FIRST_ALL = re.compile(r"ALL\(\s*(?:ALL\(|ANY\()?\s*([^)]+)")
FIRST_ANY = re.compile(r"ANY\(\s*([^)]+)\)")
NONE = "NONE("


def simplify_tag(tag: str) -> str:
    """A tag as a query term.

    Category.Area.Electrical  -> Electrical
    Type.Salvage.Material.Uncommon -> Salvage.Material.Uncommon
    Rarity.02Uncommon -> Uncommon
    Tier.High -> Tier.High
    """
    parts = tag.split(".")
    if parts[0] == "Category" and len(parts) > 2:
        return parts[-1]
    if parts[0] == "Type" and len(parts) > 1:
        return ".".join(parts[1:])
    if parts[0] == "Rarity":
        return re.sub(r"^\d+", "", parts[-1])
    return tag


def terms(tags: list[str]) -> list[str]:
    return [term for tag in tags if (term := simplify_tag(tag))]


def simplify_query(description: str) -> str:
    """The first ALL or ANY block as "Electrical + Salvage.Material.Uncommon"."""
    if not description:
        return "unknown"
    block = FIRST_ALL.search(description) or FIRST_ANY.search(description)
    tags = TAG.findall(block.group(1)) if block else []
    tags = tags or TAG.findall(description)[:3]
    return " + ".join(terms(tags)) if tags else "all items"


def closing_paren(text: str, start: int) -> int | None:
    """Where the parenthesis opened just before `start` is closed."""
    depth = 0
    for i in range(start, len(text)):
        if text[i] == "(":
            depth += 1
        elif text[i] == ")":
            if depth == 0:
                return i
            depth -= 1
    return None


def none_regions(text: str) -> list[tuple[int, int]]:
    """(start, end) of every NONE(…) block"""
    regions = []
    at = text.find(NONE)
    while at != -1:
        end = closing_paren(text, at + len(NONE))
        if end is None:  # unbalanced
            break
        regions.append((at, end + 1))
        at = text.find(NONE, at + 1)
    return regions


def parse_query(description: str) -> tuple[list[str], list[str | list[str]]]:
    """(terms an item must match, terms it must not match)

    A term to avoid is a string, or a list when only an item that matches all of them is excluded (NONE around ALL).
    """
    if not description:
        return [], []
    regions = none_regions(description)
    negative: list[str | list[str]] = []
    for start, end in regions:
        block = description[start:end]
        excluded = terms(TAG.findall(block))
        if "ALL(" in block[len(NONE):] and len(excluded) > 1:
            negative.append(excluded)
        else:
            negative += excluded
    remaining = description
    for start, end in reversed(regions):
        remaining = remaining[:start] + remaining[end:]
    return terms(TAG.findall(remaining)), negative
