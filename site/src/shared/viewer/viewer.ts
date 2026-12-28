/*
 * Podgląd 3D maszyny albo miejsca: sama geometria, bez tekstur.
 * Ładowany dopiero przy pierwszym modelu, żeby three.js nie obciążał reszty strony. Klatka rysuje się tylko po
 * zmianie (obrót, wskazanie części, rozmiar), więc bezczynny model nic nie kosztuje.
 */
import type { Lasers, Model3D, ModelChunk, Mover } from "../../game/model-types";
import type { Room, Step } from "../../game/place-types";
import { Clock } from "./clock";
import { fetchChunk } from "./geometry";
import { Gestures, type ViewerEvents } from "./gestures";
import { bindInput } from "./input";
import { LaserRig } from "./lasers";
import { ModelScene, type MotionView } from "./model-scene";
import { Navigation } from "./navigation";
import type { PartDots } from "./parts";
import { Space } from "./space";
import { Stage3D } from "./stage3d";
import type { Tone } from "./tones";

export type { ViewerEvents };

export interface ModelSource {
  /** nazwa w models/ bez rozszerzenia */
  file: string;
  model: Model3D;
  /** kolor każdej części */
  tones: Tone[];
  /** położenia małych części; mają je tylko wielkie miejsca */
  dots?: PartDots;
  movers?: Mover[];
}

export interface LayerSource {
  file: string;
  chunk: ModelChunk;
  dots: PartDots;
}

export class Viewer {
  private readonly stage = new Stage3D();
  private readonly content = new ModelScene(this.stage.model);
  private readonly navigation = new Navigation(this.canvas, this.content, () => this.draw());
  private readonly gestures = new Gestures(this.canvas, this.content, this.navigation);
  private readonly clock = new Clock(this.canvas, () => this.pose());
  private readonly observer = new ResizeObserver(() => this.resize());
  /** Pobrane warstwy. */
  private readonly layers = new Set<string>();
  /** Numer ostatnio otwartego modelu: spóźniony plik poprzedniego się nie liczy. */
  private loading = 0;
  private isQueued = false;
  /** Po każdej zmianie czasu (oś czasu na stronie). */
  onTime: ((time: number) => void) | null = null;

  constructor() {
    this.stage.addCamera(this.navigation.rig.camera);
    bindInput(this.canvas, this.gestures);
  }

  get canvas(): HTMLCanvasElement {
    return this.stage.canvas;
  }

  mount(holder: HTMLElement, events: ViewerEvents): void {
    this.gestures.events = events;
    this.observer.disconnect();
    holder.prepend(this.canvas);
    this.observer.observe(holder);
    this.resize();
  }

  /* ---------- model i warstwy ---------- */

  /** false, gdy w międzyczasie otwarto inny model. */
  async load({ file, model, tones, dots = [], movers = [] }: ModelSource): Promise<boolean> {
    const turn = ++this.loading;
    this.clear();
    const buffer = await fetchChunk(file, model);
    if (turn !== this.loading) return false;
    const big = dots.some(Boolean);
    const space = new Space(model.cm, model.size);
    this.content.start(space, tones, movers, big);
    this.content.add(buffer, model, "", dots);
    this.navigation.rig.start(space, big);
    this.paint();
    this.reset();
    return true;
  }

  private clear(): void {
    this.content.clear();
    this.clock.reset();
    this.layers.clear();
    this.navigation.clear();
    this.draw();
  }

  /** Pokazuje te warstwy, chowa pozostałe; brakujące pobiera. Wołać po load(). */
  async show(on: ReadonlySet<string>, files: Map<string, LayerSource>): Promise<void> {
    this.content.showLayers(on);
    this.paint();
    const turn = this.loading;
    for (const key of on) {
      const source = files.get(key);
      if (!source || this.layers.has(key)) continue;
      this.layers.add(key);
      try {
        const buffer = await fetchChunk(source.file, source.chunk);
        if (turn !== this.loading) return;
        this.content.add(buffer, source.chunk, key, source.dots);
        this.pose();
        this.content.clip();
        this.paint();
      } catch (err) {
        console.warn(err);
        this.layers.delete(key);
      }
    }
  }

