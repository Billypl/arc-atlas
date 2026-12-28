/*
 * Zaznaczanie na mapie. Przypięty przedmiot (klik albo dotknięcie) ma bursztynowy łańcuch, który zostaje, i kartę
 * z „Otwórz”. Wskazany myszą ma łańcuch bursztynowy, gdy nic nie jest przypięte, a inaczej drugi, atramentowy, na
 * wierzchu tego przypiętego.
 */
import { reach } from "../../../game/graph-walk";
import { esc } from "../../../shared/dom";
import { V } from "../../../shared/view";
import { cardHead, chainText, closeButton, currentNote, hideCard, openButton, showCard } from "../item-card";
import type { Marked } from "./labels";
import type { MapLayout } from "./layout";

const MARKS = ["hl", "hv", "pin", "hvo"];

export class Selection {
  private pin: string | null;
  private pointed: string | null = null;
  private readonly lines: SVGPathElement[];

  constructor(
    private readonly svg: SVGSVGElement,
    private readonly layout: MapLayout,
    private readonly dots: Map<string, SVGGElement>,
    /** napisy i kolejność kropek po zmianie zaznaczenia */
    private readonly changed: () => void,
  ) {
    this.pin = V.cur;
    this.lines = [...svg.querySelectorAll<SVGPathElement>(".me")];
  }

  /** Otwarty przedmiot bywa poza mapą (nie ma przepisu albo ukrywają go filtry). */
  marked(): Marked {
    const isOnMap = this.pin !== null && this.layout.nodes.has(this.pin);
    return { pinned: isOnMap ? this.pin : null, pointed: this.pointed };
  }

  /** null: odpina. */
  setPin(name: string | null): void {
    this.pin = name;
    this.paint();
  }

  private point(name: string | null): void {
    if (name === this.pointed) return;
    this.pointed = name;
    this.paint();
  }

  /** Jeden nasłuch na całą mapę, a nie na każdą kropkę: działa też po przeciąganiu i przechwyceniu wskaźnika. */
  bind(): void {
    this.svg.addEventListener("pointermove", ({ pointerType, buttons, target }) => {
      if (pointerType !== "mouse" || buttons) return;
      this.point((target as Element).closest<SVGGElement>(".mn")?.dataset.id ?? null);
    });
    this.svg.addEventListener("pointerleave", () => this.point(null));
    this.svg.addEventListener("keydown", ({ key }) => {
      if (key === "Escape" && this.pin) this.setPin(null);
    });
  }

  paint(): void {
    const { svg, dots } = this;
    const { pinned, pointed } = this.marked();
    const main = pinned || pointed;
    const second = pinned && pointed !== pinned ? pointed : null;
    svg.querySelectorAll(".hl,.hv,.pin,.hvo").forEach(part => part.classList.remove(...MARKS));
    svg.classList.toggle("dim", main !== null);
    if (!main) {
      hideCard();
      return;
    }
    this.markChain(main, "hl");
    if (pinned) dots.get(pinned)!.classList.add("pin");
    if (second) {
      this.markChain(second, "hv");
      dots.get(second)!.classList.add("hvo");
    }
    this.showInfo(main, second);
    this.changed();
  }

  /** Łańcuch przedmiotu; z recyklingu tylko to, co łączy się wprost z nim. */
  private markChain(name: string, mark: "hl" | "hv"): void {
    const before = reach(name, this.layout.chain.before);
    const after = reach(name, this.layout.chain.after);
    for (const own of [...before, ...after]) this.dots.get(own)!.classList.add(mark);
    for (const line of this.lines) {
      const { a, b } = line.dataset as { a: string; b: string };
      const isInChain = (before.has(a) && before.has(b)) || (after.has(a) && after.has(b));
      const isOwnRecycling = line.classList.contains("recycling") && (a === name || b === name);
      if (isInChain || isOwnRecycling) line.classList.add(mark);
    }
  }

  private chainOf(name: string): string {
    const { before, after } = this.layout.chain;
    return chainText(reach(name, before).size - 1, reach(name, after).size - 1);
  }

  /** second: przedmiot wskazany przy przypiętym innym. */
  private showInfo(name: string, second: string | null): void {
    const html = cardHead(name, this.chainOf(name))
      + (name === V.cur ? currentNote() : "")
      + openButton(name)
      + (second ? `<div class="mi-h"><b>${esc(second)}</b>: ${this.chainOf(second)}</div>` : "")
      + (this.pin ? closeButton() : "");
    showCard(name, html, () => {
      this.setPin(null);
      this.svg.focus();
    });
  }
}
