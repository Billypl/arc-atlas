"""Zapytania do API wiki (MediaWiki i Cargo). Tu jest cały ruch sieciowy oprócz pobierania samych ikon (icons.py)."""
import html
import json
import time
import urllib.parse
import urllib.request

API = "https://arcraiders.wiki/w/api.php"
UA = "arc-crafting-graph/1.0 (personal crafting helper)"
CARGO_PAGE = 500  # wierszy na stronę wyniku
TITLES = 50       # tytułów na zapytanie (limit API)
PAUSE = 0.5       # sekund między kolejnymi zapytaniami


def open_url(url, data=None):
    return urllib.request.urlopen(urllib.request.Request(url, data=data, headers={"User-Agent": UA}), timeout=60)


def get(params):
    with open_url(API + "?" + urllib.parse.urlencode({"format": "json", **params})) as r:
        return json.load(r)


def post(params):
    """To samo metodą POST: listy tytułów bywają za długie na adres."""
    with open_url(API, urllib.parse.urlencode({"format": "json", "formatversion": 2, **params}).encode()) as r:
        return json.load(r)


def in_chunks(titles):
    """Tytuły w porcjach na jedno zapytanie, z przerwą po każdym."""
    titles = list(titles)
    for i in range(0, len(titles), TITLES):
        yield titles[i:i + TITLES]
        time.sleep(PAUSE)


def asked_titles(query, asked):
    """{tytuł strony z odpowiedzi: tytuł, o który pytaliśmy}: rozwija przekierowania i poprawki zapisu."""
    back = {t: t for t in asked}
    for kind in ("normalized", "redirects"):
        for move in query.get(kind, []):
            back[move["to"]] = back.get(move["from"], move["from"])
    return back


def cargo(table, fields, where=None):
    """Zwraca wszystkie wiersze tabeli Cargo (z paginacją)."""
    rows = []
    while True:
        params = {"action": "cargoquery", "tables": table, "fields": fields, "limit": CARGO_PAGE, "offset": len(rows)}
        if where:
            params["where"] = where
        data = get(params)
        if "error" in data:
            raise RuntimeError(f"{table}: {data['error']}")
        batch = [{k: html.unescape(v) if isinstance(v, str) else v for k, v in row["title"].items()}
                 for row in data["cargoquery"]]
        rows += batch
        if len(batch) < CARGO_PAGE:
            return rows
        time.sleep(PAUSE)


def category_members(category):
    """Tytuły stron (przestrzeń główna) w kategorii wiki."""
    titles, position = [], {}
    while True:
        data = get({"action": "query", "list": "categorymembers", "cmtitle": category, "cmnamespace": 0, "cmlimit": 500, **position})
        titles += [m["title"] for m in data.get("query", {}).get("categorymembers", [])]
        if "continue" not in data:
            return titles
        position = data["continue"]


def wikitext(page):
    """Surowy wikitext strony."""
    return get({"action": "parse", "page": page, "prop": "wikitext"})["parse"]["wikitext"]["*"]


def pages_wikitext(titles):
    """Wikitext wielu stron naraz zamiast jednego zapytania na stronę. Wynik jest pod tytułem, o który pytaliśmy."""
    out = {}
    for chunk in in_chunks(titles):
        query = post({"action": "query", "prop": "revisions", "rvprop": "content", "rvslots": "main", "redirects": 1,
                      "titles": "|".join(chunk)})["query"]
        back = asked_titles(query, chunk)
        for page in query.get("pages", []):
            if page.get("revisions"):
                out[back.get(page["title"], page["title"])] = page["revisions"][0]["slots"]["main"]["content"]
    return out


def api_query(params):
    """action=query w całości: skleja strony z kontynuacji."""
    pages, position = [], {}
    while True:
        data = post({"action": "query", **params, **position})
        if "error" in data:
            raise RuntimeError(f"query: {data['error']}")
        query = data.get("query", {})
        pages += query.get("pages", [])
        if "continue" not in data:
            query["pages"] = pages
            return query
        position = data["continue"]
        time.sleep(PAUSE)