  async loadLasers(lasers: Lasers, file: string): Promise<void> {
    const turn = this.loading;
    try {
      const buffer = await fetchChunk(file, lasers);
      if (turn !== this.loading) return;
      this.content.setLasers(new LaserRig(lasers, buffer, this.content.space));
    } catch (err) {
      console.warn(err);
      return;
    }
    this.content.clip();
    this.paint();
    this.showMotion(this.content.motion);
  }

  /* ---------- ruch maszyn ---------- */

  get time(): number {
    return this.clock.time;
  }

  /** Ustawia maszyny w wybranej chwili. */
  timeAt(time: number): void {
    this.clock.time = time;
    this.pose();
  }

  /** Co widać i czy się rusza; null: w tym miejscu nic się nie rusza. */
  showMotion(motion: MotionView | null): void {
    this.content.showMotion(motion);
    this.pose();
    this.clock.run(motion?.move ? motion.rate : 0);
  }

  private pose(): void {
    this.content.pose(this.time);
    if (this.content.motion) this.onTime?.(this.time);
    this.draw();
  }

  /** Osłony przed laserami w oglądanej trasie i ile promieni teraz w nie trafia. */
  set cover(boxes: number[][]) {
    this.content.cover = boxes;
  }

  get cover(): number[][] {
    return this.content.cover;
  }

  get blocked(): number {
    return this.content.blocked;
  }

  /* ---------- wyróżnienia ---------- */

  set walls(parts: ReadonlySet<number>) {
    this.content.look.walls = parts;
  }

  set pins(parts: ReadonlySet<number>) {
    this.content.look.pins = parts;
  }

  /** Części, które są w oglądanym pokoju; null: cały model. */
  get here(): ReadonlySet<number> | null {
    return this.content.here;
  }

  /** Części pokazane w pełni; reszta staje się przezroczysta. null: wszystkie. */
  focus(parts: ReadonlySet<number> | null): void {
    this.content.look.shown = parts;
    this.paint();
  }

  highlight(part: number | null): void {
    if (part === this.content.look.hot) return;
    this.content.look.hot = part;
    this.paint();
  }

  /** Krok przy przyciskach i dojazd kamery. null: koniec. */
  showStep(step: Step | null): void {
    const box = this.content.showStep(step);
    this.paint();
    if (box) this.navigation.glideTo(box);
  }

  /** Kolory z motywu strony (--arc-*). */
  paint(): void {
    this.stage.setFog(this.content.paint());
    this.draw();
  }

  /* ---------- kamera i pokój ---------- */

  /** Po zmianie suwaków kamery (settings/camera.ts). */
  speed(): void {
    this.navigation.rig.applySpeed();
  }

  /** Pokazuje sam pokój (null: cały model), z góry, prosto z góry (plan) albo od środka. */
  enterRoom(room: Room | null, within: boolean, plan = false): void {
    this.navigation.setRoom(room, within, plan);
    this.paint();
    this.reset();
  }

  /** Ucina pokój od góry: 1 to cały, 0 sama podłoga. */
  cut(height: number): void {
    this.content.cut(height);
    this.draw();
  }

  /** Kamera wraca na początek. */
  reset(): void {
    this.navigation.reset();
  }

  /* ---------- rysowanie ---------- */

  private resize(): void {
    const holder = this.canvas.parentElement;
    if (!holder?.clientWidth) return;
    const { clientWidth, clientHeight } = holder;
    this.stage.resize(clientWidth, clientHeight);
    const { camera } = this.navigation.rig;
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    this.render();
  }

  private render(): void {
    const { room, space } = this.content;
    const { rig, isInside, isPlan } = this.navigation;
    this.stage.render(rig.camera, {
      room,
      within: isInside,
      plan: isPlan,
      metre: space.metre,
      distance: rig.distance,
    });
  }

  private draw(): void {
    if (this.isQueued) return;
    this.isQueued = true;
    requestAnimationFrame(() => {
      this.isQueued = false;
      if (this.canvas.isConnected) this.render();
    });
  }
}
