/* ---------- motyw, język i wygląd przedmiotów ---------- */
import { LANGS, getLang, setLang, type Lang } from "../shared/i18n";
import { DISPLAYS, getDisplay, setDisplay, type Display } from "../shared/settings/display";
import { toggleTheme } from "../shared/settings/theme";
import { $ } from "../shared/dom";
import { repaintArc } from "../shared/viewer/stage";
import { V, idx } from "../shared/view";
import { applyStatic, paintTheme, renderChrome } from "./chrome";
import { render, renderPanel } from "./render";

function switchTheme(): void {
  toggleTheme();
  paintTheme();
  // grafy i model 3D mają kolory motywu narysowane na stałe
  const showsGraph = V.view === "map" || (V.view === "item" && V.tab === "graph");
  if (idx && showsGraph) renderPanel();
  repaintArc();
}

function switchLanguage(lang: Lang): void {
  if (!LANGS.includes(lang) || lang === getLang()) return;
  setLang(lang);
  if (!idx) {
    applyStatic();
    return;
  }
  renderChrome();
  render();
}

/** Ikony albo uproszczone znaczki; przerysowuje stronę bez zmiany przewijania. */
function switchDisplay(display: Display): void {
  if (!DISPLAYS.includes(display) || display === getDisplay()) return;
  setDisplay(display);
  applyStatic();
  if (!idx) return;
  const top = window.scrollY;
  render();
  window.scrollTo({ top });
}

export function bindSwitches(): void {
  $("#thm").onclick = switchTheme;
  for (const button of document.querySelectorAll<HTMLElement>("[data-lang]")) {
    button.onclick = () => switchLanguage(button.dataset.lang as Lang);
  }
  for (const button of document.querySelectorAll<HTMLElement>("[data-display]")) {
    button.onclick = () => switchDisplay(button.dataset.display as Display);
  }
}
