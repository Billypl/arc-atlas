/* ---------- Prośby widoków do strony ---------- */
// Widok nie importuje app/: prosi o przerysowanie albo przejście tutaj, a app/ podpina się przy starcie.

import { homePath } from "./site-path";

/** Rozwinięcie drzewa zastosowań przy przerysowaniu panelu: całe, zwinięte albo jak było. */
export type PanelMode = "all" | "none" | undefined;

export interface Page {
  /** nagłówek, panel i dok */
  render(): void;
  renderPanel(mode?: PanelMode): void;
  /** ten sam adres jeszcze raz, od góry strony */
  reopen(): void;
  /** szuflady: Filtry i Moja baza */
  renderDrawers(): void;
  /** Lista się zmieniła: dok, licznik i strony, które ją pokazują */
  listChanged(): void;
}

let page: Page | null = null;

export function connectPage(connected: Page): void {
  page = connected;
}

export function render(): void {
  page?.render();
}

export function renderPanel(mode?: PanelMode): void {
  page?.renderPanel(mode);
}

export function renderDrawers(): void {
  page?.renderDrawers();
}

export function listChanged(): void {
  page?.listChanged();
}

/** Przechodzi pod adres atlasu (bez #), także ze stron mapy łupu. */
export function go(address: string): void {
  const home = homePath();
  if (home) location.href = `${home}#${address}`;
  else if (address === location.hash.slice(1)) page?.reopen();
  else location.hash = address;
}
