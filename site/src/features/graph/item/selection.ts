/*
 * Zaznaczanie na grafie przedmiotu. Klik albo dotknięcie pokazuje łańcuch przedmiotu i kartę z „Otwórz”;
 * najechanie myszą to tylko podgląd łańcucha, gdy nic nie jest zaznaczone.
 */
import type { GraphLayout } from "../../../game/graph-layout";
import { reach } from "../../../game/graph-walk";
import { ITEM } from "../../../game/item-graph";
import { desc, recipe, vis } from "../../../shared/items";
import { cardHead, chainText, closeButton, currentNote, hideCard, openButton, showCard } from "../item-card";

/** Karta liczy z danych, a nie z tego, co mieści się w grafie: składniki przepisu i wszystko, do czego trafia. */
function cardHtml(id: string, name: string): string {
  const ingredients = recipe(name)?.in.filter(([ingredient]) => vis(ingredient)) ?? [];
  const head = cardHead(name, chainText(ingredients.length, desc(name).size));
  return head + (id === ITEM ? currentNote() : openButton(name)) + closeButton();
}

export class Selection {
  private selected: string | null = null;
  private pointed: string | null = null;

  constructor(private readonly svg: SVGSVGElement, private readonly layout: GraphLayout) {}

  /** null: nic nie jest zaznaczone. */
  select(id: string | null): void {
    this.selected = id;
    this.paint();
  }

  private point(id: string | null): void {
    this.pointed = id;
    this.paint();
  }

  /** isDragging: w czasie przeciągania podgląd się nie zmienia. */
  bind(isDragging: () => boolean): void {
    for (const node of this.svg.querySelectorAll<SVGGElement>(".n")) {
      node.addEventListener("pointerenter", ({ pointerType }) => {
        if (pointerType === "mouse" && !isDragging() && !this.selected) this.point(node.dataset.id!);
      });
      node.addEventListener("pointerleave", ({ pointerType }) => {
        if (pointerType === "mouse" && this.pointed) this.point(null);
      });
    }
    this.svg.addEventListener("keydown", ({ key }) => {
      if (key === "Escape" && this.selected) this.select(null);
    });
  }

  private paint(): void {
    const main = this.selected || this.pointed;
    if (main) this.markChain(main);
    else this.clear();
    if (this.selected) this.showInfo(this.selected);
    else hideCard();
  }

  /** Przedmioty i krawędzie łańcucha; reszta grafu blednie. */
  private markChain(id: string): void {
    const { svg, layout, selected } = this;
    const before = reach(id, layout.links.before);
    const after = reach(id, layout.links.after);
    svg.classList.add("dim");
    for (const node of svg.querySelectorAll<SVGGElement>(".n")) {
      const own = node.dataset.id!;
      node.classList.toggle("hl", before.has(own) || after.has(own));
      node.classList.toggle("sel", own === selected);
    }
    for (const { index, from, to } of layout.edges) {
      const isInChain = (before.has(from) && before.has(to)) || (after.has(from) && after.has(to));
      svg.querySelectorAll(`[data-e="${index}"]`).forEach(part => part.classList.toggle("hl", isInChain));
    }
  }

  private clear(): void {
    this.svg.classList.remove("dim");
    this.svg.querySelectorAll(".hl, .sel").forEach(part => part.classList.remove("hl", "sel"));
  }

  private showInfo(id: string): void {
    const { name } = this.layout.boxes.get(id)!;
    showCard(name, cardHtml(id, name), () => {
      this.select(null);
      this.svg.focus();
    });
  }
}
