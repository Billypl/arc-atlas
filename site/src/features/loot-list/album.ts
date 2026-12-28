/*
 * Album materiałów (dok i pełna strona): przy materiale, którego masz dość, naklejony jest jego mały znaczek;
 * brakujący ma pusty, przerywany kontur. W albumie wpisuje się też, ile się już ma.
 */
import type { Raw } from "../../game/crafting";
import { missingKinds } from "../../game/list-progress";
import { esc } from "../../shared/dom";
import { fmt } from "../../shared/format";
import { listChanged } from "../../shared/page";
import { CALC, saveCalc } from "../../shared/settings/list";
import { stamp } from "../../shared/stamp";
import { t, tn } from "./texts";
import "./loot-list.css";

const emptyStamp = '<span class="stamp tok ghost" aria-hidden="true"><span class="face"></span></span>';
const sampleStamp = '<span class="stamp tok rar-common" aria-hidden="true"><span class="face"></span></span>';

export const slotMark = (name: string, isFull: boolean): string => isFull ? stamp(name, "tok") : emptyStamp;

export const albumLegend = (): string =>
  `<div class="legend"><span>${sampleStamp}${t("list.legend.full")}</span><span>${emptyStamp}${t("list.legend.missing")}</span></div>`;

/** Nad albumem: ilu rodzajów materiałów jeszcze brakuje. */
export function missingLine(raw: Raw[]): string {
  const { missing, total } = missingKinds(raw);
  return missing ? `<b>${tn("calc.raw.left", total, { left: missing })}</b>` : `<b class="ok">${t("calc.raw.all")}</b>`;
}

/* ---------- pole „mam” ---------- */

/** Dok i pełna strona mogą być widoczne naraz, więc ich pola mają różne atrybuty: data-dhave i data-have. */
export type OwnedField = "have" | "dhave";

export function ownedField(name: string, need: number, attribute: OwnedField): string {
  const label = `aria-label="${esc(t("calc.have.aria", { item: name }))}" title="${esc(t("calc.have.title", { n: fmt(need) }))}"`;
  return `<input class="have" type="number" inputmode="numeric" min="0" step="1" value="${CALC.have[name] || ""}"`
    + ` placeholder="0" data-${attribute}="${esc(name)}" ${label}>`;
}

function setOwned(name: string, typed: string): void {
  const owned = Math.max(0, Math.round(Number(typed) || 0));
  if (owned) CALC.have[name] = owned;
  else delete CALC.have[name];
  saveCalc();
}

/** Selektor elementu, na którym jest fokus, jeśli rozpoznaje go któryś z atrybutów. */
function focusedIn(root: HTMLElement, attributes: string[]): string {
  const element = document.activeElement as HTMLElement | null;
  if (!element || !root.contains(element)) return "";
  const name = attributes.find(attribute => element.dataset[attribute] != null);
  return name ? `[data-${name}="${CSS.escape(element.dataset[name]!)}"]` : "";
}

/**
 * Podpina pola „mam” w root. Po zmianie Lista rysuje się od nowa, a fokus wraca na odpowiednik elementu, na który
 * właśnie przeszedł (pole albo przycisk z atrybutem z `others`), więc Tab idzie dalej jak zwykle.
 */
export function bindOwned(root: HTMLElement, attribute: OwnedField, others: string[] = []): void {
  for (const field of root.querySelectorAll<HTMLInputElement>(`[data-${attribute}]`)) {
    field.onchange = () => {
      setOwned(field.dataset[attribute]!, field.value);
      // change przychodzi przed przeniesieniem fokusu, więc czekamy, aż Tab albo klik wskaże następny element
      setTimeout(() => {
        const selector = focusedIn(root, [attribute, ...others]);
        listChanged();
        const next = selector ? root.querySelector<HTMLElement>(selector) : null;
        next?.focus();
        if (next instanceof HTMLInputElement) next.select();
      }, 0);
    };
  }
}
