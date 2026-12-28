// Ile strzałów i sekund potrzeba na zniszczenie jednej części przeciwnika. Bez DOM, do testów.
//
// Obrażenia trafienia = obrażenia strzału × mnożnik broni na klasę części (pliki gry: AiArmorDamageMultiplier na pancerz,
// AIWeakSpotDamageMultiplier na słaby punkt). To szacunek: wzór gry jest zaszyfrowany, a spadku obrażeń z odległością,
// modów, amplifikacji i tego, ile obrażeń przechodzi na kadłub, tu nie ma.
import { isUnbreakable } from "./machine-parts";
import type { EnemyPart } from "./machine-types";
import type { WeaponInfo } from "./types";
import { computeStats } from "./weapon-stats/compute";
import type { StatKey } from "./weapon-stats/stats";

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
  const { rows } = computeStats(info, level, levels, []);
  const valueOf = (key: StatKey): number | null => rows.find(row => row.key === key)?.value ?? null;
  const shot = valueOf("shotdamage") ?? valueOf("damage");
  if (!shot) return null;
  const rate = rows.find(row => row.key === "firerate");
  return {
    shot,
    // brak wartości w plikach: domyślne 1 (wiki podaje 1x dla Rattlera, Arpeggio i Torrente, które jej nie mają)
    armor: info.game?.arcArmor ?? 1,
    weak: info.game?.arcWeak ?? 1,
    rpm: rate?.unit === " RPM" ? rate.value : null,
    mag: valueOf("magsize"),
    reload: valueOf("reloadtime"),
  };
}

/** Część maszyny albo cel w miejscu (osłona rdzenia fregaty). */
export type Target = Pick<EnemyPart, "cls" | "hp" | "ind">;

export function multOf(gun: Gun, { cls }: Target): number {
  if (cls === "Armor") return gun.armor;
  return cls === "WeakPoint" ? gun.weak : 1;
}

export interface Kill {
  shots: number;
  /** null: brak danych o tempie albo przeładowaniu */
  secs: number | null;
}

/** Pierwszy strzał pada w chwili 0. Przeładowanie biegnie razem z odstępem między strzałami, więc liczy się dłuższe z nich. */
function secondsFor(shots: number, { rpm, mag, reload }: Gun): number | null {
  if (shots === 1) return 0;
  const reloads = mag ? Math.floor((shots - 1) / mag) : 0;
  if (!rpm || (reloads && reload === null)) return null;
  const gap = 60 / rpm;
  return (shots - 1 - reloads) * gap + reloads * Math.max(gap, reload ?? 0);
}

export function killPart(gun: Gun, part: Target): Kill | null {
  if (part.hp === undefined || isUnbreakable(part.hp) || part.ind) return null;
  const hit = gun.shot * multOf(gun, part);
  if (!(hit > 0)) return null;
  const shots = Math.max(1, Math.ceil(part.hp / hit - 1e-9));
  return { shots, secs: secondsFor(shots, gun) };
}
