"""Testy parserów tekstu z wiki (pipeline/wiki/arcwiki) na zapisanych stronach z tests/fixtures/.

    python3 -m unittest discover tests          # offline, na fixturach
    ARC_LIVE=1 python3 -m unittest discover tests  # do tego te same parsery na aktualnych stronach wiki

Fixtury to wikitext stron z 2026-11-28. Gdy wiki zmieni format, test „live” pokaże to od razu; po poprawie
parsera pobierz fixtury od nowa (python3 tests/refresh_fixtures.py) i uzupełnij oczekiwania.
"""
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent / "wiki"))
from arcwiki import amplified, api, crafting, gamedata, icons, images, loot, sources, text, weapons  # noqa: E402

FIX = HERE / "fixtures"
DATA = HERE.parent.parent / "data"
LIVE = os.environ.get("ARC_LIVE") == "1"


def fixture(name):
    return (FIX / name).read_text(encoding="utf-8")


class SmallHelpers(unittest.TestCase):
    def test_parse_ingredients(self):
        self.assertEqual(crafting.parse_ingredients("Chemicals:3, Plastic Parts:3"), [["Chemicals", 3], ["Plastic Parts", 3]])
        self.assertEqual(crafting.parse_ingredients("Anvil I:1:1"), [["Anvil I", 1]])  # resztki ":N" z ulepszeń broni
        self.assertEqual(crafting.parse_ingredients("Fabric"), [["Fabric", 1]])
        self.assertEqual(crafting.parse_ingredients(""), [])
        self.assertEqual(crafting.parse_ingredients(None), [])

    def test_norm_station(self):
        self.assertEqual(crafting.norm_station("Gunsmith III"), "Gunsmith 3")
        self.assertEqual(crafting.norm_station("Workbench"), "Workbench 1")
        self.assertEqual(crafting.norm_station(" Medical Lab 1 "), "Medical Lab 1")
        self.assertIsNone(crafting.norm_station("  "))

    def test_num(self):
        self.assertEqual(text.num("12"), 12)
        self.assertEqual(text.num("x", default=1), 1)
        self.assertEqual(text.num("0.5", float), 0.5)

    def test_clean_src(self):
        self.assertEqual(text.clean_src("Sold by [[Lance]] ({{Price|900}})"), "Sold by [[Lance]] (900 Coins)")
        self.assertEqual(text.clean_src("[[File:x.png|20px]] '''Bold'''<br>next"), "Bold, next")
        self.assertEqual(text.clean_src("Quests: {{Sourced from quests}}"), "Quests")


class Sources(unittest.TestCase):
    def test_flat_with_price(self):
        # Crafting i Quests są pomijane (mamy je z Cargo), cena z {{Price}} staje się tekstem.
        self.assertEqual(sources.parse_sources(fixture("item_Adrenaline_Shot.wiki")),
                         [["Scavenging", []], ["Sold by [[Lance]] (900 Coins)", []]])

    def test_price_with_limit(self):
        self.assertEqual(sources.parse_sources(fixture("item_Advanced_Camera.wiki")),
                         [["Sold by [[Shani]] (3,000 Coins, 3 per day)", []], ["Free [[Reward Pass]]", []]])

    def test_nesting(self):
        src = sources.parse_sources(fixture("item_ARC_Circuitry.wiki"))
        self.assertEqual(len(src), 1)
        top, kids = src[0]
        self.assertEqual(top, "Scavenging")
        self.assertEqual(kids[0][0], "ARC")
        self.assertEqual([k[0] for k in kids[0][1]][:3], ["[[Baron Husk]]", "[[Bastion]]", "[[Courier]]"])
        self.assertEqual(len(kids[0][1]), 8)

    def test_no_section(self):
        self.assertEqual(sources.parse_sources("Just text.\n== Trivia ==\n* nope"), [])

    def test_skipped_children_are_skipped(self):
        text = "== Sources ==\n* Crafting\n** [[Workbench]]\n* Scavenging\n== Next ==\n"
        self.assertEqual(sources.parse_sources(text), [["Scavenging", []]])


