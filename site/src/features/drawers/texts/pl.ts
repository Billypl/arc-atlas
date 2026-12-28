// Szuflady: Filtry i Moja baza.
import { pf, type Translation } from "../../../shared/i18n";
import type { en } from "./en";

export const pl: Translation<typeof en> = {
  "filters.note": "Ukryte kategorie znikają z wyszukiwarki, drzew, rankingów i grafów. W dziale Przedmioty widać je zawsze.",
  "filters.hideAll": "Ukryj wszystko",
  "filters.lone": "Bez craftingu i recyklingu",
  "filters.lone.title": "Przedmioty, które nie biorą udziału w craftingu, recyklingu, ulepszeniach, projektach, questach ani amplifikacjach. Są tylko w wyszukiwarce.",
  "filters.hiddenCount": pf("{n} ukryta", "{n} ukryte", "{n} ukrytych"),
  "base.onBadge": "wł.",
  "base.use": "Uwzględniaj moją bazę w łańcuchu craftingu, na liście lootu i w przepisach",
  "base.always": "Workbench i craft w rajdzie liczą się zawsze.",
  "base.stations": "Stoły",
  "base.stations.note": "posiadany poziom",
  "base.level.aria": "{st}: posiadany poziom",
  "base.level.none": "nie mam",
  "base.blueprints": "Blueprinty",
  "base.blueprints.count": "{n} z {total}",
  "base.bpSearch": "Szukaj blueprintu lub przedmiotu",
  "base.bpSearch.aria": "Szukaj blueprintu",
  "base.selectAll": "zaznacz wszystkie",
  "base.selectShown": "zaznacz widoczne",
  "base.clearAll": "odznacz wszystkie",
  "base.clearShown": "odznacz widoczne",
  "base.bp.unlocks": "Odblokowuje: {items}",
  "base.bp.none": "Nic nie pasuje do „{q}”.",
  "base.level.n": "poziom {n}",
  "filters.cats": "Kategorie",
  "filters.searchOnly": "Tylko w wyszukiwarce",
  "filters.shownOf": pf("widać {n} z {total}", "widać {n} z {total}", "widać {n} z {total}"),
  "filters.allShown": "Widać wszystko",
};
