// Działy strony: te na stronie głównej i stronie błędu, a w wyszukiwarce także Lista i Moja baza.
import { esc } from "../../shared/dom";
import { idx } from "../../shared/view";
import { t } from "./texts";

export type SectionKey = "items" | "places" | "arcs" | "amps" | "map" | "list" | "base";

const TITLES = {
  items: "crumb.items",
  places: "place.title",
  arcs: "arc.title",
  amps: "crumb.amps",
  map: "map.title",
  list: "list.title",
  base: "base.btn",
} as const;

export const SECTIONS = Object.keys(TITLES) as SectionKey[];

export const sectionTitle = (key: SectionKey): string => t(TITLES[key]);

const ON_HOME = ["items", "places", "arcs", "amps", "map"] as const;

/** Ile pozycji ma dział; graf ich nie liczy, a miejsc i maszyn może nie być w danych. */
function countOf(key: (typeof ON_HOME)[number]): number {
  switch (key) {
    case "items":
      return idx.NAMES.length;
    case "amps":
      return idx.AMPS.size;
    case "map":
      return 0;
    default:
      return idx.D[key]?.length ?? 0;
  }
}

export function sectionLinks(): string {
  const links = ON_HOME.map(key => {
    const count = countOf(key);
    const tail = count ? `<span class="hp">${count}</span>` : "";
    return `<li><a href="#${key}"><b>${esc(sectionTitle(key))}</b>${tail}<span class="d">${esc(t(`home.go.${key}`))}</span></a></li>`;
  });
  return `<nav class="hnav" aria-label="${esc(t("home.sections"))}"><ul>${links.join("")}</ul></nav>`;
}