class AmpEffects(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = amplified.parse_amp_effects(fixture("Amplified_Weapons.wiki"))

    def test_one_per_weapon_and_amp(self):
        amps, _ = amplified.parse_amplified(fixture("Amplified_Weapons.wiki"))
        self.assertEqual({(r["weapon"], r["amp"]) for r in self.rows}, {(a["weapon"], a["amp"]) for a in amps})
        self.assertEqual(len(self.rows), len({(r["weapon"], r["amp"]) for r in self.rows}))

    def test_first_entry(self):
        r = self.rows[0]
        self.assertEqual((r["weapon"], r["amp"]), ("Kettle V", "X-Rounds"))
        self.assertTrue(r["desc"].startswith("Adds an explosive compound"))
        self.assertEqual(r["fx"][0], "+6.5 Base Damage")
        self.assertIn("-4 Magazine Size", r["fx"])
        self.assertEqual(r["conflicts"], ["Anti-Shield", "Full-Auto", "Magazine Mod"])

    def test_every_entry_has_description(self):
        for r in self.rows:
            self.assertTrue(r["desc"], r)
            self.assertFalse(any("Materials" in x or "Research" in x for x in r["fx"]), r)


class Mods(unittest.TestCase):
    def test_parse(self):
        rows = [{"name": "Angled Grip III", "slot": "Underbarrel",
                 "function": "40% Reduced Horizontal Recoil @ 30% Reduced ADS Speed @  @  @  @",
                 "compatible weapons": "Ferro, Kettle, Il Toro"},
                {"name": "", "slot": "Stock", "function": "", "compatible weapons": ""}]
        self.assertEqual(weapons.parse_mods(rows), [{"name": "Angled Grip III", "slot": "Underbarrel",
                                               "fx": ["40% Reduced Horizontal Recoil", "30% Reduced ADS Speed"],
                                               "weapons": ["Ferro", "Kettle", "Il Toro"]}])


class WeaponsTable(unittest.TestCase):
    TEXT = """{| class="wikitable sortable"
! Name !! Ammo Type !! Firing Mode !! Damage
! Fire Rate !! Magazine
|-
| {{ILink|Ferro||160|Ferro IV}}
| {{Icon|Ammo Heavy}} [[Heavy Ammo]] || Break-Action || 40 || 20 RPM || 1 Round
|50 Dmg
|-
| {{ILink|Equalizer||160|Equalizer}}
| {{Icon|Ammo Energy}} [[Energy Clip]] || Fully-Automatic || 8 Dmg || 600 RPM || 50 Rounds
|}"""

    def test_fire_rate_per_weapon_without_level(self):
        self.assertEqual(weapons.parse_weapons_table(self.TEXT), {"Ferro": "20 RPM", "Equalizer": "600 RPM"})


class Repair(unittest.TestCase):
    def test_repair_table_per_level(self):
        text = """== Repairing ==
{| class="wikitable"
! Item !! Repair cost !! Durability
|-
| Kettle I
| 3× [[Metal Parts]]<br>2× [[Rubber Parts]]
| +50
|-
| Kettle IV
| 2× [[Mechanical Components]]<br>2× [[Simple Gun Parts]]
| +65
|}

== Recycling ==
"""
        self.assertEqual(weapons.parse_repair(text), {
            "I": {"in": [["Metal Parts", 3], ["Rubber Parts", 2]], "dur": "+50"},
            "IV": {"in": [["Mechanical Components", 2], ["Simple Gun Parts", 2]], "dur": "+65"},
        })
        self.assertEqual(weapons.parse_repair("no section"), {})


class Amplified(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.amps, cls.levels = amplified.parse_amplified(fixture("Amplified_Weapons.wiki"))

    def test_counts(self):
        self.assertEqual(len(self.amps), 44)
        self.assertEqual(len(self.levels), 15)

    def test_first_entry(self):
        self.assertEqual(self.amps[0], {"weapon": "Kettle V", "amp": "X-Rounds", "item": "Fossilized Lightning",
                                        "qty": 3, "research": "Embedded Blast Engineering", "requires": None})
        self.assertEqual(self.levels[:2], [["Kettle V", "Kettle IV"], ["Rattler V", "Rattler IV"]])

    def test_shape(self):
        for a in self.amps:
            self.assertRegex(a["weapon"], r" V$")
            self.assertTrue(a["amp"] and a["item"])
            self.assertIsInstance(a["qty"], int)
            self.assertGreater(a["qty"], 0)


class AmpResearch(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = amplified.parse_amp_research(fixture("Amplified_Research.wiki"))

    def test_count(self):
        self.assertEqual(len(self.rows), 28)

    def test_first_project(self):
        first = [r for r in self.rows if r["project"] == "Action Economy"]
        self.assertEqual({(r["item"], r["qty"]) for r in first}, {("Sentinel Firing Core", 8), ("Research Points", 5000)})
        for r in first:
            self.assertEqual(r["unlocks"], "Ergonomic Bolt")
            self.assertEqual(r["task"], ["(In one round)", "Deal 1,000 damage with a [[Hairpin]]"])

    def test_every_project_has_unlock_and_points(self):
        projects = {r["project"] for r in self.rows}
        for p in projects:
            rows = [r for r in self.rows if r["project"] == p]
            self.assertTrue(all(r["unlocks"] for r in rows), p)
            self.assertIn("Research Points", [r["item"] for r in rows], p)


class Icons(unittest.TestCase):
    """Ikony przedmiotów: nazwy plików z wiki, odpowiedzi imageinfo / pageimages (tests/fixtures/icons_*.json)."""

    def test_file_name(self):
        self.assertEqual(images.file_name("File:ARC_Alloy.png"), "ARC Alloy.png")
        self.assertEqual(images.file_name("ARC Alloy.png"), "ARC Alloy.png")
        self.assertEqual(images.file_name(" file:x_y.png "), "X y.png")  # MediaWiki: pierwsza litera wielka
        self.assertIsNone(images.file_name(""))
        self.assertIsNone(images.file_name(None))

    def test_icon_slug(self):
        self.assertEqual(icons.icon_slug("ARC Alloy.png"), "arc-alloy")
        self.assertEqual(icons.icon_slug("Leviathan's Crown Ship Model.png"), "leviathan-s-crown-ship-model")
        self.assertEqual(icons.icon_slug("Mk. 3 (Healing).webp"), "mk-3-healing")
        self.assertEqual(icons.icon_slug("Café.png"), "cafe")

    def test_weapon_base(self):
        self.assertEqual(text.weapon_base("Anvil IV"), "Anvil")
        self.assertEqual(text.weapon_base("Aphelion"), "Aphelion")

    def test_parse_imageinfo(self):
        info = images.parse_imageinfo(json.loads(fixture("icons_imageinfo.json"))["query"])
        self.assertEqual(set(info), {"ARC Alloy.png", "Chemicals.png"})  # Anvil V.png nie istnieje
        a = info["ARC Alloy.png"]
        self.assertEqual(a["sha1"], "e198439562409532d80e534a97fb6dddd884e9de")
        self.assertTrue(a["thumb"].startswith("https://arcraiders.wiki/"))
        self.assertIn("/48px-", a["thumb"])

    def test_parse_pageimages(self):
        asked = ["Anvil_V", "Anvil", "Kettle", "Nonexistent_page_xyz"]
        pimg = images.parse_pageimages(json.loads(fixture("icons_pageimages.json"))["query"], asked)
        self.assertEqual(pimg, {"Anvil": "Anvil IV.png", "Kettle": "Kettle IV.png"})

    def test_pick_image(self):
        cargo = {"ARC Alloy": "ARC Alloy.png"}
        own = {"Anvil I.png"}
        pimg = {"Anvil": "Anvil IV.png", "Aphelion": "Aphelion.png"}
        self.assertEqual(images.pick_image("ARC Alloy", cargo, own, pimg), "ARC Alloy.png")
        self.assertEqual(images.pick_image("Anvil I", cargo, own, pimg), "Anvil I.png")      # plik nazwany jak przedmiot
        self.assertEqual(images.pick_image("Anvil V", cargo, own, pimg), "Anvil IV.png")     # strona broni bez poziomu
        self.assertEqual(images.pick_image("Aphelion", cargo, own, pimg), "Aphelion.png")    # obrazek strony
        self.assertIsNone(images.pick_image("Nothing", cargo, own, pimg))

    def test_icon_names_stable_and_unique(self):
        names = icons.icon_names(["A b.png", "A-b.png", "C.png"], {"A-b.png": "0123456789abcdef"},
                             {"C.png": {"name": "c-old"}})
        self.assertEqual(names["A b.png"], "a-b")
        self.assertEqual(names["A-b.png"], "a-b-01234567")
        self.assertEqual(names["C.png"], "c-old")  # z manifestu: nazwa nie zmienia się między uruchomieniami


class IconSync(unittest.TestCase):
    """sync_icons bez sieci: imageinfo i download podmienione; sprawdza pomijanie niezmienionych i odporność."""

    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.sha = {"ARC Alloy.png": "s1", "Chemicals.png": "s2"}
        self.calls = []

    def info(self, files, width=None):
        return {fl: {"sha1": self.sha[fl], "ts": "t",
                     "thumb": f"https://arcraiders.wiki/w/images/thumb/x/{width}px-{fl.replace(' ', '_')}.webp"}
                for fl in files if fl in self.sha}

    def fake_download(self, fail=()):
        def dl(url, dest):
            self.calls.append(url)
            if any(x in url for x in fail):
                raise OSError("boom")
            dest.write_bytes(b"img")
        return dl

    def run_sync(self, fail=()):
        with mock.patch.object(icons, "imageinfo", self.info), mock.patch.object(icons, "download", self.fake_download(fail)):
            return icons.sync_icons({"ARC Alloy": "ARC Alloy.png", "Chemicals": "Chemicals.png"}, self.dir)

    def test_download_then_skip_unchanged(self):
        ok = self.run_sync()
        self.assertEqual(ok, {"ARC Alloy.png": "arc-alloy.webp", "Chemicals.png": "chemicals.webp"})
        self.assertEqual(len(self.calls), 2 * len(icons.ICON_SIZES))
        for w in icons.ICON_SIZES:
            self.assertTrue((self.dir / str(w) / "arc-alloy.webp").is_file())
        self.calls.clear()
        self.assertEqual(self.run_sync(), ok)
        self.assertEqual(self.calls, [])  # nic się nie zmieniło na wiki
        self.sha["Chemicals.png"] = "s2-new"
        self.run_sync()
        self.assertEqual(len(self.calls), len(icons.ICON_SIZES))  # tylko zmieniony plik

    def test_unused_size_dir_removed(self):
        (self.dir / "7").mkdir(parents=True)
        (self.dir / "7" / "arc-alloy.webp").write_bytes(b"old")
        self.run_sync()
        self.assertFalse((self.dir / "7").exists())  # rozmiar spoza ICON_SIZES

    def test_failed_download_keeps_previous(self):
        self.run_sync()
        self.sha["Chemicals.png"] = "s2-new"
        ok = self.run_sync(fail=("Chemicals",))
        self.assertEqual(ok["Chemicals.png"], "chemicals.webp")  # stara wersja zostaje
        man = json.loads((self.dir / "manifest.json").read_text(encoding="utf-8"))["files"]
        self.assertEqual(man["Chemicals.png"]["sha1"], "s2")  # stary sha1: następnym razem spróbuje znowu

    def test_failed_first_download_gives_no_icon(self):
        ok = self.run_sync(fail=("Chemicals",))
        self.assertNotIn("Chemicals.png", ok)
        self.assertIn("ARC Alloy.png", ok)
        for w in icons.ICON_SIZES:
            self.assertFalse((self.dir / str(w) / "chemicals.webp").exists())

    def test_foreign_thumb_host_rejected(self):
        with self.assertRaises(ValueError):
            icons.download("https://example.com/x.webp", self.dir / "x.webp")


@unittest.skipUnless(LIVE, "ustaw ARC_LIVE=1, żeby sprawdzić aktualne strony wiki")
class LiveWiki(unittest.TestCase):
    """Te same parsery na stronach pobranych teraz: pusty albo niepełny wynik znaczy, że wiki zmieniła format."""

    def test_amplified_weapons(self):
        amps, levels = amplified.parse_amplified(api.wikitext("Amplified Weapons"))
        self.assertGreaterEqual(len(amps), 30)
        self.assertGreaterEqual(len(levels), 10)
        self.assertGreater(sum(1 for a in amps if a["research"]), len(amps) // 2)

    def test_amplified_research(self):
        rows = amplified.parse_amp_research(api.wikitext("Amplified Research"))
        self.assertGreaterEqual(len(rows), 20)
        self.assertTrue(any(r["item"] == "Research Points" for r in rows))
        self.assertTrue(all(r["unlocks"] for r in rows))

    def test_item_sources(self):
        pages = api.pages_wikitext(["Adrenaline Shot", "ARC Circuitry"])
        self.assertIn(["Scavenging", []], sources.parse_sources(pages["Adrenaline Shot"]))
        circ = sources.parse_sources(pages["ARC Circuitry"])
        self.assertTrue(circ and circ[0][1], circ)

    def test_item_images(self):
        imgs = images.item_images(["ARC Alloy", "Anvil I", "Anvil V"], {"ARC Alloy": "ARC Alloy.png"})
        self.assertEqual(imgs["ARC Alloy"], "ARC Alloy.png")
        self.assertEqual(imgs["Anvil I"], "Anvil I.png")
        self.assertTrue(imgs.get("Anvil V"), imgs)  # z obrazka strony „Anvil”
        info = images.imageinfo(["ARC Alloy.png"], icons.ICON_SIZES[0])
        self.assertIn(f"/{icons.ICON_SIZES[0]}px-", info["ARC Alloy.png"]["thumb"])


class LootPages(unittest.TestCase):
    """Łup przeciwników i miejsc: czyta data/enemies.json i data/places.json, a gdy wiki nie odpowie, zostawia poprzedni."""

    PAGES = {"Tick": "== Loot ==\n{{ItemGrid | ARC Alloy | Nieznany}}", "Harvester": "== Loot ==\n{{ILink|ARC Alloy}}"}

    def test_fetched(self):
        with mock.patch.object(loot, "pages_wikitext", return_value=self.PAGES):
            arcs = loot.fetch_arcs({"ARC Alloy": {}}, [], DATA)
            places = loot.fetch_places({"ARC Alloy": {}}, [], DATA)
        self.assertEqual(next(a for a in arcs if a["name"]["en"] == "Tick")["loot"], ["ARC Alloy"])
        self.assertEqual([p["loot"] for p in places if p.get("wiki") == "Harvester"], [["ARC Alloy"]])

    def test_previous_data_stay_without_the_wiki(self):
        with mock.patch.object(loot, "pages_wikitext", side_effect=OSError("no network")):
            self.assertEqual(loot.fetch_arcs({}, ["previous"], DATA), ["previous"])
            self.assertEqual(loot.fetch_places({}, ["previous"], DATA), ["previous"])


class GameData(unittest.TestCase):
    GAME = {"version": "2.6.0", "weapons": {
        "Ferro": {"shots": [152, 169, 190, 217], "burn": [0.0066, 0.006, 0.0053, 0.0046], "rpm": 50.0,
                  "lv": {"reload": [2.875, 2.5, 2.125, 1.75]}, "loop": False, "falloff": [[0, 1.2], [200, 0.6]], "burst": 1,
                  "recoil": {"v": 8.0, "n": 1, "h": 3.0}},
        "Hullcracker": {"rpm": 40.0, "lv": {"rpm": [34.0, 40.0, 46.0, 52.0]}},
        "Il Toro": {"shots": [136], "rpm": 45.0, "reload": 2.5, "loop": True},
        "Rascal": {"rpm": 40.0},
        "Nowa": {"shots": [1]},
    }}

    def test_merge(self):
        w = {"Ferro": {"rpm": "20 RPM", "stats": {"durability": ["150", None]}},
             "Il Toro": {"stats": {"reloadtime": []}},
             "Rascal": {"rpm": "13.7", "stats": {}},
             "Hullcracker": {"rpm": "20.3", "stats": {"firerate": ["20.3"]}}}
        gamedata.merge_gamedata(w, self.GAME)
        fe = w["Ferro"]
        # wytrzymałość z gry zastępuje wiki, RPM z wiki zostaje, brakujące przeładowanie z gry
        self.assertEqual(fe["stats"]["durability"], ["152", "169", "190", "217"])
        self.assertEqual(fe["rpm"], "20 RPM")
        self.assertEqual(fe["stats"]["reloadtime"], ["2.875s", "2.5s", "2.125s", "1.75s"])
        self.assertEqual(fe["game"]["falloff"], [[0, 1.2], [200, 0.6]])
        self.assertTrue(fe["game"]["reloadFill"])
        self.assertNotIn("rpmFill", fe["game"])
        # przeładowanie nabój po naboju: BaseReloadTime to nie cały czas, więc nie uzupełniamy
        self.assertEqual(w["Il Toro"]["stats"]["reloadtime"], [])
        # wiki bez jednostki RPM: bazowa szybkostrzelność z gry
        self.assertEqual(w["Rascal"]["rpm"], "40 RPM")
        self.assertTrue(w["Rascal"]["game"]["rpmFill"])
        self.assertNotIn("Nowa", w)
        self.assertEqual(fe["game"]["recoil"], {"v": 8.0, "n": 1, "h": 3.0})
        # szybkostrzelność na poziomach z gry, gdy wiki ma tylko liczbę z paska
        hc = w["Hullcracker"]
        self.assertEqual(hc["stats"]["firerate"], ["34 RPM", "40 RPM", "46 RPM", "52 RPM"])
        self.assertEqual(hc["rpm"], "34 RPM")
        self.assertNotIn("rpmFill", hc["game"])

    def test_amps(self):
        game = {"weapons": {"Rattler": {"amps": {"Drum Mag": {
            "changed": [["30% Increased Max Shot Dispersion", "50% Increased Max Shot Dispersion"]],
            "hidden": ["+2s Reload Time"]}}}}}
        ampfx = [{"weapon": "Rattler V", "amp": "Drum Mag", "fx": ["+40 Magazine Size", "30% Increased Max Shot Dispersion"]},
                 {"weapon": "Rattler V", "amp": "Inna", "fx": ["+1 X"]}]
        gamedata.merge_gamedata_amps(ampfx, game)
        a = ampfx[0]
        # wartość z kodu zastępuje opis, para [opis, kod] i ukryte efekty idą do UI
        self.assertEqual(a["fx"], ["+40 Magazine Size", "50% Increased Max Shot Dispersion"])
        self.assertEqual(a["game"]["changed"], [["30% Increased Max Shot Dispersion", "50% Increased Max Shot Dispersion"]])
        self.assertEqual(a["game"]["hidden"], ["+2s Reload Time"])
        self.assertNotIn("game", ampfx[1])
        # drugi raz (poprzednie data.json) nic nie psuje
        gamedata.merge_gamedata_amps(ampfx, game)
        self.assertEqual(a["fx"], ["+40 Magazine Size", "50% Increased Max Shot Dispersion"])
        self.assertEqual(len(a["game"]["changed"]), 1)

    def test_mods(self):
        game = {"mods": {"Muzzle Brake III": {"mods": {"HorizontalRecoil": {"AddMultiply": 0.75}, "VerticalRecoil": {"AddMultiply": 0.75}}}}}
        mods = [{"name": "Muzzle Brake III", "fx": ["25% Reduced Horizontal Recoil Control", "25% Reduced Vertical Recoil Control", "20% Increased Durability Burn Rate"]},
                {"name": "Inny", "fx": ["25% Reduced Horizontal Recoil Control"]}]
        gamedata.merge_gamedata_mods(mods, game)
        self.assertEqual(mods[0]["fx"], ["25% Reduced Horizontal Recoil", "25% Reduced Vertical Recoil", "20% Increased Durability Burn Rate"])
        # bez danych z gry opis zostaje
        self.assertEqual(mods[1]["fx"], ["25% Reduced Horizontal Recoil Control"])


if __name__ == "__main__":
    unittest.main()
