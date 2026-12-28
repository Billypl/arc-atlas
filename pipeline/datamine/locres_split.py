#!/usr/bin/env python3
"""Dzieli tłumaczenia z `dotnet run --project ../exporter -- locres …` na kategorie gry.

Wejście:  out/PioneerGame/Content/Localization/(Game|Shared)/<lang>/*.json
Wyjście:  out/i18n/<kategoria>.json  = {namespace: {key: {en, pl, de, …}}}
          out/i18n/index.json        = {kategoria: {namespace: liczba kluczy}}

Kategoria wynika z nazwy namespace'u (patrz RULES; pierwsza pasująca reguła wygrywa).
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "out/PioneerGame/Content/Localization"
DST = HERE / "out/i18n"

# (kategoria, regex na namespace) — kolejność ma znaczenie
RULES = [
    ("cosmetics", r"ST_(Customization_|CHARACTERCUSTOMIZATIONOPTIONS|CharacterSkins|Character_|EMOTES|ItemSkins|WeaponStencils)"),
    ("items", r"ST_(ITEMNAMES|ItemNames_|ItemDescriptions|ItemCategory|ItemDisplayTags|ItemStats_|InfoRows_|ArmorStats|QualityTiers"
              r"|Rarity|WeaponMods|SpecialTrinkets|Currency)"),
    ("quests", r"ST_(Quests|QuestInteractions|RaiderProjects|Mastery|CommunityEvents|XPScoreActions)$"),
    ("crafting", r"ST_(CHAMBERSTATIONS|Chambers|WorkbenchScreen|FieldCrafting|Outpost|StashProgression)"),
    ("skills", r"ST_(CharacterSkills|SkillTrees|CharacterAttributeDescriptions)"),
    ("maps", r"ST_(Location|Map|ExtractionPoints|WorldObjects|Enemy|CardinalDirections|GameMode|Lonewolf|ColonyRun|MatchMaking)"),
    ("characters", r"ST_(NPC|Characters|Trades)$"),
    ("lore", r"ST_(Codex|WorldBook)"),
    ("store", r"ST_(BattlePass|Store|Offers|PurchasableOffers|Commercial|ServerSlam)"),
    ("dialogue", r"ST_(VoiceLines|VideoSubtitles|RaiderVoice|VideoMetadata)"),
    ("tutorial", r"ST_(Onboarding|LoadingScreenTips|PreDeploymentChecks)"),
    ("options", r"ST_(Option|VideoOptions|InputAction|ScalabilityQualityLevels|Shared)"),
    ("system", r"ST_(ErrorMessages|NexonService|Legal|Links|Platform|PLR|Survey|Playtesting|ManifestUpdate|BootFlow|Credits|Country)"),
]
FALLBACK = "ui"  # HUD, menu, ekwipunek, czat, social, EOR itd.


def category(ns: str) -> str:
    for cat, rx in RULES:
        if re.match(rx, ns):
            return cat
    return FALLBACK


def main() -> int:
    if not SRC.is_dir():
        print(f"brak {SRC} — najpierw: dotnet run --project ../exporter -- locres …", file=sys.stderr)
        return 1
    # {ns: {key: {lang: text}}}
    merged: dict[str, dict[str, dict[str, str]]] = {}
    langs = set()
    for f in sorted(SRC.glob("*/*/*.json")):
        table, lang = f.parent.parent.name, f.parent.name
        if table not in ("Game", "Shared"):
            continue
        langs.add(lang)
        for ns, entries in json.loads(f.read_text(encoding="utf-8")).items():
            for key, text in entries.items():
                merged.setdefault(ns, {}).setdefault(key, {})[lang] = text

    order = ["en"] + sorted(langs - {"en"})
    out: dict[str, dict] = {}
    for ns in sorted(merged):
        keys = merged[ns]
        out.setdefault(category(ns), {})[ns] = {
            k: {l: keys[k][l] for l in order if l in keys[k]} for k in sorted(keys)
        }

    DST.mkdir(parents=True, exist_ok=True)
    for old in DST.glob("*.json"):
        old.unlink()
    index = {}
    for cat, nss in sorted(out.items()):
        (DST / f"{cat}.json").write_text(json.dumps(nss, ensure_ascii=False, indent=1), encoding="utf-8")
        index[cat] = {ns: len(v) for ns, v in nss.items()}
        print(f"{cat:11} {len(nss):3} ns {sum(index[cat].values()):6} kluczy")
    (DST / "index.json").write_text(
        json.dumps({"languages": order, "categories": index}, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    print(f"języki: {' '.join(order)} → {DST}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
