/*
 * Zakładka „Przegląd”: skąd się bierze (lewa kolumna) i do czego idzie (prawa), z tymi samymi podpisami co boki
 * grafu. Na wąskiej stronie i telefonie jedna pod drugą, najpierw „Skąd się bierze”.
 */
import { $opt } from "../../../shared/dom";
import { icon } from "../../../shared/icons";
import { desc } from "../../../shared/items";
import { renderPanel, type PanelMode } from "../../../shared/page";
import { V, idx } from "../../../shared/view";
import { ampNeeds } from "../amp/research";
import { ampSection } from "../amp/weapon-amps";
import { craftSection } from "../sources/crafting";
import { lootSection } from "../sources/loot";
import { bindRecycling, recyclingSection } from "../sources/recycling";
import { t, tn } from "../texts";
import { bindChain, chainSection } from "../uses/chain";

const heading = (id: string, content: string, count: string): string =>
  `<h2 class="ovh" id="${id}">${content}<span class="c">${count}</span></h2>`;

function fromColumn(): string {
  const loot = lootSection();
  const recycling = recyclingSection();
  const total = recycling.count + (idx.byOut.get(V.cur)?.length ?? 0) + loot.count;
  const title = `<span class="ar flip">${icon("arrow", 18)}</span>${t("graph.fromHead")}`;
  return `<section class="ovc from" aria-labelledby="ov-from">
    ${heading("ov-from", title, tn("ov.from.count", total))}
    ${craftSection()}${loot.html}${recycling.html}
  </section>`;
}

function intoColumn(mode: PanelMode): string {
  const total = desc(V.cur).size + ampNeeds(V.cur);
  const title = `${t("graph.intoHead")}<span class="ar">${icon("arrow", 18)}</span>`;
  return `<section class="ovc into" aria-labelledby="ov-into">
    ${heading("ov-into", title, tn("ov.into.count", total))}
    ${ampSection()}${chainSection(mode)}
  </section>`;
}

export const renderOverview = (mode: PanelMode): string =>
  `<div class="ov"><div class="ovg">${fromColumn()}${intoColumn(mode)}</div></div>`;

/** „Pokaż wszystkie N” i „Pokaż mniej”; po przerysowaniu fokus wraca na ten sam przycisk. */
function toggleCap(key: string): void {
  if (!V.uncap.delete(key)) V.uncap.add(key);
  renderPanel();
  const again = $opt(`[data-cap="${key}"]`);
  again?.focus({ preventScroll: true });
  again?.scrollIntoView({ block: "nearest" });
}

export function bindOverview(panel: HTMLElement): void {
  bindRecycling(panel);
  bindChain();
  for (const button of panel.querySelectorAll<HTMLElement>("[data-cap]")) {
    button.onclick = () => toggleCap(button.dataset.cap!);
  }
}
