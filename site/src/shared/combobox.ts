/*
 * Pole z podpowiedziami (combobox: rola i aria-activedescendant na polu, listbox pod nim). Strzałki wybierają pozycję,
 * Enter i klik ją zatwierdzają, Esc zamyka listę, tak samo wyjście fokusem poza pole i listę.
 */
import { esc } from "./dom";

export interface Suggestion {
  /** co dostaje `pick` */
  key: string;
  html: string;
  className?: string;
}

export interface Suggestions {
  rows: Suggestion[];
  /** wiersz nad pozycjami, którego nie da się wybrać: że nic nie pasuje; bez niego pusta lista się nie otwiera */
  none?: string;
}

export interface ComboboxOptions {
  input: HTMLInputElement;
  list: HTMLElement;
  /** początek id pozycji, różny dla każdego pola na stronie */
  prefix: string;
  /** query: przycięty i małymi literami; typed: tak, jak wpisano */
  suggest: (query: string, typed: string) => Suggestions;
  pick: (key: string, box: Combobox) => void;
  /** wejście fokusem w pole z tekstem też pokazuje podpowiedzi */
  opensOnFocus?: boolean;
  /** Esc, gdy nie ma czego wybierać */
  onEscape?: () => void;
}

export class Combobox {
  private rows: Suggestion[] = [];
  private active = 0;
  private readonly options: ComboboxOptions;

  constructor(options: ComboboxOptions) {
    this.options = options;
    const { input, list, opensOnFocus } = options;
    const box = input.closest(".search")!;
    input.addEventListener("input", () => this.show());
    if (opensOnFocus) input.addEventListener("focus", () => this.show());
    input.addEventListener("keydown", event => this.onKey(event));
    list.addEventListener("mousedown", event => this.onPress(event));
    box.addEventListener("focusout", event => {
      if (!box.contains((event as FocusEvent).relatedTarget as Node | null)) this.close();
    });
  }

  /** Podpowiedzi do tego, co jest teraz w polu. */
  show(): void {
    const { input, list, prefix, suggest } = this.options;
    const query = input.value.trim().toLowerCase();
    if (!query) return this.close();
    const { rows, none } = suggest(query, input.value);
    if (!rows.length && !none) return this.close();
    this.rows = rows;
    this.active = 0;
    const items = rows.map(({ key, html, className }, index) => {
      const styled = className ? ` class="${className}"` : "";
      const attributes = `id="${prefix}${index}" data-n="${esc(key)}" aria-selected="${index === 0}"`;
      return `<li role="option"${styled} ${attributes}>${html}</li>`;
    });
    list.innerHTML = (none ? `<li class="none" role="presentation">${none}</li>` : "") + items.join("");
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    this.markActive();
  }

  close(): void {
    const { input, list } = this.options;
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  private markActive(): void {
    const { input, list, prefix } = this.options;
    const items = list.querySelectorAll("li[role=option]");
    items.forEach((item, index) => item.setAttribute("aria-selected", String(index === this.active)));
    if (!items.length) return;
    input.setAttribute("aria-activedescendant", prefix + this.active);
    items[this.active].scrollIntoView({ block: "nearest" });
  }

  private onKey(event: KeyboardEvent): void {
    const canPick = !this.options.list.hidden && this.rows.length > 0;
    if (event.key === "Escape") {
      if (canPick) event.preventDefault();
      else this.options.onEscape?.();
      this.close();
      return;
    }
    if (!canPick) return;
    const steps: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };
    const step = steps[event.key];
    if (step) {
      this.active = (this.active + step + this.rows.length) % this.rows.length;
      this.markActive();
    } else if (event.key === "Enter") {
      this.options.pick(this.rows[this.active].key, this);
    } else {
      return;
    }
    event.preventDefault();
  }

  /** mousedown, a nie click: fokus zostaje w polu */
  private onPress(event: MouseEvent): void {
    const item = (event.target as Element).closest<HTMLElement>("li[data-n]");
    if (!item) return;
    event.preventDefault();
    this.options.pick(item.dataset.n!, this);
  }
}
