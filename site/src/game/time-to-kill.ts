// Ile strzałów i sekund potrzeba na zniszczenie jednej części przeciwnika. Bez DOM, do testów.
//
// Obrażenia trafienia = obrażenia strzału × mnożnik broni na klasę części (pliki gry: AiArmorDamageMultiplier na pancerz,
// AIWeakSpotDamageMultiplier na słaby punkt). To szacunek: wzór gry jest zaszyfrowany, a spadku obrażeń z odległością,
// modów, amplifikacji i tego, ile obrażeń przechodzi na kadłub, tu nie ma.
import type { EnemyPart, WeaponInfo } from "./types";
import { computeStats, type StatKey } from "./weapon-stats/compute";

export interface Gun {
  /** obrażenia strzału (wszystkie śruciny trafiają) */
  shot: number;
  armor: number;
  weak: number;
  rpm: number | null;
  mag: number | null;
  /** s */
  reload: number | null;
}

export function gunAt(info: WeaponInfo, level: number, levels: number): Gun | null {
  const rows = computeStats(info, level, levels, []).rows;
  const val = (k: StatKey) => rows.find(r => r.key === k)?.value ?? null;
  const shot = val("shotdamage") ?? val("damage");
  if (!shot) return null;
  const fr = rows.find(r => r.key === "firerate");
  // brak wartości w plikach: domyślne 1 (wiki podaje 1x dla Rattlera, Arpeggio i Torrente, które jej nie mają)
  return { shot, armor: info.game?.arcArmor ?? 1, weak: info.game?.arcWeak ?? 1, rpm: fr?.unit === " RPM" ? fr.value : null, mag: val("magsize"), reload: val("reloadtime") };
}

/** Część maszyny albo cel w miejscu (osłona rdzenia fregaty). */
export type Target = Pick<EnemyPart, "cls" | "hp" | "ind">;
export const multOf = (g: Gun, p: Target): number => p.cls === "Armor" ? g.armor : p.cls === "WeakPoint" ? g.weak : 1;

export interface Kill { shots: number; /** null: brak danych o tempie albo przeładowaniu */ secs: number | null }

/** Pierwszy strzał pada w chwili 0. Przeładowanie biegnie razem z odstępem między strzałami, więc liczy się dłuższe z nich. */
export function killPart(g: Gun, p: Target): Kill | null {
  if (p.hp === undefined || p.hp >= 999999 || p.ind) return null;
  const hit = g.shot * multOf(g, p);
  if (!(hit > 0)) return null;
  const shots = Math.max(1, Math.ceil(p.hp / hit - 1e-9));
  const reloads = g.mag ? Math.floor((shots - 1) / g.mag) : 0;
  if (shots === 1) return { shots, secs: 0 };
  if (!g.rpm || (reloads && g.reload === null)) return { shots, secs: null };
  const gap = 60 / g.rpm;
  return { shots, secs: (shots - 1 - reloads) * gap + reloads * Math.max(gap, g.reload ?? 0) };
}
