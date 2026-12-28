/*
 * Przesuwanie i przybliżanie rysunku (graf przedmiotu i mapa przepisów).
 * Mysz: kółko przybliża w punkcie kursora, przeciąganie przesuwa. Dotyk: przeciąganie i szczypanie.
 * Klawiatura (fokus na SVG): strzałki przesuwają, + / − przybliżają, 0 dopasowuje całość.
 */
import { $ } from "../dom";
import { bindPointers } from "./pointers";
import { View, type BBox, type Transform } from "./transform";

export type { BBox };

export interface PanZoom {
  T: Transform;
  fit(): void;
  zoomAt(factor: number, cx: number, cy: number): void;
  dragging(): boolean;
  center(x: number, y: number, scale: number): void;
  show(box: BBox, minScale: number): void;
}

interface PanZoomOpts {
  /** Klik albo dotknięcie bez przesunięcia: element pod palcem pasujący do `sel` albo null, gdy tło. */
  onTap?: (el: HTMLElement | SVGElement | null) => void;
  onZoom?: (scale: number) => void;
  maxK?: number;
  sel?: string;
  /** widok startowy: ten prostokąt, ale nie mniejszy niż legibleK (napisy zostają czytelne) */
  start?: BBox;
  legibleK?: number;
}

/** Przesunięcie jednym naciśnięciem strzałki, w pikselach. */
const PAN = 60;
/** Przybliżenie jednym naciśnięciem. */
const STEP = 1.3;
const ARROWS: Record<string, [dx: number, dy: number]> = {
  ArrowLeft: [PAN, 0],
  ArrowRight: [-PAN, 0],
  ArrowUp: [0, PAN],
  ArrowDown: [0, -PAN],
};

function bindWheel(svg: SVGSVGElement, view: View): void {
  svg.addEventListener("wheel", event => {
    event.preventDefault();
    const { left, top } = svg.getBoundingClientRect();
    view.zoomAt(Math.exp(-event.deltaY * .0015), event.clientX - left, event.clientY - top);
  }, { passive: false });
}

function bindKeys(svg: SVGSVGElement, view: View, fit: () => void): void {
  const actions: Record<string, () => void> = {
    "+": () => view.zoomMiddle(STEP),
    "=": () => view.zoomMiddle(STEP),
    "-": () => view.zoomMiddle(1 / STEP),
    _: () => view.zoomMiddle(1 / STEP),
    0: fit,
  };
  for (const [key, [dx, dy]] of Object.entries(ARROWS)) actions[key] = () => view.moveBy(dx, dy);
  svg.addEventListener("keydown", event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const action = actions[event.key];
    if (!action) return;
    action();
    event.preventDefault();
  });
}

function bindButtons(view: View, fit: () => void): void {
  $("#gzi").onclick = () => view.zoomMiddle(STEP);
  $("#gzo").onclick = () => view.zoomMiddle(1 / STEP);
  $("#gfit").onclick = fit;
}

export function panZoom(svg: SVGSVGElement, content: SVGGElement, whole: BBox, options: PanZoomOpts = {}): PanZoom {
  const { onTap, onZoom, maxK = 3, sel = ".n", start, legibleK = .8 } = options;
  const view = new View(svg, content, maxK, onZoom);
  const fit = (): void => view.fit(whole);
  if (start) view.show(start, legibleK);
  else fit();

  bindWheel(svg, view);
  bindButtons(view, fit);
  bindKeys(svg, view, fit);
  const dragging = bindPointers(svg, view, event => {
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    onTap?.(hit?.closest<HTMLElement | SVGElement>(sel) ?? null);
  });

  return {
    T: view.T,
    fit,
    dragging,
    zoomAt: (factor, cx, cy) => view.zoomAt(factor, cx, cy),
    center: (x, y, scale) => view.center(x, y, scale),
    show: (box, minScale) => view.show(box, minScale),
  };
}
