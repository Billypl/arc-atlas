/* ---------- nagłówek: ten sam na stronach atlasu, mapy łupu i encyklopedii ---------- */
import { bindBase } from "../features/drawers/base";
import { bindFilters } from "../features/drawers/filters";
import { bindHeaderSearch } from "../features/home/search/field";
import { buildIndex } from "../game/data-index";
import type { Data } from "../game/types";
import { $ } from "../shared/dom";
import { t } from "../shared/i18n";
import { icon } from "../shared/icons";
import { CALC } from "../shared/settings/list";
import { homePath } from "../shared/site-path";
import { setIndex } from "../shared/view";
import { applyStatic } from "./chrome";
import { bindMenu } from "./menu";
import { bindSwitches, type Repaint } from "./switches";

function bindSkipLink(): void {
  // „Przejdź do treści” nie może zmieniać hasha: to jest adres widoku
  $(".skip").onclick = event => {
    event.preventDefault();
    $("#main").focus();
  };
}

/** Napisy i przyciski nagłówka; działają, zanim dojdą dane. */
export function bindHeader(repaint: Repaint): void {
  applyStatic();
  $("#stamp").textContent = t("stamp.loading");
  bindFilters();
  bindBase();
  bindHeaderSearch();
  bindMenu();
  bindSkipLink();
  $("#fbtn").insertAdjacentHTML("afterbegin", icon("sliders", 14));
  $("#bbtn").insertAdjacentHTML("afterbegin", icon("base", 14));
  bindSwitches(repaint);
}

/** Dane atlasu: potrzebują ich wyszukiwarka i szuflady nagłówka, a w atlasie wszystkie widoki. */
export async function loadIndex(): Promise<void> {
  const response = await fetch(`${homePath()}data.json`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  setIndex(buildIndex(await response.json() as Data));
}

/** Liczba celów Listy w obu wejściach do niej: przycisku w pasku (< 1200 px) i linku w nawigacji (≥ 1200 px). */
export function paintListCount(): void {
  const { length } = CALC.list;
  for (const id of ["#lcount", "#ncount"]) $(id).textContent = length ? String(length) : "";
}
