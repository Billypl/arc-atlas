// Indeksy z data.json, bez dotykania strony (osobno, żeby testy mogły je zbudować bez DOM).
import type { Amp, AmpFx, ArcLoot, Data, Item, PlaceLoot, ProjectItem, QuestItem, Recipe, Recycle, RecycleType, Mod, Research, Reward, Upgrade } from "./types";
import { FREE_ST, push, slug, stParse } from "./names";

/** Wpis „co daje X w recyklingu”: z jednej sztuki `src` wypada `qty` sztuk szukanego przedmiotu. */
export interface RecycleEdge {
  src: string;
  qty: number;
  type: RecycleType;
}

export interface Index {
  D: Data;
  ITEMS: Record<string, Item>;
  /** wynik -> przepisy */
  byOut: Map<string, Recipe[]>;
  /** składnik -> przepisy, które go używają */
  byIn: Map<string, Recipe[]>;
  /** wynik recyklingu -> z czego wypada */
  recTo: Map<string, RecycleEdge[]>;
  /** przedmiot -> jego recykling / rozbiórka */
  recFrom: Map<string, Recycle[]>;
  ups: Map<string, Upgrade[]>;
  projs: Map<string, ProjectItem[]>;
  quests: Map<string, QuestItem[]>;
  /** materiał -> amplifikacje, do których jest potrzebny */
  ampUse: Map<string, Amp[]>;
  /** broń -> jej amplifikacje */
  ampOf: Map<string, Amp[]>;
  /** materiał -> badania amplifikacji */
  resUse: Map<string, Research[]>;
  /** projekt badawczy (oraz „→” + amplifikacja) -> wpisy kosztu */
  resBy: Map<string, Research[]>;
  rewards: Map<string, Reward[]>;
  /** amplifikacja -> wpisy z data.amps */
  AMPS: Map<string, Amp[]>;
  /** slug („amp-…”) -> nazwa amplifikacji */
  AMPSLUG: Map<string, string>;
  /** mod -> jego wpis z weaponMods */
  MODS: Map<string, Mod>;
  /** przedmiot -> przeciwnicy, z których wypada */
  arcsOf: Map<string, ArcLoot[]>;
  /** nazwa przeciwnika na wiki (slug, też bez „ARC ”) -> id */
  ARCSLUG: Map<string, string>;
  /** przedmiot -> miejsca, w których leży */
  placesOf: Map<string, PlaceLoot[]>;
  /** nazwa miejsca na wiki (slug, też aliasy i literówki) -> id */
  PLACESLUG: Map<string, string>;
  /** broń bez poziomu („Kettle”) -> mody, które do niej pasują */
  modsFor: Map<string, Mod[]>;
  /** broń V -> efekty jej amplifikacji */
  ampFx: Map<string, AmpFx[]>;
  /** Przedmioty bez żadnego powiązania (klucze, trinkety, przedmioty badawcze…): są tylko w wyszukiwarce. */
  LONE: Set<string>;
  NAMES: string[];
  SLUG: Map<string, string>;
  /** [[stół, maks. poziom]] */
  STATIONS: [string, number][];
  /** blueprint -> przedmioty, które odblokowuje */
  BLUEPRINTS: Map<string, string[]>;
}

