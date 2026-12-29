// Zmiany na modelu miejsca: wyróżnienie, pokój, sposób patrzenia, układ i krok. Kontrolki i model idą razem.
import { chosenKeys, marks } from "../../game/place-layout";
import { $opt } from "../../shared/dom";
import type { Stand } from "../../shared/viewer/camera-rig";
import { viewer } from "../../shared/viewer/stage";
import { currentLook, hint, lookButtons, type Look } from "./looks";
import { markChip, paintTip } from "./marks";
import { movingHere, paintMotion } from "./motion-panel";
import { machineFacts, raidPicks } from "./raid-layout";
import { nameOf, roomList, roomOptions } from "./rooms";
import { routeMap } from "./route-map";
import { partsOfStep, stepBox } from "./steps";
import { countNow, followCamera, isInLasers, picked, type PlaceView } from "./view-state";

/** Sala laserów to zamknięta rura, więc przekrój zaczyna się od połowy. */
const startCut = (view: PlaceView): number => isInLasers(view) ? .5 : 1;

const each = (selector: string): NodeListOf<HTMLElement> => document.querySelectorAll<HTMLElement>(`.pl-view ${selector}`);

/** Podmienia treść; fokus wraca na element pasujący do `again`, jeśli był w środku. */
function replace(box: HTMLElement | null, html: string, again?: (focused: HTMLElement) => string): void {
  if (!box) return;
  const focused = document.activeElement as HTMLElement | null;
  const selector = again && focused && box.contains(focused) ? again(focused) : "";
  box.innerHTML = html;
  if (selector) box.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
}

export class Controller {
  constructor(readonly view: PlaceView) {}

  /* ---------- wyróżnienie ---------- */

  /** Części pokazane w pełni; null: wszystkie. */
  private focused(): Set<number> | null {
    const { model, lit, step, room, xray } = this.view;
    if (lit.size) return lit;
    if (room !== null) return null;
    if (step !== null) return partsOfStep(model, step);
    return xray ? new Set(model.parts.map((_, part) => part).slice(1)) : null;
  }

  /** Stan kontrolek i modelu po zmianie wyróżnienia, pokoju albo układu. */
  paintMarks(): void {
    const { view } = this;
    const here = view.room === null ? null : viewer?.here;
    const isThere = (part: number): boolean => countNow(view.model, part) > 0 && (!here || here.has(part));
    // zaznaczenie zostaje, gdy pokój go nie ma: wróci w następnym
    view.lit = new Set([...view.selected].filter(isThere));
    viewer?.focus(this.focused());
    for (const chip of each("[data-part]")) {
      const part = Number(chip.dataset.part);
      chip.innerHTML = markChip(view, part);
      chip.setAttribute("aria-pressed", String(view.selected.has(part)));
      chip.parentElement!.hidden = !isThere(part);
    }
    $opt("#pl-marks")?.toggleAttribute("hidden", !marks(view.model).some(isThere));
    paintMotion(view);
    paintTip(view, null);
  }

  toggleMark(part: number): void {
    const { selected } = this.view;
    if (!selected.delete(part)) selected.add(part);
    this.paintMarks();
  }

  /** Klik w część na modelu wyróżnia tylko ją, drugi klik albo klik w tło pokazuje wszystko. */
  pick(part: number | null): void {
    const { model, lit } = this.view;
    const isOnlyOne = part !== null && lit.size === 1 && lit.has(part);
    const isMark = !!part && marks(model).includes(part);
    this.view.selected = new Set(isMark && !isOnlyOne ? [part] : []);
    this.paintMarks();
  }

  /** Wyróżnia wszystkie ruchome części albo, gdy są wyróżnione, żadną. */
  toggleMoving(): void {
    const { selected } = this.view;
    const moving = movingHere(this.view);
    const areMarked = moving.every(part => selected.has(part));
    for (const part of moving) {
      if (areMarked) selected.delete(part);
      else selected.add(part);
    }
    this.paintMarks();
  }

  point(part: number | null): void {
    viewer?.highlight(part || null);
    paintTip(this.view, part);
  }

  /* ---------- pokój i sposób patrzenia ---------- */

  goTo(room: number | null, inside: boolean): void {
    const { view } = this;
    view.room = room;
    view.inside = inside && room !== null;
    if (view.inside || room === null) view.plan = false;
    viewer?.enterRoom(room === null ? null : view.model.rooms![room], view.inside, view.plan);
    if (room !== null && !view.inside) viewer?.cut(startCut(view));
    this.paintMarks();
    this.paintRoom();
  }

