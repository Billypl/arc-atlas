// Lista działu: na komputerze z boku, na telefonie pole wyboru (przewijany pasek ukrywał większość pozycji).
import { $, $opt, esc } from "./dom";
import { icon } from "./icons";
import { options } from "./select";
import "./side-nav.css";

export interface SideRow {
  hash: string;
  label: string;
  current: boolean;
  /** liczba na końcu wiersza */
  tail?: string;
}

function linkRow({ hash, label, current, tail }: SideRow): string {
  const count = tail ? `<span class="hp">${tail}</span>` : "";
  return `<li><a href="#${hash}"${current ? ' aria-current="page"' : ""}><span>${esc(label)}</span>${count}</a></li>`;
}

export function sideNav(aria: string, heading: string, rows: SideRow[]): string {
  const choices = options(rows.map(({ hash, label, current, tail }) =>
    ({ value: hash, label: tail ? `${label} · ${tail}` : label, selected: current })));
  const chevron = `<span class="cv" aria-hidden="true">${icon("chevron", 12)}</span>`;
  return `<nav class="arc-list" aria-label="${esc(aria)}">
    <div class="arc-scroll"><h2>${esc(heading)}</h2><ul>${rows.map(linkRow).join("")}</ul></div>
    <span class="selw side-sel"><select class="field" data-go aria-label="${esc(aria)}">${choices}</select>${chevron}</span></nav>`;
}

/** Przewija listę do otwartej pozycji: w bok na telefonie, w dół na komputerze. */
export function scrollSide(): void {
  const current = $opt('.arc-list [aria-current="page"]');
  const list = current?.closest("ul");
  const box = $opt(".arc-scroll");
  if (!current || !list || !box) return;
  list.scrollLeft = current.offsetLeft - list.clientWidth / 2 + current.offsetWidth / 2;
  box.scrollTop = current.offsetTop - box.clientHeight / 2;
}

/** Pole wyboru otwiera wybraną stronę; jeden nasłuch na panelu, bo jego treść się zmienia. */
export function bindGo(): void {
  $("#panel").addEventListener("change", event => {
    const select = (event.target as HTMLElement).closest<HTMLSelectElement>("select[data-go]");
    if (select) location.hash = select.value;
  });
}
