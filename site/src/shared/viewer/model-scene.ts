// To, co widać na podglądzie: części modelu, lasery, krok przy przyciskach i wycięty pokój.
import type { Box3, Color, Group, Intersection, PerspectiveCamera } from "three";
import type { ModelChunk, Mover } from "../../game/model-types";
import type { Room, Step } from "../../game/place-types";
import type { LaserRig } from "./lasers";
import type { Look } from "./look";
import { Parts, type PartDots, type Piece } from "./parts";
import { hitUnder, rayAt } from "./picking";
import { cutRoom, roomPlanes, roomView, type RoomView } from "./room";
import { Space } from "./space";
import { StepMarks } from "./step-marks";
import { readPalette, type Tone } from "./tones";

/** Ruch maszyn: tempo, tor, a w sali laserów (lasers) także promienie. */
export interface MotionView {
  lasers: boolean;
  beams: boolean;
  path: boolean;
  move: boolean;
  rate: number;
}

export class ModelScene {
  space = new Space();
  room: RoomView | null = null;
  readonly look: Look = {
    tones: [],
    shown: null,
    hot: null,
    walls: new Set(),
    pins: new Set(),
    inRoom: false,
    within: false,
    hasStep: false,
    big: false,
  };
  /** Osłony w oglądanej trasie (Lasers.cover) i ile promieni teraz w nie trafia. */
  cover: number[][] = [];
  blocked = 0;
  motion: MotionView | null = null;

  private readonly parts: Parts;
  private readonly step = new StepMarks();
  private lasers: LaserRig | null = null;

  constructor(private readonly model: Group) {
    this.parts = new Parts(model);
  }

  clear(): void {
    this.parts.clear();
    this.lasers?.dispose();
    this.lasers = null;
    this.step.clear();
    this.model.clear();
    this.motion = null;
    this.cover = [];
    this.room = null;
    Object.assign(this.look, { shown: null, hot: null, inRoom: false, hasStep: false });
  }

  start(space: Space, tones: Tone[], movers: Mover[], big: boolean): void {
    this.space = space;
    this.parts.start(space, movers);
    this.look.tones = tones;
    this.look.big = big;
  }

  add(buffer: ArrayBuffer, chunk: ModelChunk, layer: string, dots: PartDots): void {
    this.parts.add(buffer, chunk, layer, dots);
  }

  showLayers(on: ReadonlySet<string>): void {
    this.parts.showLayers(on);
  }

  setLasers(lasers: LaserRig): void {
    this.lasers = lasers;
    this.model.add(...lasers.objects);
  }

  /** Pierwsza bryła głównego modelu: ma wszystkie jego wierzchołki. */
  get firstPiece(): Piece | undefined {
    return this.parts.pieces[0];
  }

  /** Części, które są w oglądanym pokoju; null: cały model. */
  get here(): ReadonlySet<number> | null {
    return this.room && this.parts.inside(this.room.full);
  }

  /** null: w tym miejscu nic się nie rusza. */
  showMotion(motion: MotionView | null): void {
    this.motion = motion;
    this.lasers?.show(motion?.lasers ? motion : null);
    this.showTracks();
  }

  private showTracks(): void {
    this.parts.showTracks(!!this.motion?.path, this.look.shown);
  }

  pose(time: number): void {
    this.parts.pose(time);
    if (!this.lasers || !this.motion?.lasers) return;
    this.lasers.pose(time);
    if (!this.motion.beams) return;
    this.model.updateMatrixWorld(true);
    this.blocked = this.lasers.block(this.cover);
  }

  /** Zwraca pudełko, które kamera ma objąć; null: koniec kroków. */
  showStep(step: Step | null): Box3 | null {
    this.step.clear();
    this.look.hasStep = !!step;
    if (!step) return null;
    this.model.add(this.step.group);
    return this.step.show(step, this.space);
  }

  /** Pokazuje sam pokój; null: cały model. */
  setRoom(room: Room | null): void {
    this.room = room && roomView(room, this.space);
    this.look.inRoom = !!room;
  }

  cut(height: number): void {
    if (!this.room) return;
    cutRoom(this.room, height);
    this.clip();
  }

  /** Od środka widać też sąsiednie pokoje i da się do nich przejść, więc wtedy nic nie jest ucięte. */
  clip(): void {
    const planes = this.room && !this.look.within ? roomPlanes(this.room, this.space) : [];
    this.parts.clip(planes);
    this.lasers?.clip(planes);
  }

  /** Kolory z motywu strony; zwraca kolor mgły albo null, gdy jej nie ma. */
  paint(): Color | null {
    const palette = readPalette();
    this.parts.paint(palette, this.look);
    this.lasers?.paint(palette, this.look);
    this.step.paint(palette);
    this.showTracks();
    return this.room && palette.stage;
  }

  hitAt(event: MouseEvent, canvas: HTMLCanvasElement, camera: PerspectiveCamera): Intersection | null {
    return hitUnder(rayAt(event, canvas, camera), this.parts.pieces, this.look, this.room);
  }

  /** Trafiona część; ściany pokoju to tło. */
  partOf({ object }: Intersection): number | null {
    const part = this.parts.partOf(object);
    const isBackground = part !== undefined && !!this.room && this.look.walls.has(part);
    return part === undefined || isBackground ? null : part;
  }
}