  look(look: Look): void {
    const { view } = this;
    if (look === "out" || look === "xray") {
      view.xray = look === "xray";
      if (view.room !== null) {
        this.goTo(null, false);
        return;
      }
      this.paintMarks();
      this.paintRoom();
      return;
    }
    if (look === currentLook(view)) return;
    view.plan = look === "plan";
    this.goTo(view.room ?? 0, look === "inside");
    if (view.inside) viewer?.canvas.focus({ preventScroll: true });
  }

  /** Kamera sama weszła do pokoju (dwuklik) albo z niego wyszła (Esc). */
  cameraMoved(stand: Stand): void {
    followCamera(this.view, stand);
    if (!this.view.inside) viewer?.cut(startCut(this.view));
    this.paintRoom();
  }

  /** Gdzie jesteś i jak patrzysz; kamerę ustawia goTo. */
  private paintRoom(): void {
    const { view } = this;
    this.paintRoomLists();
    if (view.model.spawns) replace($opt("#pl-foes"), machineFacts(view));
    replace($opt("#pl-seg"), lookButtons(view), () => "[aria-pressed=true]");
    const cut = $opt<HTMLInputElement>("#pl-cut");
    if (cut) {
      // nowy pokój i wejście do środka zaczynają od całości
      cut.closest("label")!.hidden = view.room === null || view.inside;
      cut.value = String(startCut(view) * 100);
    }
    $opt("#pl-hint")!.textContent = hint(view);
    // liczby sztuk są dla całego modelu
    $opt(".pl-view")!.classList.toggle("in-room", view.room !== null);
  }

  /** Lista pokoi, lista rozwijana i graf po zmianie pokoju albo trasy. */
  private paintRoomLists(): void {
    const { view } = this;
    const { model, room } = view;
    if (!model.rooms) return;
    replace($opt("#pl-roomlist"), roomList(view), ({ dataset }) => `[data-room="${dataset.room}"]`);
    if (model.routes) {
      replace($opt("#pl-mapbox"), routeMap(view), ({ dataset }) =>
        `[data-route="${dataset.route}"]${dataset.go ? `[data-go="${dataset.go}"]` : ".pl-lane-n"}`);
    }
    const select = $opt<HTMLSelectElement>("#pl-room");
    if (select) {
      select.innerHTML = roomOptions(view);
      select.value = String(room ?? "");
    }
    const where = $opt("#pl-where");
    if (where) where.textContent = nameOf(model, room);
  }

  /* ---------- układ i kroki ---------- */

  pickVariant(kind: string, key: string): void {
    picked[kind] = key;
    this.applyLayout();
  }

  /** Wybrane warianty na modelu; pola wyróżnienia pokazują, ile sztuk jest teraz. */
  applyLayout(): void {
    const { model, place } = this.view;
    if (!model.vars) return;
    replace($opt("#pl-picks"), raidPicks(this.view), focused => focused.id ? `#${CSS.escape(focused.id)}` : "");
    this.paintRoomLists();
    const layers = new Map(model.vars.map((variant, index) => [variant.k, {
      file: `place-${place.id}-${variant.k.replace(":", "-")}`,
      chunk: variant,
      dots: model.parts.map(({ by }) => by?.[index + 1]?.at),
    }]));
    const root = $opt(".pl-view");
    void viewer?.show(new Set(chosenKeys(model, picked)), layers).then(() => {
      // nowy układ mógł dołożyć coś do pokoju
      if (root?.isConnected) this.paintMarks();
    });
    this.paintMarks();
  }

  /** null: koniec oglądania kroków. */
  goStep(step: number | null): void {
    const { view } = this;
    const box = $opt("#pl-step");
    const hadFocus = !!box?.contains(document.activeElement);
    if (step !== null) {
      view.selected.clear();
      if (view.room !== null) this.goTo(null, false);
    }
    view.step = step;
    if (box) {
      box.hidden = step === null;
      box.innerHTML = stepBox(view);
    }
    for (const button of document.querySelectorAll<HTMLElement>("#pl-steplist [data-step]")) {
      button.setAttribute("aria-pressed", String(button.dataset.step === String(step)));
    }
    this.paintMarks();
    viewer?.showStep(step === null ? null : view.model.steps![step]);
    if (step === null) viewer?.reset();
    if (!hadFocus) return;
    const next = box!.querySelector<HTMLElement>("[data-step]:not([disabled])") ?? $opt("#arc-reset");
    next?.focus({ preventScroll: true });
  }
}
