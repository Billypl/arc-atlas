// Mysz, dotyk i klawiatura na podglądzie modelu.

/** Co podgląd robi z gestami. */
export interface InputTarget {
  /** kamera stoi w pokoju */
  readonly isInside: boolean;
  /** wskazane miejsce; null: kursor poza modelem */
  hoverAt(event: PointerEvent | null): void;
  clickAt(event: PointerEvent): void;
  doubleClickAt(event: MouseEvent): void;
  lookAround(dx: number, dy: number): void;
  /** krok kółkiem: od -1 (do przodu) do 1 */
  wheelStep(amount: number): void;
  orbit(turn: number, zoom: number): void;
  /** false: ten klawisz nic nie robi */
  walkKey(code: string): boolean;
  releaseKey(code: string): void;
  releaseKeys(): void;
  leave(): void;
}

type Point = [x: number, y: number];

/** Dłuższe przesunięcie to obrót, a nie klik. */
const CLICK_SLOP = 5;
/** Kółko, które podaje linie zamiast pikseli. */
const LINE_HEIGHT = 33;
const TURNS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 };
const ZOOMS: Record<string, number> = { "+": .85, "=": .85, "-": 1 / .85 };

const pointOf = (event: PointerEvent): Point => [event.clientX, event.clientY];

function bindPointer(canvas: HTMLCanvasElement, target: InputTarget): void {
  let pressedAt: Point | null = null;
  /** ostatni punkt przeciągania od środka */
  let draggedTo: Point | null = null;
  /** najnowszy ruch kursora, sprawdzany raz na klatkę */
  let hover: PointerEvent | null = null;

  const checkHover = (): void => {
    const event = hover;
    hover = null;
    if (event) target.hoverAt(event);
  };

  canvas.addEventListener("pointerdown", event => {
    pressedAt = pointOf(event);
    if (!target.isInside || !event.isPrimary) return;
    draggedTo = pressedAt;
    canvas.setPointerCapture(event.pointerId);
    canvas.focus({ preventScroll: true });
  });
  canvas.addEventListener("pointermove", event => {
    if (draggedTo && target.isInside && event.isPrimary) {
      const [x, y] = draggedTo;
      target.lookAround(event.clientX - x, event.clientY - y);
      draggedTo = pointOf(event);
      return;
    }
    if (event.buttons || event.pointerType === "touch") return;
    if (!hover) requestAnimationFrame(checkHover);
    hover = event;
  });
  canvas.addEventListener("pointerleave", () => {
    hover = null;
    target.hoverAt(null);
  });
  canvas.addEventListener("pointercancel", () => {
    pressedAt = null;
    draggedTo = null;
  });
  canvas.addEventListener("pointerup", event => {
    draggedTo = null;
    if (pressedAt && event.button === 0) {
      const [x, y] = pressedAt;
      if (Math.hypot(event.clientX - x, event.clientY - y) < CLICK_SLOP) target.clickAt(event);
    }
    pressedAt = null;
  });
  canvas.addEventListener("dblclick", event => target.doubleClickAt(event));
}

function bindWheel(canvas: HTMLCanvasElement, target: InputTarget): void {
  canvas.addEventListener("wheel", event => {
    if (!target.isInside) return;
    event.preventDefault();
    // touchpad śle dużo małych zdarzeń, więc liczy się długość ruchu
    const pixels = event.deltaY * (event.deltaMode ? LINE_HEIGHT : 1);
    target.wheelStep(Math.max(-1, Math.min(1, pixels / 100)));
  }, { passive: false });
}

function pressInside(event: KeyboardEvent, target: InputTarget): void {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.code === "Escape") target.leave();
  else if (target.walkKey(event.code)) event.preventDefault();
}

function pressOutside(event: KeyboardEvent, target: InputTarget): void {
  const turn = TURNS[event.key] ?? 0;
  const zoom = ZOOMS[event.key] ?? 1;
  if (!turn && zoom === 1) return;
  event.preventDefault();
  target.orbit(turn, zoom);
}

function bindKeyboard(canvas: HTMLCanvasElement, target: InputTarget): void {
  canvas.addEventListener("keydown", event => {
    if (target.isInside) pressInside(event, target);
    else pressOutside(event, target);
  });
  canvas.addEventListener("keyup", event => target.releaseKey(event.code));
  canvas.addEventListener("blur", () => target.releaseKeys());
}

export function bindInput(canvas: HTMLCanvasElement, target: InputTarget): void {
  bindPointer(canvas, target);
  bindWheel(canvas, target);
  bindKeyboard(canvas, target);
}
