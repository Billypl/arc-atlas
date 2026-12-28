// Przeciwnicy ARC: enemies.json z pipeline/datamine/enemies.py.
import type { Model3D } from "./model-types";

export interface EnemyPart {
  /** rodzaj części: klucz tekstu arc.k.* */
  k: string;
  /** odmiana: Heavy/Medium/Light (pancerz), Rifle, GatlingGun… (broń) */
  sub?: string;
  pos?: "Upper" | "Lower";
  /** klasa odporności z gry */
  cls: "WeakPoint" | "Critical" | "Armor" | "Normal" | "Fragile" | "Sturdy";
  hp?: number;
  /** ile takich części */
  n: number;
  /** oznaczona w grze jako Indestructible */
  ind?: 1;
  /** bez własnej geometrii na modelu */
  nogeo?: 1;
  /** części, które odpadają po zniszczeniu tej */
  breaks?: number[];
}

export interface EnemyAttack {
  dmg: number;
  type: "Blunt" | "Explosive" | "Thermal" | "Shock";
  parts: number[];
}

export interface Enemy {
  id: string;
  code: string;
  name: { en: string; pl: string };
  /** HP kadłuba */
  hp?: number;
  parts: EnemyPart[];
  attacks: EnemyAttack[];
  model: Model3D;
}

export interface Enemies {
  version: string;
  enemies: Enemy[];
}
