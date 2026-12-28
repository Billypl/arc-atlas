// Teksty z wiki („Sources”, zadania): znane początki po polsku, a [[linki]] prowadzą do Atlasu, gdy znamy cel, inaczej do wiki.
import { slug } from "../../game/names";
import type { SrcNode } from "../../game/types";
import { esc } from "../../shared/dom";
import { link, wikiUrl } from "../../shared/links";
import { idx } from "../../shared/view";
import { t } from "./texts";

const PHRASES = [
  [/^Scavenging$/i, "wiki.scavenging"],
  [/^Harvesting$/i, "wiki.harvesting"],
  [/^Sold by /i, "wiki.soldBy"],
] as const;

const LINK = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g;

const pageLink = (href: string, label: string): string => `<a class="wl" href="${href}">${esc(label)}</a>`;

/** Przedmiot, maszyna, miejsce albo (pojemniki, handlarze, mapy) strona wiki. */
function linkTo(target: string, label: string): string {
  const key = slug(target);
  const machine = idx.ARCSLUG.get(key);
  const place = idx.PLACESLUG.get(key);
  if (idx.SLUG.get(key) === target) return link(target);
  if (machine) return pageLink(`#arc-${machine}`, label);
  if (place) return pageLink(`#place-${place}`, label);
  return `<a class="wl" href="${wikiUrl(target)}" target="_blank" rel="noopener">${esc(label)}</a>`;
}

export function wikiText(text: string): string {
  const said = PHRASES.reduce((known, [pattern, key]) => known.replace(pattern, t(key)), text);
  // wiki nie zawsze linkuje miejsce: „Fallen Emperor” bywa zwykłym tekstem
  const place = idx.PLACESLUG.get(slug(said));
  if (place && !said.includes("[[")) return pageLink(`#place-${place}`, said);
  let html = "";
  let end = 0;
  for (const match of said.matchAll(LINK)) {
    const [whole, target, label] = match;
    html += esc(said.slice(end, match.index)) + linkTo(target.trim(), (label || target).trim());
    end = match.index + whole.length;
  }
  return html + esc(said.slice(end));
}

/** Zagnieżdżona lista z wiki jako drzewo. */
export const wikiTree = (nodes: SrcNode[]): string =>
  `<ul>${nodes.map(([text, kids]) => `<li>${wikiText(text)}${kids.length ? wikiTree(kids) : ""}</li>`).join("")}</ul>`;

/** To samo w jednej linii: „Scavenging · ARC: Bastion, Leaper…”. */
export function wikiLine([text, kids]: SrcNode): string {
  if (!kids.length) return wikiText(text);
  const inner = kids.map(([kid, grandkids]) => {
    const names = grandkids.map(([name]) => wikiText(name)).join(", ");
    return wikiText(kid) + (names ? `: ${names}` : "");
  });
  return `<span class="m">${wikiText(text)} ·</span> ${inner.join("; ")}`;
}
