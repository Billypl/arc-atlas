/*
 * Katalog (#items, #items-<rodzaj>, #amps). Pokazuje wszystko, także kategorie ukryte w Filtrach i przedmioty bez
 * craftingu: to jedyny pełny spis.
 */
import { itemTypes } from "../../game/item-types";
import type { Amp } from "../../game/types";
import { $, all, esc } from "../../shared/dom";
import { icon } from "../../shared/icons";
import { ampLink } from "../../shared/links";
import { rarityName } from "../../shared/rarity";
import { typeHash } from "../../shared/route";
import { sideNav } from "../../shared/side-nav";
import { stampRow } from "../../shared/stamp";
import { V, idx } from "../../shared/view";
import { t, tn } from "./texts";
import "./items.css";

const AMPS = "amps";

const typeLabel = (type: string): string => type === "Other" ? t("filters.other") : type;

export function catalogTitle(): string {
  if (V.cat === AMPS) return t("crumb.amps");
  return V.cat ? typeLabel(V.cat) : t("crumb.items");
}

const isShown = (category: string): boolean => !V.cat || V.cat === category;

function navigation(types: [string, string[]][]): string {
  const rows = [
    { hash: "items", label: t("cat.all"), current: !V.cat, tail: String(idx.NAMES.length + idx.AMPS.size) },
    ...types.map(([type, names]) => ({
      hash: typeHash(type),
      label: typeLabel(type),
      current: V.cat === type,
      tail: String(names.length),
    })),
    { hash: AMPS, label: t("crumb.amps"), current: V.cat === AMPS, tail: String(idx.AMPS.size) },
  ];
  return sideNav(t("cat.aria"), t("cat.types"), rows);
}

/** Sekcja jednego rodzaju; sama na stronie nie potrzebuje nagłówka, bo ma go strona. */
function section(hash: string, name: string, rows: string[]): string {
  const heading = V.cat ? "" : `<h2><a href="#${hash}">${esc(name)}</a> <span class="note">${rows.length}</span></h2>`;
  return `<section class="cat-s">${heading}<ul class="srows cat-l">${rows.join("")}</ul></section>`;
}

function ampRow([name, materials]: [string, Amp[]]): string {
  const weapons = new Set(materials.map(({ weapon }) => weapon)).size;
  const text = `<span class="sn">${ampLink(name)}</span><span class="ss">${tn("ampPage.weaponsN", weapons)}</span>`;
  return `<li><span class="srow cat-a">${text}</span></li>`;
}

function sections(types: [string, string[]][]): string {
  const items = types.filter(([type]) => isShown(type)).map(([type, names]) =>
    section(typeHash(type), typeLabel(type), names.map(name => stampRow(name, esc(rarityName(name))))));
  const amps = [...idx.AMPS].sort(([a], [b]) => a.localeCompare(b));
  return items.join("") + (isShown(AMPS) ? section(AMPS, t("crumb.amps"), amps.map(ampRow)) : "");
}

export function renderCatalog(): string {
  const types = itemTypes(idx);
  const label = esc(t("cat.filter"));
  const filter = `<label class="field-i cat-f">${icon("search", 14)}<input class="field" id="catq" type="search"`
    + ` autocomplete="off" spellcheck="false" placeholder="${label}" aria-label="${label}"></label>`;
  return `<div class="arcs">${navigation(types)}<div class="arc-main">
    <header class="arc-h"><h1>${esc(catalogTitle())}</h1></header>
    ${filter}
    <p class="empty" id="catnone" role="status" hidden>${t("cat.none")}</p>
    ${sections(types)}
  </div></div>`;
}

/** Zostawia w sekcji pasujące wiersze i mówi, czy jakiś jest. */
function filterSection(part: HTMLElement, query: string): boolean {
  let hasRows = false;
  for (const row of part.querySelectorAll<HTMLElement>("li")) {
    const isMatch = row.querySelector(".sn")!.textContent.toLowerCase().includes(query);
    row.hidden = !isMatch;
    hasRows ||= isMatch;
  }
  part.hidden = !hasRows;
  return hasRows;
}

export function bindCatalog(): void {
  const field = $<HTMLInputElement>("#catq");
  field.oninput = () => {
    const query = field.value.trim().toLowerCase();
    const filled = [...all(".cat-s")].filter(part => filterSection(part, query));
    $("#catnone").hidden = filled.length > 0;
  };
}
