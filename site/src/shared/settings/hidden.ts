// Ukryte kategorie przedmiotów (arc-hidden).
import { store } from "./store";

/** Filtr „bez craftingu i recyklingu” trzyma się w tym samym zbiorze co kategorie, pod tym kluczem. */
export const LONE_KEY = "__lone";
export const hidden = new Set<string>(store.get<string[]>("arc-hidden", []));
export const saveHidden = (): void => store.set("arc-hidden", [...hidden]);
