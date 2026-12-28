/* ---------- the 3D stage shared by the ARC and place pages ---------- */
// Jeden podgląd (jeden kontekst WebGL) na całą wizytę; three.js ładuje się przy pierwszym modelu.
import type { Model3D, Mover } from "../game/model-types";
import { t } from "../shared/i18n";
import type { Tone, Viewer, ViewerEvents } from "./arc3d";
import { $ } from "../shared/common";

export let viewer: Viewer | null = null;

export const stageHtml = (): string => `<div class="arc-stage" id="arc-stage"><p class="arc-msg note" id="arc-msg" role="status">${t("arc.model.loading")}</p><p class="arc-tip" id="arc-tip" hidden></p></div>`;

/** file: nazwa w models/ bez rozszerzenia; off: przyciski, które bez modelu nic nie robią; ready: model jest na ekranie. */
export async function showModel(m: { file: string; name: string; model: Model3D; tones: Tone[]; dots?: (number[][] | undefined)[]; movers?: Mover[]; off: string[]; ready?(): void }, ev: ViewerEvents): Promise<void> {
  const stage = $("#arc-stage"), msg = $("#arc-msg");
  try {
    if (!viewer) { const { Viewer } = await import("./arc3d"); viewer ??= new Viewer(); }
    if (!stage.isConnected) return;
    const c = viewer.canvas;
    c.tabIndex = 0; c.setAttribute("role", "img"); c.setAttribute("aria-label", t("arc.model.aria", { n: m.name }));
    viewer.mount(stage, ev);
    viewer.movers = m.movers || [];
    if (await viewer.load(m.file, m.model, m.tones, m.dots) && stage.isConnected) { msg.hidden = true; m.ready?.(); }
  } catch (err) {
    console.warn(err);
    if (!stage.isConnected) return;
    viewer?.canvas.remove();
    msg.textContent = t("arc.model.missing");
    for (const s of m.off) document.querySelectorAll(s).forEach(b => b.setAttribute("disabled", ""));
  }
}
/** Po zmianie motywu: model bierze kolory ze zmiennych CSS. */
export const repaintArc = (): void => viewer?.paint();
