// Linki w opisach miejsc: [[Przedmiot]], [[arc:id|odmieniona nazwa]] i [[place:id|…]]. Teksty są nasze, więc HTML zostaje.
import { esc } from "../../shared/dom";
import { getLang } from "../../shared/i18n";
import { link } from "../../shared/links";
import { idx } from "../../shared/view";

const LINK = /\[\[(?:(arc|place):)?([^\]|]+)(?:\|([^\]]+))?\]\]/g;

export const machineName = (id: string): string => idx.D.arcs?.find(machine => machine.id === id)?.name[getLang()] ?? id;

export const machineLink = (id: string, label?: string): string =>
  `<a class="wl" href="#arc-${id}">${esc(label ?? machineName(id))}</a>`;

const placeLink = (id: string, label?: string): string => `<a class="wl" href="#place-${id}">${esc(label ?? id)}</a>`;

export function rich(text: string): string {
  return text.replace(LINK, (_, kind: string | undefined, id: string, label?: string) => {
    if (kind === "arc") return machineLink(id, label);
    return kind === "place" ? placeLink(id, label) : link(id);
  });
}

/** Ten sam tekst bez linków. */
export const plain = (text: string): string => text.replace(LINK, (_, _kind, id: string, label?: string) => label ?? id);
