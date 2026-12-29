// Full-screen view of a spot's renders, on the same page: wheel and pinch zoom, drag moves, Esc or Back closes.
import { el } from "../../shared/el";
import { t } from "./texts";

export interface Picture {
  label: string;
  src: string;
}

type Point = [x: number, y: number];

const MAX_ZOOM = 10;

/* ---------- where the picture is ---------- */

const image = el("img", { alt: "" });
image.setAttribute("draggable", "false");
const frame = el("div", { class: "viewer-stage" }, image);
let scale = 1;
let x = 0;
let y = 0;

const isLoaded = (): boolean => image.naturalWidth > 0;
const fitScale = (): number =>
  Math.min(frame.clientWidth / image.naturalWidth, frame.clientHeight / image.naturalHeight);

/** Smaller than the screen: centred; larger: no gap at the edges. */
const kept = (offset: number, size: number, room: number): number =>
  size <= room ? (room - size) / 2 : Math.min(0, Math.max(room - size, offset));

function place(): void {
  x = kept(x, image.naturalWidth * scale, frame.clientWidth);
  y = kept(y, image.naturalHeight * scale, frame.clientHeight);
  image.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
}

function fit(): void {
  if (!isLoaded()) return;
  scale = fitScale();
  place();
}

/** The point under the pointer stays where it is. */
function zoomAt([px, py]: Point, factor: number): void {
  if (!isLoaded()) return;
  const smallest = fitScale();
  const next = Math.min(smallest * MAX_ZOOM, Math.max(smallest, scale * factor));
  x = px - (px - x) * next / scale;
  y = py - (py - y) * next / scale;
  scale = next;
  place();
}

/* ---------- which picture ---------- */

const caption = el("b");
const switches = el("div", { class: "seg" });
let pictures: Picture[] = [];
let shown = 0;
let onChange: (index: number) => void = () => {};

/** Past the last one comes the first. */
function show(index: number): void {
  shown = (index + pictures.length) % pictures.length;
  image.src = pictures[shown].src;
  [...switches.children].forEach((button, i) => {
    button.setAttribute("aria-pressed", String(i === shown));
  });
  onChange(shown);
}

/* ---------- gestures ---------- */

const pointers = new Map<number, Point>();
const between = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const at = ({ clientX, clientY }: MouseEvent): Point => [clientX, clientY];

function onMove(event: PointerEvent): void {
  const was = pointers.get(event.pointerId);
  if (!was) return;
  const now = at(event);
  const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
  pointers.set(event.pointerId, now);
  // with two fingers each moves the picture by half
  const share = other ? 2 : 1;
  x += (now[0] - was[0]) / share;
  y += (now[1] - was[1]) / share;
  if (!other) {
    place();
    return;
  }
  const middle: Point = [(now[0] + other[0]) / 2, (now[1] + other[1]) / 2];
  zoomAt(middle, between(now, other) / Math.max(1, between(was, other)));
}

function bindGestures(): void {
  frame.addEventListener("pointerdown", event => {
    frame.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, at(event));
  });
  frame.addEventListener("pointermove", onMove);
  for (const type of ["pointerup", "pointercancel"] as const) {
    frame.addEventListener(type, ({ pointerId }) => pointers.delete(pointerId));
  }
  frame.addEventListener("dblclick", event => {
    if (scale > fitScale() * 1.01) fit();
    else zoomAt(at(event), 2.5);
  });
}

/* ---------- the dialog and its history entry ---------- */

const dialog = el("dialog", { id: "viewer" });
const close = el("button", { class: "btn", type: "button", onclick: () => dialog.close() });
/** Closing the view goes Back by itself, and that Back is not the player's. */
let isLeaving = false;

function onKey(event: KeyboardEvent): void {
  // the page's own shortcuts (Esc closes the card, / searches) stay off while the view is open
  event.stopPropagation();
  if (event.key === "ArrowLeft") show(shown - 1);
  if (event.key === "ArrowRight") show(shown + 1);
}

function onClose(): void {
  pointers.clear();
  if (!history.state?.shot) return;
  isLeaving = true;
  history.back();
}

function build(): void {
  dialog.append(frame, el("div", { class: "viewer-bar" }, caption, switches, close));
  document.body.append(dialog);
  bindGestures();
  image.addEventListener("load", fit);
  addEventListener("resize", () => {
    if (dialog.open) fit();
  });
  dialog.addEventListener("keydown", onKey);
  dialog.addEventListener("close", onClose);
  dialog.addEventListener("wheel", event => {
    event.preventDefault();
    zoomAt(at(event), Math.exp(-event.deltaY * 0.0015));
  }, { passive: false });
}

/** `changed` hears about every switch, so that the card shows the same picture afterwards. */
export function openViewer(list: Picture[], first: number, title: string, changed: (index: number) => void): void {
  if (!dialog.isConnected) build();
  pictures = list;
  onChange = changed;
  caption.textContent = title;
  close.textContent = t("card.close");
  image.alt = t("shot.alt");
  dialog.setAttribute("aria-label", t("shot.dialog"));
  switches.replaceChildren(...list.map(({ label }, i) => el("button", { type: "button", onclick: () => show(i) }, label)));
  dialog.showModal();
  show(first);
  history.pushState({ ...history.state, shot: true }, ""); // Back closes the view, not the card
}

/** For the page's popstate: true when this Back belonged to the full-screen view. */
export function isViewerBack(): boolean {
  if (isLeaving) {
    isLeaving = false;
    return true;
  }
  if (!dialog.open) return false;
  dialog.close();
  return true;
}

/** A page reloaded with the view open: drops its leftover history entry. */
export function dropViewerEntry(): void {
  if (history.state?.shot) history.back();
}
