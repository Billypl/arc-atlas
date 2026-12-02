// Link do listy kalkulatora (#calc=...).
// Format: #calc=anvil-i:2,bandage;keep=wires;have=metal-parts:5,fabric:10 (slugi nazw, „:ile” gdy więcej niż 1).
// Bez gwiazdek i tyld, bo komunikatory (Discord) robią z nich formatowanie.
import type { Index } from "../data/index";
import type { Qty } from "../data/types";
import { slug } from "../data/util";
import type { CalcState } from "./calc";

export function calcEncode(c: CalcState): string {
  const pairs = (list: Qty[]) => list.map(([n, q]) => slug(n) + (q > 1 ? ":" + q : "")).join(",");
  const out = [pairs(c.list)];
  if (c.keep.length) out.push("keep=" + c.keep.map(slug).join(","));
  const h = Object.entries(c.have);
  if (h.length) out.push("have=" + pairs(h));
  return out.join(";");
}

// Zwraca { calc, bad }: bad = ile pozycji z linku nie ma w danych (np. stary link po zmianie nazwy na wiki).
export function calcDecode(idx: Pick<Index, "SLUG">, code: string): { calc: CalcState; bad: number } {
  const [list, ...rest] = code.split(";"), sec: Record<string, string> = {};
  for (const x of rest) { const i = x.indexOf("="); if (i > 0) sec[x.slice(0, i)] = x.slice(i + 1); }
  let bad = 0;
  const pairs = (t: string | undefined): Qty[] => (t || "").split(",").filter(Boolean).flatMap((x): Qty[] => {
    const [k, q] = x.split(":"), n = idx.SLUG.get(k);
    if (!n) { bad++; return []; }
    return [[n, Math.max(1, Math.round(+q || 1))]];
  });
  const calc: CalcState = { list: [], keep: [...new Set(pairs(sec.keep).map(x => x[0]))], have: Object.fromEntries(pairs(sec.have)) };
  for (const [n, q] of pairs(list)) { const row = calc.list.find(x => x[0] === n); if (row) row[1] += q; else calc.list.push([n, q]); }
  return { calc, bad };
}

export const sameCalc = (a: CalcState, b: CalcState): boolean => calcEncode(a) === calcEncode(b);
