// Skróty do elementów strony i tekst bezpieczny w HTML-u.

export function $<T extends Element = HTMLElement>(selector: string): T {
  return document.querySelector(selector) as T;
}

/** Element, który może nie istnieć (przyciski zależne od stanu). */
export const $opt = <T extends Element = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);

export const all = (selector: string): NodeListOf<HTMLElement> => document.querySelectorAll<HTMLElement>(selector);

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

export const esc = (text: unknown): string => String(text).replace(/[&<>"]/g, char => ENTITIES[char]);
