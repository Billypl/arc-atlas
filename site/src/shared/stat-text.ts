/* ---------- statystyki broni jako tekst: nazwy, wartości i ostrzeżenia ---------- */
import { STAT_KEYS, type StatKey, type StatRow, type Warn } from "../game/weapon-stats/compute";
import { numLocale, t } from "../i18n";
import { esc } from "./common";

const SPACED_UNITS = new Set(["s", "kg", "m"]);

/** perProjectile: broń na śrut, w której „obrażenia” to obrażenia jednego pocisku. */
export function statLabel(key: StatKey, perProjectile = false): string {
  return key === "damage" && perProjectile ? t("stat.damage.per") : t(`stat.${key}`);
}

export function formatStat(value: number, unit: string): string {
  const number = value.toLocaleString(numLocale(), { maximumFractionDigits: 2 });
  return SPACED_UNITS.has(unit) ? `${number} ${unit}` : number + unit;
}

/** Wytrzymałość na wiki to liczba strzałów do zepsucia broni. */
export const unitOf = (row: StatRow): string => row.key === "durability" ? " " + t("lo.shots") : row.unit;

const isStatKey = (name: string): name is StatKey => (STAT_KEYS as readonly string[]).includes(name);

/** Tekst ostrzeżenia (albo dopisku) z kodu i argumentów obliczeń. */
export function warningText({ code, args = {} }: Warn): string {
  switch (code) {
    case "levelMismatch": {
      const unit = String(args.unit);
      return t("warn.levelMismatch", { wiki: formatStat(+args.wiki, unit), calc: formatStat(+args.calc, unit) });
    }
    case "perRound":
      return t("warn.perRound", { s: formatStat(+args.s, "s") });
    case "pctOver": {
      const name = String(args.x);
      return t("warn.pctOver", { x: isStatKey(name) ? statLabel(name) : name });
    }
    case "pellets":
      return t("warn.pellets", { raw: String(args.raw), n: formatStat(+args.n, ""), d: formatStat(+args.d, "") });
    default:
      return t(`warn.${code}`, args);
  }
}

export function warningMark(warnings: Warn[]): string {
  if (!warnings.length) return "";
  return ` <span class="lo-w" title="${esc(warnings.map(warningText).join("\n"))}" aria-hidden="true">⚠</span>`;
}
