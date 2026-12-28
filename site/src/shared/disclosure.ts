// Treść schowana do czasu kliknięcia: wyjaśnienia, dodatkowe ustawienia i reszta długiej listy.
import { esc } from "./dom";
import { t, tn } from "./i18n";
import { icon } from "./icons";
import { helpOpen } from "./settings/help";
import { V } from "./view";

/**
 * Krótki opis sekcji w jednej linii i pod nim rozwijane „Jak to działa?” z pełnym wyjaśnieniem.
 * Zamknięte, dopóki gracz go nie otworzy; otwarte zostaje otwarte (arc-help-open, nasłuch w bindDisclosures).
 */
export function help(key: string, line: string, body: string): string {
  const summary = `${icon("help", 14)}<span>${t("help.how")}</span>${icon("chevron", 12, "cv")}`;
  const open = helpOpen(key) ? " open" : "";
  return `<div class="how"><p class="sub">${line}</p><details class="hw" data-help="${esc(key)}"${open}>
    <summary>${summary}</summary><div class="hw-b">${body}</div></details></div>`;
}

/**
 * „Więcej opcji”: rzadziej zmieniane ustawienia sekcji schowane pod przyciskiem; active = ile z nich jest
 * włączonych (licznik na przycisku, żeby ukryte ustawienie nie działało niezauważone).
 */
export function moreOpts(key: string, active: number, inner: string): string {
  const count = active ? `<span class="n" aria-label="${esc(tn("more.active", active))}">${active}</span>` : "";
  const summary = `${icon("sliders", 14)}<span>${t("more.opts")}</span>${count}${icon("chevron", 12, "cv")}`;
  return `<details class="more" data-more="${esc(key)}"${V.more.has(key) ? " open" : ""}>
    <summary class="btn sm ghost">${summary}</summary>
    <div class="more-b">${inner}</div></details>`;
}

/** Długie listy pokazują pierwsze CAP wierszy; reszta za „Pokaż wszystkie N” (V.uncap, odwracalne „Pokaż mniej”). */
export const CAP = 10;

export const capped = (key: string, total: number): boolean => total > CAP && !V.uncap.has(key);

export function capBar(key: string, total: number): string {
  if (total <= CAP) return "";
  const isOpen = V.uncap.has(key);
  const label = isOpen ? t("cap.fewer") : t("cap.all", { n: total });
  const chevron = icon("chevron", 12, isOpen ? "cv up" : "cv dn");
  const attributes = `data-cap="${esc(key)}" aria-expanded="${isOpen}"`;
  return `<div class="morebar"><button class="btn sm ghost" ${attributes}>${label}${chevron}</button></div>`;
}
