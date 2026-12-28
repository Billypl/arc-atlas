/*
 * Strona amplifikacji (#amp-<nazwa>) w kolejności, w jakiej się ją zdobywa: zadanie (krok 1 badania), koszt badania
 * (krok 2), potem materiały na każdą broń V, na którą pasuje. Amplifikacja nie jest przedmiotem, więc nie ma
 * znaczka; znaczki mają przedmioty (koszt, broń, materiały).
 */
import { groupBy } from "../../../game/collections";
import type { Amp, Research } from "../../../game/types";
import { addToList } from "../../../shared/add-to-list";
import { $, $opt, esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { icon } from "../../../shared/icons";
import { ampLink, wikiUrl } from "../../../shared/links";
import { stampRow } from "../../../shared/stamp";
import { V, idx } from "../../../shared/view";
import { SEPARATOR } from "../separator";
import { t, tn } from "../texts";
import { wikiText } from "../wiki-text";
import { POINTS, researchFor, researchUnlocking } from "./research";
import { weaponRow } from "./weapon-row";
import "../items.css";

interface AmpPage {
  name: string;
  /** broń → materiały na nią */
  weapons: Map<string, Amp[]>;
  research: Research[];
  project: string | null;
}

function pageOf(name: string): AmpPage {
  const list = idx.AMPS.get(name) || [];
  const own = list.length ? researchFor(list[0]) : [];
  const research = own.length ? own : researchUnlocking(name);
  const project = research[0]?.project ?? list.find(amp => amp.research)?.research ?? null;
  return { name, weapons: groupBy(list, ({ weapon }) => weapon), research, project };
}

/* ---------- nagłówek ---------- */

function wikiPage(title: string): string {
  return `<a class="wl" href="${wikiUrl(title)}" target="_blank" rel="noopener">${title}${icon("external", 12)}</a>`;
}

/** Co trzeba mieć wcześniej i do czego ta amplifikacja prowadzi. */
function orderLine({ name, weapons }: AmpPage): string {
  const list = [...weapons.values()].flat();
  const needs = [...new Set(list.map(({ requires }) => requires).filter(required => required !== null))];
  const opens = [...idx.AMPS].filter(([, amps]) => amps.some(({ requires }) => requires === name)).map(([amp]) => amp);
  const needsLabel = list.every(({ requires }) => requires) ? t("ampPage.needsFirst") : t("ampPage.needsSome");
  const parts = [
    needs.length ? `<span>${needsLabel}: ${needs.map(ampLink).join(", ")}</span>` : "",
    opens.length ? `<span>${t("ampPage.opens")}: ${opens.map(ampLink).join(", ")}</span>` : "",
  ].filter(Boolean);
  return parts.length ? `<p class="meta">${parts.join(SEPARATOR)}</p>` : "";
}

function head(page: AmpPage): string {
  const meta = [
    `<span>${t("ampPage.where")}</span>`,
    `<span>${tn("ampPage.weaponsN", page.weapons.size)}</span>`,
    `<span class="wls">${t("ampPage.wiki")} ${wikiPage("Amplified Weapons")}, ${wikiPage("Amplified Research")}</span>`,
  ];
  return `<nav class="crumb cap" aria-label="${esc(t("crumb.aria"))}"><a href="#amps">${t("crumb.amps")}</a>`
    + `<span aria-hidden="true">/</span><span>${t("ampPage.kicker")}</span></nav>
    <div class="ahead"><h1>${esc(page.name)}</h1><p class="meta">${meta.join(SEPARATOR)}</p>${orderLine(page)}</div>`;
}

/* ---------- kroki ---------- */

function step(number: number, title: string, body: string): string {
  const heading = `<h2 id="astep-${number}"><span class="stp">${number}</span>${title}</h2>`;
  return `<section class="sec astep" aria-labelledby="astep-${number}"><div class="astep-h">${heading}</div>${body}</section>`;
}

const empty = (text: string): string => `<p class="empty">${text}</p>`;

/** Uwaga z wiki do zadania jest w nawiasach. */
const isNote = (line: string): boolean => /^\(.*\)$/.test(line);

function unlockStep({ research, project }: AmpPage): string {
  if (!project) return step(1, t("ampPage.unlock"), empty(t("ampPage.noResearch")));
  const task = research.find(entry => entry.task)?.task ?? [];
  const lines = task.map(line => `<li${isNote(line) ? ' class="tnote"' : ""}>${wikiText(line)}</li>`);
  const body = lines.length ? `<ul class="task">${lines.join("")}</ul>` : empty(t("ampPage.noTask"));
  return step(1, t("ampPage.unlockProject", { project: esc(project) }), body);
}

/** Punkty badawcze nie są przedmiotem: wiersz bez linku i znaczka. */
function costRow({ item, qty }: Research): string {
  const tail = `×${fmt(qty)}`;
  if (idx.ITEMS[item]) return stampRow(item, "", tail);
  return `<li><span class="srow"><span class="nostamp" aria-hidden="true"></span><span class="sn">${esc(item)}</span>`
    + `<span class="st-q">${tail}</span></span></li>`;
}

/** Koszt badania, który da się zebrać. */
const materialsOf = ({ research }: AmpPage): Research[] => research.filter(({ item }) => item !== POINTS);

function learnStep(page: AmpPage): string {
  const { research, project } = page;
  if (!research.length) return step(2, t("ampPage.learn"), empty(project ? t("ampPage.noCost") : t("ampPage.nothing")));
  const add = materialsOf(page).length
    ? `<div class="acts-l"><button class="btn sm" id="amp-res">${icon("plus", 12)}${t("head.addCalc")}</button></div>`
    : "";
  return step(2, t("ampPage.learnAt"), `<ul class="srows tight">${research.map(costRow).join("")}</ul>${add}`);
}

function fitStep({ name, weapons }: AmpPage): string {
  const rows = [...weapons].map(([weapon, materials]) => weaponRow(name, weapon, materials));
  const list = `<p class="sub">${t("ampPage.fit.note")}</p><ul class="wpns">${rows.join("")}</ul>`;
  return step(3, t("ampPage.fit"), rows.length ? list : empty(t("ampPage.noWeapons")));
}

/** Jak „Dodaj do Listy” na stronie przedmiotu: bez przechodzenia na Listę, z komunikatem. */
function bindAdding(panel: HTMLElement, page: AmpPage): void {
  const research = $opt("#amp-res");
  if (research) research.onclick = () => addToList(materialsOf(page).map(({ item, qty }) => [item, qty]));
  for (const button of panel.querySelectorAll<HTMLElement>("[data-ampcalc]")) {
    const weapon = button.dataset.ampcalc!;
    button.onclick = () => {
      const materials = page.weapons.get(weapon)!;
      addToList([[weapon, 1], ...materials.map(({ item, qty }): [string, number] => [item, qty])]);
    };
  }
}

export function renderAmpPage(): void {
  const page = pageOf(V.ampCur!);
  const panel = $("#panel");
  $("#head").innerHTML = head(page);
  document.title = `${page.name} · ARC Raiders Crafting Atlas`;
  panel.innerHTML = `<div class="asteps">${unlockStep(page)}${learnStep(page)}${fitStep(page)}</div>`;
  bindAdding(panel, page);
}
