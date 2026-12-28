// Przełącznik „Moja baza” w panelach (drzewo zastosowań, Lista) i przycisk, który otwiera jej szufladę.
import { $, $opt, esc } from "./dom";
import { openDrawer } from "./drawer";
import { t } from "./i18n";
import { render, renderDrawers } from "./page";
import { BASE, BASE_BP, saveBase } from "./settings/base";

export const BASE_DRAWER = "#bdrawer";

export const baseToggle = (): string =>
  `<label class="ctl" for="baseon" title="${esc(t("base.toggle.title"))}">`
  + `<input type="checkbox" id="baseon" ${BASE.on ? "checked" : ""}> ${t("base.toggle")}</label>`
  + `<button class="btn sm" data-openbase>${t("base.setup")}</button>`;

/** Pierwsze włączenie, gdy nic nie jest jeszcze ustawione, otwiera od razu szufladę. */
function switchBase(isOn: boolean, from: HTMLElement): void {
  BASE.on = isOn;
  saveBase();
  renderDrawers();
  render();
  const isEmpty = !Object.keys(BASE.st).length && !BASE_BP.size;
  if (isOn && isEmpty) openDrawer(BASE_DRAWER, from);
}

/** Podpina przełącznik i każdy przycisk „ustaw bazę” w panelu. */
export function bindBaseToggle(): void {
  const toggle = $opt<HTMLInputElement>("#baseon");
  if (toggle) toggle.onchange = () => switchBase(toggle.checked, toggle);
  for (const button of $("#panel").querySelectorAll<HTMLElement>("[data-openbase]")) {
    button.onclick = () => openDrawer(BASE_DRAWER, button);
  }
}
