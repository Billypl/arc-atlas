/*
 * Napisy mapy bez nakładania się. Po każdym przybliżeniu, przesunięciu i zmianie zaznaczenia (raz na klatkę) napisy
 * stają po kolei według ważności: przypięty i wskazany, potem ich łańcuch, potem przedmioty z największą liczbą
 * połączeń. Napis, który nachodziłby na już postawiony, na przyciski powiększenia albo kartę, albo wychodziłby poza
 * mapę, jest ukryty: widać go po wskazaniu albo zaznaczeniu przedmiotu.
 */
import type { Transform } from "../../../shared/pan-zoom/transform";
import type { MapLayout, MapNode } from "./layout";

type Rect = [left: number, top: number, right: number, bottom: number];

export interface Marked {
  /** przypięty przedmiot, jeśli jest na mapie */
  pinned: string | null;
  /** wskazany myszą */
  pointed: string | null;
}

/** Poniżej tej skali napisy mają tylko przedmioty z największą liczbą połączeń. */
const FAR_K = 0.6;
/** Odstęp napisów od przycisków i karty. */
const MARGIN = 6;

const overlaps = (a: Rect, b: Rect): boolean => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

/** Szerokości napisów, zapamiętane; pogrubiony jest tylko przypięty. */
class TextWidths {
  private readonly known = new Map<string, number>();
  private readonly context = document.createElement("canvas").getContext("2d");

  of(text: string, isBold: boolean): number {
    const key = (isBold ? "b" : "") + text;
    const known = this.known.get(key);
    if (known !== undefined) return known;
    const width = this.measure(text, isBold);
    this.known.set(key, width);
    return width;
  }

  private measure(text: string, isBold: boolean): number {
    if (!this.context) return text.length * 7;
    this.context.font = `${isBold ? "800 14px" : "600 12px"} Archivo, system-ui, sans-serif`;
    return this.context.measureText(text).width;
  }
}

export class Labels {
  private readonly widths = new TextWidths();
  private readonly byLinks: MapNode[];
  private shown = new Set<string>();
  private frame = 0;

  constructor(
    private readonly svg: SVGSVGElement,
    private readonly layout: MapLayout,
    private readonly dots: Map<string, SVGGElement>,
    private readonly marked: () => Marked,
    /** bieżące przesunięcie; mapa ustawia je dopiero po pierwszym zaplanowaniu napisów */
    private readonly transform: () => Transform,
  ) {
    this.byLinks = [...layout.nodes.values()].sort((a, b) => b.links - a.links || a.name.localeCompare(b.name));
  }

  /** Planuje ułożenie na najbliższą klatkę. */
  refresh(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.svg.isConnected) this.arrange();
    });
  }

  /** Na wierzch, nad pozostałe kropki i napisy. */
  raise(name: string | null): void {
    const dot = name && this.dots.get(name);
    if (dot) dot.parentNode!.appendChild(dot);
  }

  private arrange(): void {
    const { pinned, pointed } = this.marked();
    const next = new Set<string>();
    const taken = this.controls();
    const place = (node: MapNode, isForced: boolean): void => {
      if (next.has(node.name)) return;
      const label = this.labelRect(node, node.name === pinned);
      if (!isForced && !this.fits(label, taken)) return;
      taken.push(label);
      next.add(node.name);
    };
    for (const name of [pinned, pointed]) {
      const node = name && this.layout.nodes.get(name);
      if (node) place(node, true);
    }
    for (const node of this.candidates()) place(node, false);
    this.show(next);
    this.raise(pointed);
    this.raise(pinned);
  }

  /** Przyciski powiększenia i karta: tam napisy nie wchodzą. */
  private controls(): Rect[] {
    const { left, top } = this.svg.getBoundingClientRect();
    const covers = this.svg.parentElement!.querySelectorAll<HTMLElement>(".gtools, .minfo:not([hidden])");
    return [...covers].map(cover => {
      const rect = cover.getBoundingClientRect();
      return [rect.left - left - MARGIN, rect.top - top - MARGIN, rect.right - left + MARGIN, rect.bottom - top + MARGIN];
    });
  }

  /** Kropka z napisem na ekranie. */
  private labelRect({ name, x, y, r }: MapNode, isBold: boolean): Rect {
    const { x: dx, y: dy, k } = this.transform();
    const center = dx + x * k;
    const baseline = dy + y * k + 4 * k;
    const right = center + (r + 4) * k + this.widths.of(name, isBold) + 3;
    return [center - r * k - 2, baseline - (isBold ? 13 : 11), right, baseline + 4];
  }

  private fits(label: Rect, taken: Rect[]): boolean {
    const { clientWidth, clientHeight } = this.svg;
    const isInside = label[0] >= 0 && label[1] >= 0 && label[2] <= clientWidth && label[3] <= clientHeight;
    return isInside && !taken.some(other => overlaps(label, other));
  }

  /** Kto może dostać napis, od najważniejszych: zaznaczony łańcuch zawsze, z daleka tylko największe. */
  private candidates(): MapNode[] {
    if (this.svg.classList.contains("dim")) {
      return this.byLinks.filter(({ name }) => {
        const { classList } = this.dots.get(name)!;
        return classList.contains("hl") || classList.contains("hv");
      });
    }
    if (this.transform().k >= FAR_K) return this.byLinks;
    return this.byLinks.filter(({ name }) => this.layout.big.has(name));
  }

  private show(next: Set<string>): void {
    for (const name of this.shown) {
      if (!next.has(name)) this.dots.get(name)?.classList.remove("lab");
    }
    for (const name of next) {
      if (this.shown.has(name)) continue;
      this.dots.get(name)!.classList.add("lab");
      this.raise(name);
    }
    this.shown = next;
  }
}
