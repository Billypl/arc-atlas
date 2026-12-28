// Modele 3D z pipeline/datamine: opis geometrii w JSON-ie, a wierzchołki i indeksy w osobnym pliku .bin.

/** Kawałek geometrii: liczba wierzchołków i indeksów, grupy [część, początek, liczba indeksów, ruchomy zespół]. */
export interface ModelChunk {
  v: number;
  i: number;
  groups: [part: number, start: number, count: number, mover?: number][];
}

/** cm: ile cm to pełny zakres u16, size: wymiary w cm */
export interface Model3D extends ModelChunk {
  cm: number;
  size: number[];
}

/** Obrót: sekundy na obrót, środek i oś. */
export interface Spin {
  spin: number;
  at: number[];
  axis: number[];
}

/** Obrót albo przesunięcie: keys to [czas, ułamek drogi], a ostatni czas to okres. */
export type Mover = Spin | { slide: number[]; keys: [number, number][] };

/** Zespół laserów albo się obraca, albo wysuwa i wraca (keys: start, koniec wysuwania, koniec powrotu w s). */
export type LaserMover = Spin | { slide: number[]; keys: number[] };

/** Lasery (models/place-<id>-lasers.bin): groups to obudowy zespołów, wszystko w jednostkach modelu. */
export interface Lasers extends ModelChunk {
  room: string;
  movers: LaserMover[];
  beams: [mover: number, from: number[], to: number[]][];
  /** Osłony w obu układach (ROUTES.cover): środek i trzy połówki boków bryły, która zatrzymuje promień. */
  cover?: number[][][];
}
