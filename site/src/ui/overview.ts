/* ---------- Overview: where the item comes from (left) and what it goes into (right) ---------- */
// Jedna zakładka zamiast „Zastosowań” i „Jak zdobyć”: dwie kolumny z tymi samymi podpisami co boki grafu.
// Szeroki kontener: kolumny obok siebie; węższy (i telefon): jedna pod drugą, najpierw „Skąd się bierze”.
import { tn, t } from "../shared/i18n";
import { renderPanel, type PanelMode } from "../shared/page";
import { $opt } from "../shared/common";
import { icon } from "../shared/icons";
import { bindSources, renderSources } from "./sources";
import { bindUses, renderUses } from "./uses";
import { V } from "../shared/view";

export function renderOverview(mode: PanelMode): string {
  const from = renderSources(), into = renderUses(mode);
  const n = (s: string) => `<span class="c">${s}</span>`;
  return `<div class="ov"><div class="ovg">
    <section class="ovc from" aria-labelledby="ov-from">
      <h2 class="ovh" id="ov-from"><span class="ar flip">${icon("arrow", 18)}</span>${t("graph.fromHead")}${n(tn("ov.from.count", from.count))}</h2>
      ${from.html}
    </section>
    <section class="ovc into" aria-labelledby="ov-into">
      <h2 class="ovh" id="ov-into">${t("graph.intoHead")}<span class="ar">${icon("arrow", 18)}</span>${n(tn("ov.into.count", into.count))}</h2>
      ${into.html}
    </section>
  </div></div>`;
}

export function bindOverview(panel: HTMLElement): void {
  bindSources(panel);
  bindUses();
  // „Pokaż wszystkie N” / „Pokaż mniej”: po przerysowaniu fokus wraca na ten sam przycisk
  panel.querySelectorAll<HTMLElement>("[data-cap]").forEach(b => b.onclick = () => {
    const k = b.dataset.cap!;
    if (V.uncap.has(k)) V.uncap.delete(k); else V.uncap.add(k);
    renderPanel();
    const nb = $opt(`[data-cap="${k}"]`);
    if (nb) { nb.focus({ preventScroll: true }); nb.scrollIntoView({ block: "nearest" }); }
  });
}
