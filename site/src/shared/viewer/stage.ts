/*
 * Miejsce na podgląd 3D na stronie maszyny i miejsca.
 * Jeden podgląd (jeden kontekst WebGL) na całą wizytę; three.js ładuje się przy pierwszym modelu.
 */
import { $ } from "../dom";
import { t } from "../i18n";
import type { ModelSource, Viewer, ViewerEvents } from "./viewer";
import "./stage.css";

export let viewer: Viewer | null = null;

export function stageHtml(): string {
  return `<div class="arc-stage" id="arc-stage">`
    + `<p class="arc-msg note" id="arc-msg" role="status">${t("arc.model.loading")}</p>`
    + `<p class="arc-tip" id="arc-tip" hidden></p></div>`;
}

export interface ShownModel extends ModelSource {
  /** nazwa do opisu dla czytników ekranu */
  name: string;
  /** przyciski, które bez modelu nic nie robią */
  off: string[];
  /** model jest na ekranie */
  ready?(): void;
}

async function loadViewer(): Promise<Viewer> {
  if (viewer) return viewer;
  const { Viewer } = await import("./viewer");
  viewer ??= new Viewer();
  return viewer;
}

function describeCanvas(canvas: HTMLCanvasElement, name: string): void {
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", t("arc.model.aria", { n: name }));
}

export async function showModel(shown: ShownModel, events: ViewerEvents): Promise<void> {
  const stage = $("#arc-stage");
  const message = $("#arc-msg");
  try {
    const current = await loadViewer();
    if (!stage.isConnected) return;
    describeCanvas(current.canvas, shown.name);
    current.mount(stage, events);
    const isLoaded = await current.load(shown);
    if (!isLoaded || !stage.isConnected) return;
    message.hidden = true;
    shown.ready?.();
  } catch (err) {
    console.warn(err);
    if (!stage.isConnected) return;
    viewer?.canvas.remove();
    message.textContent = t("arc.model.missing");
    for (const button of document.querySelectorAll(shown.off.join(","))) button.setAttribute("disabled", "");
  }
}

/** Po zmianie motywu: model bierze kolory ze zmiennych CSS. */
export const repaintArc = (): void => viewer?.paint();
