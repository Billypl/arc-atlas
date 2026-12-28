/* ---------- shared pan & zoom (graph and map) ---------- */
// Mysz: kółko przybliża w punkcie kursora, przeciąganie przesuwa. Dotyk: przeciąganie i szczypanie.
// Klawiatura (fokus na SVG): strzałki przesuwają, + / − przybliżają, 0 dopasowuje całość.
// Klik / dotknięcie bez przesunięcia to onTap (element pod palcem pasujący do sel albo null, gdy tło).
import { $ } from "../shared/common";

export interface BBox { x0: number; x1: number; y0: number; y1: number }
export interface PanZoom {
  fit(): void;
  zoomAt(f: number, cx: number, cy: number): void;
  T: { x: number; y: number; k: number };
  dragging(): boolean;
  center(x: number, y: number, k: number): void;
  show(b: BBox, kMin: number): void;
}
interface PanZoomOpts {
  onTap?: (el: HTMLElement | SVGElement | null) => void;
  onZoom?: (k: number) => void;
  maxK?: number;
  sel?: string;
  /** widok startowy: ten prostokąt, ale nie mniejszy niż legibleK (napisy zostają czytelne) */
  start?: BBox;
  legibleK?: number;
}

const MIN_K = 0.05, PAN = 60, STEP = 1.3;

export function panZoom(svg: SVGSVGElement, vp: SVGGElement, bb: BBox, { onTap, onZoom, maxK = 3, sel = ".n", start, legibleK = 0.8 }: PanZoomOpts = {}): PanZoom {
  const T = { x: 0, y: 0, k: 1 };
  const apply = () => { vp.setAttribute("transform", `translate(${T.x} ${T.y}) scale(${T.k})`); if (onZoom) onZoom(T.k); };
  // Prostokąt b na środku widoku w skali, w której się mieści, ograniczonej do [kMin, 1.25] (i do maxK).
  const show = (b: BBox, kMin: number) => {
    const W = svg.clientWidth, H = svg.clientHeight;
    const fitK = Math.min((W - 40) / Math.max(1, b.x1 - b.x0), (H - 60) / Math.max(1, b.y1 - b.y0));
    T.k = Math.min(maxK, Math.max(kMin, Math.min(1.25, fitK)));
    T.x = W / 2 - (b.x0 + b.x1) / 2 * T.k; T.y = (H + 20) / 2 - (b.y0 + b.y1) / 2 * T.k; apply();
  };
  const fit = () => show(bb, MIN_K);
  const zoomAt = (f: number, cx: number, cy: number) => { const k = Math.min(maxK, Math.max(MIN_K, T.k * f)); T.x = cx - (cx - T.x) * k / T.k; T.y = cy - (cy - T.y) * k / T.k; T.k = k; apply(); };
  const mid = (f: number) => zoomAt(f, svg.clientWidth / 2, svg.clientHeight / 2);
  if (start) show(start, legibleK); else fit();
  svg.addEventListener("wheel", e => { e.preventDefault(); const r = svg.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  $("#gzi").onclick = () => mid(STEP);
  $("#gzo").onclick = () => mid(1 / STEP);
  $("#gfit").onclick = fit;
  svg.addEventListener("keydown", e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const pan: Record<string, [number, number]> = { ArrowLeft: [PAN, 0], ArrowRight: [-PAN, 0], ArrowUp: [0, PAN], ArrowDown: [0, -PAN] };
    if (pan[e.key]) { T.x += pan[e.key][0]; T.y += pan[e.key][1]; apply(); }
    else if (e.key === "+" || e.key === "=") mid(STEP);
    else if (e.key === "-" || e.key === "_") mid(1 / STEP);
    else if (e.key === "0") fit();
    else return;
    e.preventDefault();
  });
  const ptrs = new Map<number, [number, number]>();
  let drag: { x: number; y: number; tx: number; ty: number } | null = null, moved = false, pinch: { d: number; k: number } | null = null;
  svg.addEventListener("pointerdown", e => {
    svg.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 1) { drag = { x: e.clientX, y: e.clientY, tx: T.x, ty: T.y }; moved = false; }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k: T.k }; }
  });
  svg.addEventListener("pointermove", e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinch && ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], r = svg.getBoundingClientRect();
      zoomAt(pinch.k * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d / T.k, (a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top);
      moved = true; return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    // dotyk drży bardziej niż mysz: większy próg, zanim dotknięcie stanie się przesunięciem
    if (Math.abs(dx) + Math.abs(dy) > (e.pointerType === "mouse" ? 4 : 10)) { moved = true; svg.classList.add("drag"); }
    if (moved) { T.x = drag.tx + dx; T.y = drag.ty + dy; apply(); }
  });
  const end = (e: PointerEvent) => {
    ptrs.delete(e.pointerId); svg.classList.remove("drag");
    if (ptrs.size < 2) pinch = null;
    if (ptrs.size === 0) {
      if (drag && !moved && onTap && e.type === "pointerup") {
        const el = document.elementFromPoint(e.clientX, e.clientY);
        onTap(el && el.closest ? el.closest<HTMLElement | SVGElement>(sel) : null);
      }
      drag = null;
    }
  };
  svg.addEventListener("pointerup", end);
  svg.addEventListener("pointercancel", end);
  return {
    fit, zoomAt, T, show, dragging: () => !!drag && moved,
    center(x, y, k) { T.k = k; T.x = svg.clientWidth / 2 - x * k; T.y = svg.clientHeight / 2 - y * k; apply(); },
  };
}
