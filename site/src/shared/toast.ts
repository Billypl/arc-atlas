/* ---------- toast ---------- */
// Jeden komunikat naraz (role=status, aria-live=polite w index.html). Z „Cofnij” zostaje 8 s, inne 6 s;
// najechanie albo fokus wstrzymuje zniknięcie.
import { t } from "../i18n";
import { $, esc } from "./common";
import { icon } from "./icons";
import { V } from "./view";

interface ToastOptions {
  undo?: () => void;
}

const SHOWN_MS = 6000;
const SHOWN_WITH_UNDO_MS = 8000;
const FADE_MS = 400;

let timer = 0;

function actionButton(hasUndo: boolean): string {
  if (hasUndo) return `<button class="btn sm" data-undo>${icon("undo", 14)}${t("toast.undo")}</button>`;
  return V.view === "list" ? "" : `<a class="btn sm" href="#list">${t("toast.open")}</a>`;
}

function hide(el: HTMLElement): void {
  el.classList.remove("show");
  timer = window.setTimeout(() => {
    if (!el.classList.contains("show")) el.innerHTML = "";
  }, FADE_MS);
}

function hideAfter(el: HTMLElement, ms: number): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => hide(el), ms);
}

function bindPause(el: HTMLElement, ms: number): void {
  const pause = (): void => window.clearTimeout(timer);
  const resume = (): void => hideAfter(el, ms);
  el.onmouseenter = pause;
  el.onmouseleave = resume;
  for (const button of el.querySelectorAll<HTMLElement>("a, button")) {
    button.onfocus = pause;
    button.onblur = resume;
  }
}

/** Pokazuje komunikat (gotowy HTML); z `undo` ma przycisk „Cofnij”. */
export function toast(message: string, { undo }: ToastOptions = {}): void {
  const el = $("#toast");
  const ms = undo ? SHOWN_WITH_UNDO_MS : SHOWN_MS;
  const close = `<button class="btn sm ghost ico" data-dismiss aria-label="${esc(t("toast.close"))}">${icon("close", 14)}</button>`;
  el.innerHTML = `<span class="msg">${undo ? "" : icon("check", 16)}${message}</span>${actionButton(!!undo)}${close}`;
  requestAnimationFrame(() => el.classList.add("show"));
  hideAfter(el, ms);
  bindPause(el, ms);
  el.onclick = e => {
    const button = (e.target as Element).closest("button, a");
    if (!button) return;
    if (undo && button.hasAttribute("data-undo")) undo();
    else hide(el);
  };
}
