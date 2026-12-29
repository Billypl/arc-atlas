/* ---------- motyw, język i wygląd przedmiotów ---------- */
import { LANGS, getLang, setLang, type Lang } from "../shared/i18n";
import { DISPLAYS, getDisplay, setDisplay, type Display } from "../shared/settings/display";
import { toggleTheme } from "../shared/settings/theme";
import { $ } from "../shared/dom";
import { idx } from "../shared/view";
import { applyStatic, paintTheme, renderChrome } from "./chrome";

/** Co strona przerysowuje po zmianie ustawienia; nagłówek maluje się sam. */
export interface Repaint {
  language(): void;
  theme(): void;
  display(): void;
}

function switchTheme(repaint: Repaint): void {
  toggleTheme();
  paintTheme();
  repaint.theme();
}

function switchLanguage(lang: Lang, repaint: Repaint): void {
  if (!LANGS.includes(lang) || lang === getLang()) return;
  setLang(lang);
  if (idx) renderChrome();
  else applyStatic();
  repaint.language();
}

/** Ikony albo uproszczone znaczki. */
function switchDisplay(display: Display, repaint: Repaint): void {
  if (!DISPLAYS.includes(display) || display === getDisplay()) return;
  setDisplay(display);
  applyStatic();
  repaint.display();
}

export function bindSwitches(repaint: Repaint): void {
  $("#thm").onclick = () => switchTheme(repaint);
  for (const button of document.querySelectorAll<HTMLElement>("[data-lang]")) {
    button.onclick = () => switchLanguage(button.dataset.lang as Lang, repaint);
  }
  for (const button of document.querySelectorAll<HTMLElement>("[data-display]")) {
    button.onclick = () => switchDisplay(button.dataset.display as Display, repaint);
  }
}