export function buildIndex(data: Data): Index {
  const byOut = new Map<string, Recipe[]>(), byIn = new Map<string, Recipe[]>();
  const recTo = new Map<string, RecycleEdge[]>(), recFrom = new Map<string, Recycle[]>();
  const ups = new Map<string, Upgrade[]>(), projs = new Map<string, ProjectItem[]>(), quests = new Map<string, QuestItem[]>();
  const ampUse = new Map<string, Amp[]>(), ampOf = new Map<string, Amp[]>();
  const resUse = new Map<string, Research[]>(), resBy = new Map<string, Research[]>();
  const rewards = new Map<string, Reward[]>();
  const AMPS = new Map<string, Amp[]>(), AMPSLUG = new Map<string, string>(), SLUG = new Map<string, string>();
  for (const r of data.recipes) { push(byOut, r.out, r); for (const [n] of r.in) push(byIn, n, r); }
  for (const r of data.recycle) { push(recFrom, r.in, r); for (const [o, q] of r.out) push(recTo, o, { src: r.in, qty: q, type: r.type }); }
  for (const u of data.upgrades) push(ups, u.item, u);
  for (const p of data.projects) push(projs, p.item, p);
  for (const q of data.quests) push(quests, q.item, q);
  for (const a of data.amps || []) { push(ampUse, a.item, a); push(ampOf, a.weapon, a); }
  for (const r of data.rewards || []) push(rewards, r.item, r);
  for (const a of data.amps || []) push(AMPS, a.amp, a);
  for (const r of data.research || []) if (r.unlocks && !AMPS.has(r.unlocks)) AMPS.set(r.unlocks, []);
  for (const a of AMPS.keys()) AMPSLUG.set("amp-" + slug(a), a);
  for (const r of data.research || []) { push(resUse, r.item, r); push(resBy, r.project, r); push(resBy, "→" + r.unlocks, r); }
  const MODS = new Map<string, Mod>(), modsFor = new Map<string, Mod[]>(), ampFx = new Map<string, AmpFx[]>();
  for (const m of data.mods || []) { MODS.set(m.name, m); for (const w of m.weapons) push(modsFor, w, m); }
  for (const a of data.ampfx || []) push(ampFx, a.weapon, a);
  const all = new Set([...byOut.keys(), ...byIn.keys(), ...recFrom.keys(), ...recTo.keys(), ...ups.keys(), ...projs.keys(), ...quests.keys(), ...ampUse.keys(), ...ampOf.keys(), ...resUse.keys()]);
  const LONE = new Set(Object.keys(data.items).filter(n => !all.has(n)));
  const NAMES = [...all, ...LONE].sort((a, b) => a.localeCompare(b));
  for (const n of NAMES) SLUG.set(slug(n), n);
  const mx = new Map<string, number>();
  for (const r of data.recipes) for (const s of r.stations) { const [n, l] = stParse(s); if (l && !FREE_ST.has(n)) mx.set(n, Math.max(mx.get(n) || 0, l)); }
  for (const u of data.upgrades) { const m = mx.get(u.station); if (m !== undefined) mx.set(u.station, Math.max(m, u.level)); }
  const STATIONS = [...mx].sort((a, b) => a[0].localeCompare(b[0]));
  const bps = new Map<string, string[]>();
  for (const r of data.recipes) if (r.blueprint) push(bps, r.blueprint, r.out);
  const BLUEPRINTS = new Map([...bps].sort((a, b) => a[0].localeCompare(b[0])));
  const arcsOf = new Map<string, ArcLoot[]>(), ARCSLUG = new Map<string, string>();
  for (const a of data.arcs || []) {
    for (const n of a.loot) push(arcsOf, n, a);
    ARCSLUG.set(slug(a.name.en), a.id);
    ARCSLUG.set(slug(a.name.en.replace(/^ARC /, "")), a.id);
  }
  const placesOf = new Map<string, PlaceLoot[]>(), PLACESLUG = new Map<string, string>();
  for (const p of data.places || []) {
    for (const n of p.loot) push(placesOf, n, p);
    for (const n of [p.name.en, ...p.alias]) PLACESLUG.set(slug(n), p.id);
  }
  return { arcsOf, ARCSLUG, placesOf, PLACESLUG, D: data, ITEMS: data.items, byOut, byIn, recTo, recFrom, ups, projs, quests, ampUse, ampOf, resUse, resBy, rewards, AMPS, AMPSLUG, MODS, modsFor, ampFx, LONE, NAMES, SLUG, STATIONS, BLUEPRINTS };
}

export const typeOf = (idx: Index, n: string): string => (idx.ITEMS[n] && idx.ITEMS[n].type) || "Other";
export const rarity = (idx: Index, n: string): string => ((idx.ITEMS[n] && idx.ITEMS[n].rarity) || "none").toLowerCase();

/** Broń bez poziomu: „Kettle IV” -> „Kettle” (nazwy w weaponMods i Conflicts są bez poziomu). */
export const weaponBase = (n: string): string => n.replace(/\s+(I|II|III|IV|V)$/, "");
