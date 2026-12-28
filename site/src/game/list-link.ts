// Link do listy kalkulatora (#calc=...).
// Format: #calc=anvil-i:2,bandage;keep=wires;have=metal-parts:5,fabric:10 (slugi nazw, „:ile” gdy więcej niż 1).
// Bez gwiazdek i tyld, bo komunikatory (Discord) robią z nich formatowanie.
import type { Index } from "./data-index";
import { calcAdd, type CalcState } from "./list";
import { slug } from "./names";
import type { Qty } from "./types";

const encodePair = ([name, qty]: Qty): string => slug(name) + (qty > 1 ? `:${qty}` : "");

export function calcEncode({ list, keep, have }: CalcState): string {
  const owned = Object.entries(have);
  const parts = [list.map(encodePair).join(",")];
  if (keep.length) parts.push(`keep=${keep.map(slug).join(",")}`);
  if (owned.length) parts.push(`have=${owned.map(encodePair).join(",")}`);
  return parts.join(";");
}

/** „keep=a,b” -> ["keep", "a,b"]; wpis bez nazwy pomijamy. */
function sectionsOf(texts: string[]): Record<string, string> {
  const named = texts.map(text => [text, text.indexOf("=")] as const).filter(([, at]) => at > 0);
  return Object.fromEntries(named.map(([text, at]) => [text.slice(0, at), text.slice(at + 1)]));
}

// Zwraca { calc, bad }: bad = ile pozycji z linku nie ma w danych (np. stary link po zmianie nazwy na wiki).
export function calcDecode(idx: Pick<Index, "SLUG">, code: string): { calc: CalcState; bad: number } {
  let bad = 0;
  const decode = (text = ""): Qty[] => {
    const pairs = text.split(",").filter(Boolean).map(pair => pair.split(":"));
    const known = pairs.filter(([id]) => idx.SLUG.has(id));
    bad += pairs.length - known.length;
    return known.map(([id, qty]) => [idx.SLUG.get(id)!, Math.max(1, Math.round(+qty || 1))]);
  };
  const [list, ...rest] = code.split(";");
  const sections = sectionsOf(rest);
  const keep = [...new Set(decode(sections.keep).map(([name]) => name))];
  const calc: CalcState = { list: [], keep, have: Object.fromEntries(decode(sections.have)) };
  for (const [name, qty] of decode(list)) calcAdd(calc, name, qty);
  return { calc, bad };
}

export const sameCalc = (a: CalcState, b: CalcState): boolean => calcEncode(a) === calcEncode(b);
