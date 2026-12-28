// Układ miejsca w rajdzie: warianty (trasa, labirynt), kolejność pokoi i liczba części przy wybranym układzie.
import type { PlaceModel, RouteRules } from "./place-types";

/** Wybrane warianty: rodzaj → klucz ("route" → "route:1A"). */
export type Picked = Record<string, string>;

/** Wspólny początek każdej trasy. */
export const START_ROOMS = ["corridor", "piston", "shaft"];

/** Rodzaje wariantów w kolejności z pliku: [["route", ["route:1A", …]], …]. */
export function slots({ vars = [] }: PlaceModel): [kind: string, keys: string[]][] {
  const kinds = new Map<string, string[]>();
  for (const { k } of vars) {
    const [kind] = k.split(":");
    kinds.set(kind, [...kinds.get(kind) || [], k]);
  }
  return [...kinds];
}

/** Zasady wybranej trasy (labirynty, osłony, kolejność sal); bez wyboru pierwszej. */
export function ruleOf(model: PlaceModel, picked: Picked): RouteRules | undefined {
  const routes = slots(model).find(([kind]) => kind === "route")?.[1] || [];
  const key = routes.includes(picked.route) ? picked.route : routes[0];
  return model.routes?.[key];
}

/** Warianty rodzaju dostępne przy wybranej trasie: sala z celami (1A, 2B) nie ma labiryntu, 2A losuje tylko 2 i 3. */
export function allowedKeys(model: PlaceModel, kind: string, keys: string[], picked: Picked): string[] {
  return kind === "maze" ? ruleOf(model, picked)?.mazes ?? keys : keys;
}

/** Numery wybranych wariantów (od 1, jak klucze `by`); bez wyboru pierwszy dostępny z rodzaju. */
export function chosen(model: PlaceModel, picked: Picked): number[] {
  const wanted = Object.values(picked);
  const available = slots(model)
    .map(([kind, keys]) => allowedKeys(model, kind, keys, picked))
    .filter(keys => keys.length > 0);
  return available.map(keys => {
    const key = keys.find(candidate => wanted.includes(candidate)) ?? keys[0];
    return model.vars!.findIndex(({ k }) => k === key) + 1;
  });
}

/** Klucze wybranych wariantów, trasa pierwsza. */
export const chosenKeys = (model: PlaceModel, picked: Picked): string[] =>
  chosen(model, picked).map(number => model.vars![number - 1].k);

export const routeKey = (model: PlaceModel, picked: Picked): string => chosenKeys(model, picked)[0];

export interface RoomOrder {
  on: number[];
  /** pokoje, do których ta trasa nie wpuszcza */
  off: number[];
}

/** Pokoje po kolei: wspólny początek, środek trasy, ostatnia sala. */
export function roomOrder(model: PlaceModel, picked: Picked): RoomOrder {
  const all = model.rooms!.map((_, index) => index);
  const rule = ruleOf(model, picked);
  if (!rule) return { on: all, off: [] };
  const on = [...START_ROOMS, ...rule.path, "final"].map(key => model.rooms!.findIndex(({ k }) => k === key));
  return { on, off: all.filter(index => !on.includes(index)) };
}

/** Sztuki części przy wariantach `on`; 0: części teraz nie ma na modelu. */
export function countOf(model: PlaceModel, part: number, on: number[]): number {
  const { n, by } = model.parts[part];
  const hasPart = ({ groups }: { groups: [part: number, ...rest: unknown[]][] }): boolean =>
    groups.some(([index]) => index === part);
  const isThere = hasPart(model.model) || on.some(number => hasPart(model.vars![number - 1]));
  if (!isThere) return 0;
  const extra = on.reduce((sum, number) => sum + (by?.[number]?.n ?? 0), 0);
  return Math.max(n + extra, 1);
}

/** Części do wyróżnienia. Wnętrze to widok „Bez kadłuba”, a ostatnia sala jest na liście pomieszczeń, więc tu ich nie ma. */
export function marks({ parts, rooms }: PlaceModel): number[] {
  const isMark = (k: string, index: number): boolean => index > 0 && k !== "inside" && !(rooms && k === "final");
  return parts.flatMap(({ k }, index) => isMark(k, index) ? [index] : []);
}
