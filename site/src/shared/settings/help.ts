// Rozwijane „Jak to działa?” pod krótkim opisem sekcji (arc-help-open: klucze otwartych). Przy pierwszej wizycie
// zamknięte, bo jednolinijkowy opis nad nimi wystarcza; otwarte przez gracza zostaje otwarte. Dawny klucz
// arc-help (lista zamkniętych, domyślnie otwarte) jest pomijany: wszyscy zaczynają od zamkniętych.
import { store } from "./store";

const KEY = "arc-help-open";
const opened = new Set<string>(store.get<string[]>(KEY, []));

export const helpOpen = (key: string): boolean => opened.has(key);
export function setHelpOpen(key: string, open: boolean): void {
  if (open) opened.add(key);
  else opened.delete(key);
  store.set(KEY, [...opened]);
}
