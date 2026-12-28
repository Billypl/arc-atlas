// Mysz i dotyk na rysunku: przeciąganie, szczypanie i dotknięcie bez przesunięcia.
import type { View } from "./transform";

type Point = [x: number, y: number];

/** Dotyk drży bardziej niż mysz: większy próg, zanim dotknięcie stanie się przesunięciem. */
const MOVE_THRESHOLD = { mouse: 4, touch: 10 };

const distance = ([ax, ay]: Point, [bx, by]: Point): number => Math.hypot(ax - bx, ay - by);

/** Zwraca pytanie, czy rysunek jest właśnie przesuwany. */
export function bindPointers(svg: SVGSVGElement, view: View, onTap: (event: PointerEvent) => void): () => boolean {
  const pointers = new Map<number, Point>();
  let drag: { x: number; y: number; startX: number; startY: number } | null = null;
  let pinch: { distance: number; scale: number } | null = null;
  let moved = false;

  const startDrag = (event: PointerEvent): void => {
    drag = { x: event.clientX, y: event.clientY, startX: view.T.x, startY: view.T.y };
    moved = false;
  };

  const pinchTo = (scaleAtStart: number, distanceAtStart: number): void => {
    const [a, b] = [...pointers.values()];
    const { left, top } = svg.getBoundingClientRect();
    const factor = scaleAtStart * distance(a, b) / distanceAtStart / view.T.k;
    view.zoomAt(factor, (a[0] + b[0]) / 2 - left, (a[1] + b[1]) / 2 - top);
    moved = true;
  };

  const dragTo = (event: PointerEvent): void => {
    if (!drag) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    const threshold = event.pointerType === "mouse" ? MOVE_THRESHOLD.mouse : MOVE_THRESHOLD.touch;
    if (Math.abs(dx) + Math.abs(dy) > threshold) {
      moved = true;
      svg.classList.add("drag");
    }
    if (moved) view.moveTo(drag.startX + dx, drag.startY + dy);
  };

  const end = (event: PointerEvent): void => {
    pointers.delete(event.pointerId);
    svg.classList.remove("drag");
    if (pointers.size < 2) pinch = null;
    if (pointers.size > 0) return;
    if (drag && !moved && event.type === "pointerup") onTap(event);
    drag = null;
  };

  svg.addEventListener("pointerdown", event => {
    svg.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, [event.clientX, event.clientY]);
    if (pointers.size === 1) startDrag(event);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { distance: distance(a, b), scale: view.T.k };
    }
  });
  svg.addEventListener("pointermove", event => {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, [event.clientX, event.clientY]);
    if (pinch && pointers.size === 2) pinchTo(pinch.scale, pinch.distance);
    else dragTo(event);
  });
  svg.addEventListener("pointerup", end);
  svg.addEventListener("pointercancel", end);

  return () => !!drag && moved;
}
