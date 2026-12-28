/* ---------- katalog (#items, #items-<rodzaj>, #amps) i strona „nie ma takiej strony” ---------- */
// Pokazuje wszystko, także kategorie ukryte w Filtrach i przedmioty bez craftingu: to jedyny pełny spis.
import { t, tn } from "../shared/i18n";
import { $, ampLink, esc, rarityName, stampRow } from "../shared/common";
import { icon } from "../shared/icons";
import { itemTypes } from "../game/item-types";
import { typeHash } from "../shared/route";
import { bindHomeSearch } from "./search";
import { V, idx } from "../shared/view";

const label = (type: string): string => type === "Other" ? t("filters.other") : type;

type Row = [hash: string, label: string, on: boolean, tail?: string];
/** Lista działu: na komputerze z boku, na telefonie pole wyboru (przewijany pasek ukrywał większość pozycji). */
export function sideNav(aria: string, head: string, rows: Row[]): string {
  return `<nav class="arc-list" aria-label="${esc(aria)}"><div class="arc-scroll"><h2>${esc(head)}</h2><ul>${
    rows.map(([h, l, on, n = ""]) => `<li><a href="#${h}"${on ? ' aria-current="page"' : ""}><span>${esc(l)}</span>${n ? `<span class="hp">${n}</span>` : ""}</a></li>`).join("")}</ul></div>
    <span class="selw side-sel"><select class="field" data-go aria-label="${esc(aria)}">${rows.map(([h, l, on, n = ""]) => `<option value="${h}"${on ? " selected" : ""}>${esc(l)}${n ? ` · ${n}` : ""}</option>`).join("")}</select><span class="cv" aria-hidden="true">${icon("chevron", 12)}</span></span></nav>`;
}

export const catTitle = (): string => V.cat === "amps" ? t("crumb.amps") : V.cat ? label(V.cat) : t("crumb.items");

export function renderItems(): string {
  const types = itemTypes(idx), amps = [...idx.AMPS].sort((a, b) => a[0].localeCompare(b[0]));
  const side = sideNav(t("cat.aria"), t("cat.types"), [["items", t("cat.all"), !V.cat, String(idx.NAMES.length + amps.length)],
    ...types.map(([k, l]): Row => [typeHash(k), label(k), V.cat === k, String(l.length)]), ["amps", t("crumb.amps"), V.cat === "amps", String(amps.length)]]);
  const sec = (hash: string, name: string, n: number, body: string): string =>
    `<section class="cat-s">${V.cat ? "" : `<h2><a href="#${hash}">${esc(name)}</a> <span class="note">${n}</span></h2>`}<ul class="srows cat-l">${body}</ul></section>`;
  const shown = types.filter(([k]) => !V.cat || k === V.cat);
  return `<div class="arcs">${side}<div class="arc-main">
    <header class="arc-h"><h1>${esc(catTitle())}</h1></header>
    <label class="field-i cat-f">${icon("search", 14)}<input class="field" id="catq" type="search" autocomplete="off" spellcheck="false" placeholder="${esc(t("cat.filter"))}" aria-label="${esc(t("cat.filter"))}"></label>
    <p class="empty" id="catnone" role="status" hidden>${t("cat.none")}</p>
    ${shown.map(([k, l]) => sec(typeHash(k), label(k), l.length, l.map(n => stampRow(n, esc(rarityName(n)))).join(""))).join("")}
    ${!V.cat || V.cat === "amps" ? sec("amps", t("crumb.amps"), amps.length, amps.map(([a, l]) => `<li><span class="srow cat-a"><span class="sn">${ampLink(a)}</span><span class="ss">${tn("ampPage.weaponsN", new Set(l.map(x => x.weapon)).size)}</span></span></li>`).join("")) : ""}
  </div></div>`;
}
export function bindItems(): void {
  const q = $<HTMLInputElement>("#catq");
  q.oninput = () => {
    const s = q.value.trim().toLowerCase();
    let any = false;
    for (const sec of document.querySelectorAll<HTMLElement>(".cat-s")) {
      let n = 0;
      for (const li of sec.querySelectorAll<HTMLElement>("li")) { li.hidden = !li.querySelector(".sn")!.textContent!.toLowerCase().includes(s); if (!li.hidden) n++; }
      sec.hidden = !n; any ||= n > 0;
    }
    $("#catnone").hidden = any;
  };
}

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
export const bindGo = (): void => { $("#panel").addEventListener("change", e => { const s = (e.target as HTMLElement).closest<HTMLSelectElement>("select[data-go]"); if (s) location.hash = s.value; }); };
