/*
 * Co pasuje do wpisanego tekstu: przedmioty, amplifikacje i badania, maszyny, miejsca, działy i rodzaje przedmiotów.
 * Klucz trafienia to nazwa przedmiotu albo rodzaj i cel po dwukropku („amp:Drum Mag”, „arc:bastion”, „go:map”).
 */
import { itemTypes } from "../../../game/item-types";
import { INSIDE_WORD, bestScore, score, wholeWordScore } from "../../../game/name-score";
import { slug } from "../../../game/names";
import { getLang } from "../../../shared/i18n";
import { shown } from "../../../shared/items";
import { typeHash } from "../../../shared/links";
import { idx } from "../../../shared/view";
import { SECTIONS, sectionTitle } from "../sections";
import { t, tn } from "../texts";

export interface Hit {
  label: string;
  key: string;
  /** podpis; null przy przedmiotach, bo te mają swój rodzaj */
  kind: string | null;
  points: number;
}

const SHOWN = 14;

/** Maszyny i miejsca: nazwa w języku strony, ale angielska też trafia (tak mówi się o nich na wiki i w poradnikach). */
const namesOf = (name: { en: string; pl: string }): string[] => [name[getLang()], name.en];

function itemHits(query: string): { hits: Hit[]; hiddenCount: number } {
  const matching = idx.NAMES.map(name => ({ name, points: score(name, query) })).filter(({ points }) => points >= 0);
  const visible = matching.filter(({ name }) => shown(name));
  const hits = visible.map(({ name, points }): Hit => ({ label: name, key: name, kind: null, points }));
  return { hits, hiddenCount: matching.length - visible.length };
}

/** Badania prowadzą do amplifikacji, którą odblokowują; wpisy „→…” to te same badania pod nazwą amplifikacji. */
function ampHits(query: string): Hit[] {
  const amps = [...idx.AMPS.keys()].map(amp => ({ label: amp, amp, kind: t("search.kind.amp") }));
  const research = [...idx.resBy].filter(([project, [first]]) => !project.startsWith("→") && first.unlocks)
    .map(([project, [{ unlocks }]]) => ({ label: project, amp: unlocks, kind: t("search.kind.research", { amp: unlocks }) }));
  const hits = [...amps, ...research].map(({ label, amp, kind }): Hit =>
    ({ label, key: `amp:${amp}`, kind, points: score(label, query) }));
  return hits.filter(({ points }) => points >= 0);
}

/** Całe słowo z nazwy maszyny albo miejsca („emperor”) jest wyżej niż przedmioty, które się tak tylko zaczynają. */
function machineHits(query: string): Hit[] {
  return (idx.D.arcs || []).flatMap(({ id, name }): Hit[] => {
    const names = namesOf(name);
    const best = bestScore(names, query);
    if (best === null) return [];
    const points = wholeWordScore(names, query, .6) ?? best;
    return [{ label: name[getLang()], key: `arc:${id}`, kind: t("search.kind.arc"), points }];
  });
}

function placeHits(query: string): Hit[] {
  return (idx.D.places || []).flatMap(({ id, name, alias }): Hit[] => {
    const names = namesOf(name);
    const best = bestScore([...names, ...alias], query);
    if (best === null) return [];
    const points = wholeWordScore(names, query, .5) ?? wholeWordScore(alias, query, .7) ?? best;
    return [{ label: name[getLang()], key: `place:${id}`, kind: t("search.kind.place"), points }];
  });
}

/** Działy: „mapa” albo „klucze” mają dokąd prowadzić. Środek słowa to za mało. */
function sectionHits(query: string): Hit[] {
  const hits = SECTIONS.map((key): Hit => {
    const label = sectionTitle(key);
    const names = [label, ...t(`search.words.${key}`).split(", ")];
    return { label, key: `go:${key}`, kind: t("search.kind.section"), points: bestScore(names, query) ?? INSIDE_WORD };
  });
  return hits.filter(({ points }) => points < INSIDE_WORD);
}

/** Inne słowa na rodzaje przedmiotów, w tekstach jako „Key=klucze, karty dostępu; Weapon=broń”. */
function typeWords(): Map<string, string[]> {
  const entries = t("search.words.types").split("; ").map(entry => entry.split("="));
  return new Map(entries.map(([type, words]) => [type, words.split(", ")]));
}

function typeHits(query: string): Hit[] {
  const words = typeWords();
  const types = itemTypes(idx).filter(([type]) => type !== "Other");
  const hits = types.map(([type, names]): Hit => ({
    label: type,
    key: `go:${typeHash(type)}`,
    kind: tn("search.kind.type", names.length),
    points: bestScore([type, ...words.get(type) ?? []], query) ?? INSIDE_WORD,
  }));
  return hits.filter(({ points }) => points < INSIDE_WORD);
}

/** hiddenCount: ile przedmiotów pasuje, ale ich kategorie są ukryte w Filtrach. */
export function findHits(query: string): { hits: Hit[]; hiddenCount: number } {
  const items = itemHits(query);
  const all = [
    ...items.hits,
    ...ampHits(query),
    ...machineHits(query),
    ...placeHits(query),
    ...sectionHits(query),
    ...typeHits(query),
  ];
  const sorted = all.sort((a, b) => a.points - b.points || a.label.localeCompare(b.label));
  return { hits: sorted.slice(0, SHOWN), hiddenCount: items.hiddenCount };
}

/** Adres trafienia, bez #. */
export function addressOf(key: string): string {
  const [, kind, id] = /^(\w+):(.*)$/.exec(key) ?? [];
  switch (kind) {
    case "go":
      return id;
    case "arc":
    case "place":
      return `${kind}-${id}`;
    case "amp":
      return `amp-${slug(id)}`;
    default:
      return slug(key);
  }
}
