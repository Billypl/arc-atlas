/* ---------- działy, duże pole wyszukiwania i strona „nie ma takiej strony” ---------- */
import { t } from "../shared/i18n";
import { esc } from "../shared/common";
import { icon } from "../shared/icons";
import { bindHomeSearch } from "./search";
import { V, idx } from "../shared/view";

/** Działy strony: strona główna i strona błędu. */
export function sections(): string {
  const n = (k: "arcs" | "places"): string => String(idx.D[k]?.length || "");
  const rows: [string, string, string, string][] = [
    ["items", t("crumb.items"), String(idx.NAMES.length), t("home.go.items")],
    ["places", t("place.title"), n("places"), t("home.go.places")],
    ["arcs", t("arc.title"), n("arcs"), t("home.go.arcs")],
    ["amps", t("crumb.amps"), String(idx.AMPS.size), t("home.go.amps")],
    ["map", t("map.title"), "", t("home.go.map")],
  ];
  return `<nav class="hnav" aria-label="${esc(t("home.sections"))}"><ul>${rows.map(([h, l, c, d]) => `<li><a href="#${h}"><b>${esc(l)}</b>${c ? `<span class="hp">${c}</span>` : ""}<span class="d">${esc(d)}</span></a></li>`).join("")}</ul></nav>`;
}
export const searchBox = (): string => `<div class="search big" id="hsearch">
        ${icon("search", 20)}
        <input id="hq" type="search" role="combobox" aria-expanded="false" aria-controls="hsugg" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="${esc(t("home.search.ph"))}" aria-label="${esc(t("search.aria"))}">
        <ul id="hsugg" class="sugg" role="listbox" aria-label="${esc(t("search.results"))}" hidden></ul>
      </div>`;

export function renderMissing(): string {
  return `<div class="home"><div class="hsearch-w"><h1 class="miss">${t("miss.title")}</h1><p>${t("miss.text", { hash: `<code>#${esc(V.miss)}</code>` })}</p>${searchBox()}</div>${sections()}</div>`;
}
export function bindMissing(): void { bindHomeSearch(); }
