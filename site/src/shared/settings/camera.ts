// Kamera na modelach 3D: mnożniki czułości obracania, prędkości chodzenia i przybliżania (arc-cam).
import { store } from "./store";

/** 1: domyślnie */
export const CAM = { turn: 1, walk: 1, zoom: 1 };
export type Cam = typeof CAM;

const MIN = .2;
const MAX = 3;

function loadCam(): Cam {
  const saved = store.get<Partial<Cam> | null>("arc-cam", {});
  const speedOf = (key: keyof Cam): number => {
    const speed = Number(saved?.[key]);
    return speed >= MIN && speed <= MAX ? speed : CAM[key];
  };
  return { turn: speedOf("turn"), walk: speedOf("walk"), zoom: speedOf("zoom") };
}

export const cam: Cam = loadCam();
export const saveCam = (): void => store.set("arc-cam", cam);
