"""Drobne kawałki czytania wikitekstu: szablony, linki, liczby, nazwy."""
import html
import re

B3 = "'" * 3  # pogrubienie w wikitekście
LINKED = re.compile(r"([\d,]+)\s*\[\[([^\]|#]+)(?:[^\]]*)\]\]")  # „3× [[Metal Parts]]”


def num(v, cast=int, default=None):
    try:
        return cast(v)
    except (TypeError, ValueError):
        return default


def quantity(text):
    """Liczba sztuk z tysiącami po przecinku („1,000”); nieczytelna: 1."""
    return num(text.replace(",", ""), default=1)


def weapon_base(name):
    """„Anvil IV” -> „Anvil”: broń bez poziomu."""
    return re.sub(r"\s+(I|II|III|IV|V)$", "", name)


def clean_src(t):
    """Jedna pozycja listy źródeł jako zwykły tekst; linki zostają jako [[Cel]] / [[Cel|etykieta]]."""
    t = re.sub(r"\{\{Price\|([\d,]+)(?:\|([^|}=]+)(?=[|}]))?[^}]*\}\}",
               lambda m: f"{m.group(1)} {(m.group(2) or 'Coins').strip()}", t)
    t = re.sub(r"\{\{[^{}]*\}\}", "", t)
    t = re.sub(r"<br\s*/?>", ", ", t)
    t = re.sub(r"<[^>]+>", "", t).replace(B3, "").replace("''", "")
    t = re.sub(r"\[\[(?:File|Plik):[^\]]*\]\]", "", t)
    t = re.sub(r"\s+", " ", t).strip(" :,")
    return html.unescape(t)


def template_body(text, name):
    """Treść szablonu {{name …}} (z zagnieżdżonymi {{…}}), bez nawiasów; brak: None."""
    i = text.find("{{" + name)
    if i < 0:
        return None
    depth, j = 0, i
    while j < len(text):
        if text.startswith("{{", j):
            depth += 1
            j += 2
        elif text.startswith("}}", j):
            depth -= 1
            j += 2
            if depth == 0:
                return text[i + 2:j - 2]
        else:
            j += 1
    return None


def template_args(body):
    """Pola „| klucz = wartość” szablonu (wartość może ciągnąć się przez kilka linii)."""
    out = {}
    for m in re.finditer(r"^\|\s*([\w-]+)\s*=(.*?)(?=^\||\Z)", body, re.S | re.M):
        out[m.group(1)] = m.group(2).strip()
    return out
