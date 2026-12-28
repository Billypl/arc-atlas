// Przesunięcie i skala rysunku w SVG.

export interface BBox {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Punkt SVG (x, y) jest na ekranie w (T.x + x·T.k, T.y + y·T.k). */
export interface Transform {
  x: number;
  y: number;
  k: number;
}

const MIN_SCALE = .05;
/** Małego rysunku nie powiększamy bardziej, żeby zmieścił się w widoku „na styk”. */
const MAX_FIT = 1.25;
/** Margines wokół rysunku; na górze mniej miejsca zabierają przyciski, więc środek jest 10 px niżej. */
const MARGIN = { x: 40, y: 60 };
const DOWN = 20;

export class View {
  readonly T: Transform = { x: 0, y: 0, k: 1 };

  constructor(
    private readonly svg: SVGSVGElement,
    private readonly content: SVGGElement,
    private readonly maxScale: number,
    private readonly onZoom?: (scale: number) => void,
  ) {}

  private apply(): void {
    const { x, y, k } = this.T;
    this.content.setAttribute("transform", `translate(${x} ${y}) scale(${k})`);
    this.onZoom?.(k);
  }

  private clamp(scale: number, min = MIN_SCALE): number {
    return Math.min(this.maxScale, Math.max(min, scale));
  }

  moveTo(x: number, y: number): void {
    this.T.x = x;
    this.T.y = y;
    this.apply();
  }

  moveBy(dx: number, dy: number): void {
    this.moveTo(this.T.x + dx, this.T.y + dy);
  }

  /** Przybliża tak, żeby punkt ekranu (cx, cy) został na swoim miejscu. */
  zoomAt(factor: number, cx: number, cy: number): void {
    const { T } = this;
    const scale = this.clamp(T.k * factor);
    T.x = cx - (cx - T.x) * scale / T.k;
    T.y = cy - (cy - T.y) * scale / T.k;
    T.k = scale;
    this.apply();
  }

  zoomMiddle(factor: number): void {
    this.zoomAt(factor, this.svg.clientWidth / 2, this.svg.clientHeight / 2);
  }

  /** Punkt rysunku na środku widoku. */
  center(x: number, y: number, scale: number): void {
    this.T.k = scale;
    this.moveTo(this.svg.clientWidth / 2 - x * scale, this.svg.clientHeight / 2 - y * scale);
  }

  /** Prostokąt na środku widoku w skali, w której się mieści, ale nie mniejszej niż `minScale`. */
  show(box: BBox, minScale: number): void {
    const { clientWidth, clientHeight } = this.svg;
    const fitting = Math.min(
      (clientWidth - MARGIN.x) / Math.max(1, box.x1 - box.x0),
      (clientHeight - MARGIN.y) / Math.max(1, box.y1 - box.y0),
    );
    const scale = this.clamp(Math.min(MAX_FIT, fitting), minScale);
    this.T.k = scale;
    this.moveTo(
      clientWidth / 2 - (box.x0 + box.x1) / 2 * scale,
      (clientHeight + DOWN) / 2 - (box.y0 + box.y1) / 2 * scale,
    );
  }

  fit(box: BBox): void {
    this.show(box, MIN_SCALE);
  }
}
