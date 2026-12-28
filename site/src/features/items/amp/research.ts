// Badania amplifikacji: co je odblokowuje i ile kosztuje.
import type { Amp, Research } from "../../../game/types";
import { esc } from "../../../shared/dom";
import { fmt } from "../../../shared/format";
import { link } from "../../../shared/links";
import { idx } from "../../../shared/view";

/** Punkty badawcze są w kosztach, ale nie są przedmiotem. */
export const POINTS = "Research Points";

/** Badanie, które odblokowuje amplifikację, po samej jej nazwie. */
export const researchUnlocking = (amp: string): Research[] => idx.resBy.get("→" + amp) || [];

/** Po nazwie projektu, a gdy wiki ma w niej literówkę, po tym, co odblokowuje. */
export function researchFor({ research, amp }: Amp): Research[] {
  const named = research ? idx.resBy.get(research) : undefined;
  return named || researchUnlocking(amp);
}

/** Badania, które zużywają materiał; punkty badawcze są w każdym, więc nic nie mówią. */
export const researchUsing = (item: string): Research[] => item === POINTS ? [] : idx.resUse.get(item) || [];

/** Do ilu amplifikacji i badań przedmiot jest potrzebny. */
export const ampNeeds = (item: string): number => (idx.ampUse.get(item)?.length ?? 0) + researchUsing(item).length;

export const costLine = (list: { item: string; qty: number }[]): string => list.map(({ item, qty }) =>
  `<span class="nw"><b>${fmt(qty)}×</b> ${item === POINTS ? esc(item) : link(item)}</span>`).join(" ");
