/*
 * On a phone the sidebar is a sheet at the bottom: peek (map and search), half (the list) and full. Dragging works on its
 * header only, so the list scrolls normally and the map keeps its own gestures.
 */
import { $ } from "../../../shared/dom";
import { phone } from "../map/stage";
import { t } from "../texts";

const SIZES = ["peek", "half", "full"] as const;
type Size = (typeof SIZES)[number];

const button = (): HTMLElement => $("#sheet");
const current = (): Size => document.body.dataset.sheet as Size;

function setSize(size: Size): void {
  document.body.dataset.sheet = size;
  button().setAttribute("aria-expanded", String(size !== "peek"));
  button().setAttribute("aria-label", sheetLabel(size));
}

const sheetLabel = (size: Size): string => size === "full" ? t("sheet.less") : t("sheet.more");

/** For a new language. */
export function labelSheet(): void {
  button().setAttribute("aria-label", sheetLabel(current()));
}

/** The highest the sheet goes: just under the header (styles/layout.css). */
const fullHeight = (): number => innerHeight - $("#map").getBoundingClientRect().top - 8;

/** The size whose height is the closest. */
function nearest(height: number): Size {
  const heights: Record<Size, number> = { peek: 190, half: innerHeight * 0.5, full: fullHeight() };
  const away = (size: Size): number => Math.abs(height - heights[size]);
  return SIZES.toSorted((a, b) => away(a) - away(b))[0];
}

/* ---------- dragging ---------- */

interface Drag {
  fromY: number;
  height: number;
  isMoved: boolean;
  isOnButton: boolean;
}

/** Less than this is still a tap. */
const TAP = 6;
let drag: Drag | null = null;

function startDrag({ target, clientY }: PointerEvent): void {
  if (!phone.matches || (target as Element).closest("select, input, summary, #help")) return;
  drag = { fromY: clientY, height: $("#side").offsetHeight, isMoved: false, isOnButton: target === button() };
}

function moveDrag({ clientY, pointerId }: PointerEvent): void {
  if (!drag) return;
  const side = $("#side");
  const moved = clientY - drag.fromY;
  if (!drag.isMoved && Math.abs(moved) > TAP) {
    drag.isMoved = true;
    side.setPointerCapture(pointerId);
  }
  if (!drag.isMoved) return;
  side.style.transition = "none";
  side.style.height = `${Math.max(80, Math.min(fullHeight(), drag.height - moved))}px`;
}

function endDrag(): void {
  const ended = drag;
  drag = null;
  if (!ended?.isMoved) return;
  const side = $("#side");
  const size = nearest(side.offsetHeight);
  side.style.transition = "";
  side.style.height = "";
  setSize(size);
  // the button's own click after a drag is swallowed
  const swallow = (event: Event): void => event.stopImmediatePropagation();
  if (ended.isOnButton) button().addEventListener("click", swallow, { once: true, capture: true });
}

/* ---------- start ---------- */

/** Keeps the zoom and level buttons above whatever covers the bottom of the map. */
function liftControls(): void {
  const covered = phone.matches ? Math.max($("#side").offsetHeight, $("#info").offsetHeight) : 0;
  document.documentElement.style.setProperty("--bottom-ui", `${covered}px`);
}

export function bindSheet(): void {
  const side = $("#side");
  setSize("peek");
  button().addEventListener("click", () => {
    const size = current();
    setSize(size === "full" ? "peek" : SIZES[SIZES.indexOf(size) + 1]);
  });
  $("#find").addEventListener("focus", () => {
    if (phone.matches && current() === "peek") setSize("half");
  });
  $("#side header").addEventListener("pointerdown", startDrag);
  side.addEventListener("pointermove", moveDrag);
  side.addEventListener("pointerup", endDrag);
  side.addEventListener("pointercancel", endDrag);
  const observer = new ResizeObserver(liftControls);
  observer.observe(side);
  observer.observe($("#info"));
  phone.addEventListener("change", liftControls);
}
