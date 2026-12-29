// Działy strony: te na stronie głównej i stronie błędu, a w wyszukiwarce także Lista i Moja baza.
import { esc } from "../../shared/dom";
import { LOOT } from "../../shared/loot-map";
import { idx } from "../../shared/view";
import { t } from "./texts";

type LootSection = "loot" | "loot-items";
export type SectionKey = "items" | "places" | "arcs" | "amps" | "map" | "list" | "base" | LootSection;

const TITLES = {
  items: "crumb.items",
  places: "place.title",
  arcs: "arc.title",
  amps: "crumb.amps",
  map: "map.title",
  loot: "nav.loot",
  "loot-items": "lootnav.items",
  list: "list.title",
  base: "base.btn",
} as const;

/** Osobne strony, tylko w buildzie z mapą łupu. */
const LOOT_HREFS: Partial<Record<string, string>> = { loot: LOOT, "loot-items": `${LOOT}items.html` };

/** key: dział albo trafienie wyszukiwarki („go:loot”) */
export const isLootSection = (key: string): boolean => key.replace("go:", "") in LOOT_HREFS;

/** Adres działu od strony głównej. */
export function sectionHref(key: string): string {
  const name = key.replace("go:", "");
  return LOOT_HREFS[name] ?? `#${name}`;
}

const isInBuild = (key: SectionKey): boolean => !!LOOT || !isLootSection(key);

export const SECTIONS = (Object.keys(TITLES) as SectionKey[]).filter(isInBuild);

export const sectionTitle = (key: SectionKey): string => t(TITLES[key]);

const ON_HOME = ["items", "places", "arcs", "amps", "map", "loot", "loot-items"] as const;

/** Ile pozycji ma dział; graf i mapa łupu ich nie liczą, a miejsc i maszyn może nie być w danych. */
function countOf(key: (typeof ON_HOME)[number]): number {
  switch (key) {
    case "items":
      return idx.NAMES.length;
    case "amps":
      return idx.AMPS.size;
    case "map":
    case "loot":
    case "loot-items":
      return 0;
    default:
      return idx.D[key]?.length ?? 0;
  }
}

export function sectionLinks(): string {
  const links = ON_HOME.filter(isInBuild).map(key => {
    const count = countOf(key);
    const tail = count ? `<span class="hp">${count}</span>` : "";
    const about = esc(t(`home.go.${key}`));
    return `<li><a href="${sectionHref(key)}"><b>${esc(sectionTitle(key))}</b>${tail}<span class="d">${about}</span></a></li>`;
  });
  return `<nav class="hnav" aria-label="${esc(t("home.sections"))}"><ul>${links.join("")}</ul></nav>`;
}
