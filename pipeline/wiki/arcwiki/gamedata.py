"""Łączy dane z wiki z plikami gry (gamedata.json z pipeline/datamine)."""
import re


def merge_gamedata(weapons: dict, game: dict) -> None:
    """Dokłada do statystyk z wiki wartości z plików gry (gamedata.json z pipeline/datamine).

    Wytrzymałość z gry zastępuje wiki: to dokładne zużycie na strzał dla każdego poziomu z bieżącej łatki.
    Szybkostrzelność, magazynek i przeładowanie na poziomach (g["lv"]) wyliczamy z zestawów jakości,
    ale ich interpretacja jest nasza, więc z gry uzupełniamy tylko to, czego wiki nie podaje.
    Odrzut, rozrzut i wartości na poziomach trafiają do w["game"] (sekcja „Z plików gry”).
    """
    ver = game.get("version")
    for name, g in (game.get("weapons") or {}).items():
        w = weapons.get(name)
        if not w:
            continue
        st = w.setdefault("stats", {})
        lv = g.get("lv") or {}
        extra = {"ver": ver}
        if g.get("shots"):
            st["durability"] = [str(x) for x in g["shots"]]
            extra["burn"] = g.get("burn")
        # wiki bez RPM (Hullcracker „20.3”: liczba z paska w grze)
        if not re.search(r"rpm", w.get("rpm") or "", re.I) and g.get("rpm"):
            if lv.get("rpm") and not any(re.search(r"rpm", x or "", re.I) for x in st.get("firerate") or []):
                st["firerate"] = [f"{x:g} RPM" for x in lv["rpm"]]
                w["rpm"] = st["firerate"][0]
            else:
                w["rpm"] = f"{g['rpm']:g} RPM"
                extra["rpmFill"] = True
        rl = lv.get("reload") or ([g["reload"]] if g.get("reload") else None)
        if not st.get("reloadtime") and not g.get("loop") and rl:
            st["reloadtime"] = [f"{x:g}s" for x in rl]
            extra["reloadFill"] = True
        for k in ("falloff", "rpm", "burst", "lv", "recoil", "disp", "arcArmor", "arcWeak"):
            if g.get(k) is not None:
                extra[k] = g[k]
        if g.get("burnEstimated"):
            extra["burnEstimated"] = True
        w["game"] = extra


def merge_gamedata_amps(ampfx: list, game: dict) -> None:
    """Efekty amplifikacji według kodu gry (ModifyWeaponAttributes, pipeline/datamine).

    Linia opisu, którą kod liczy inaczej (Rattler Drum Mag: opis +30% maks. rozrzutu, kod +50%), dostaje wartość
    z kodu: kalkulator liczy to, co gra robi. a["game"]["changed"] trzyma pary [opis, kod] do pokazania w UI.
    Efekty, których opis nie wymienia, idą do a["game"]["hidden"] i nie trafiają do kalkulatora.
    """
    gw = game.get("weapons") or {}
    for a in ampfx:
        base = re.sub(r"\s+V$", "", a.get("weapon") or "")
        ga = ((gw.get(base) or {}).get("amps") or {}).get(a.get("amp"))
        if not ga:
            continue
        changed = [c for c in ga.get("changed") or [] if c[0] in a["fx"] or c[1] in a["fx"]]
        a["fx"] = [next((c[1] for c in changed if c[0] == x), x) for x in a["fx"]]
        extra = {k: v for k, v in (("changed", changed), ("hidden", ga.get("hidden"))) if v}
        if extra:
            a["game"] = extra
        else:
            a.pop("game", None)


def merge_gamedata_mods(mods: list, game: dict) -> None:
    """Poprawia opisy modów, które pliki gry rozstrzygają.

    Muzzle Brake III na wiki: „25% Reduced Horizontal Recoil Control”. W grze to ten sam mnożnik
    odrzutu co na niższych poziomach (×0,75), więc to zwykłe zmniejszenie odrzutu.
    """
    gm = game.get("mods") or {}
    for m in mods:
        delta = (gm.get(m.get("name")) or {}).get("mods") or {}
        fx = []
        for e in m.get("fx") or []:
            k = re.match(r"(\d+(?:\.\d+)?)% Reduced (Horizontal|Vertical) Recoil Control$", e)
            mul = (delta.get(f"{k.group(2)}Recoil") or {}).get("AddMultiply") if k else None
            fx.append(e[: -len(" Control")] if mul is not None and abs((1 - mul) * 100 - float(k.group(1))) < 0.5 else e)
        m["fx"] = fx
