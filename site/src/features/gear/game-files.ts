/* ---------- broń: wartości, których wiki nie podaje, z plików gry ---------- */
// Spadek obrażeń z odległością, odrzut, rozrzut i zużycie paska na strzał.
import type { GameInfo } from "../../game/types";
import type { Weapon } from "../../game/weapon";
import { esc } from "../../shared/dom";
import { fmt } from "../../shared/format";
import { burnText, gameLevelTable } from "./game-levels";
import { levelColumns, section, tableRow } from "./section";
import { t } from "./texts";

/** Wiersz tabeli; pusta treść: gra nie ma tej wartości, wiersza nie ma. */
type Row = [label: string, content: string];

/** Poziom V ma te same zestawy co IV, więc go nie powtarzamy. */
const LAST_LEVEL = 4;

const degrees = (value: number): string => `${fmt(value)}°`;
const factor = (value: number): string => fmt(Math.round(value * 100) / 100);
const isSameFactor = (a: number, b: number): boolean => Math.abs(a - b) < 0.005;
const joined = (parts: string[]): string => parts.map(part => `<span class="nw">${part}</span>`).join(" · ");

/**
 * Punkty zwrotne krzywej [metry, mnożnik obrażeń]: pierwszy odcinek „×1,2 do 5 m”, kolejne „×1 od 15 m”
 * (między punktami obrażenia zmieniają się liniowo).
 */
function falloffText(curve: [distance: number, factor: number][] = []): string {
  if (!curve.length) return "";
  const first = curve[0][1];
  const firstChange = curve.findIndex(([, value]) => !isSameFactor(value, first));
  const flat = firstChange < 0 ? curve : curve.slice(0, firstChange);
  const parts = [t("gear.game.at", { m: fmt(flat[flat.length - 1][0]), x: factor(first) })];
  for (let i = flat.length; i < curve.length; i++) {
    const [distance, value] = curve[i];
    const isTurn = !isSameFactor(curve[i - 1][1], value);
    if (isTurn) parts.push(t("gear.game.from", { m: fmt(distance), x: factor(value) }));
  }
  return parts.join(" → ");
}

function burstText({ burst, rpm }: GameInfo): string {
  return burst && burst > 1 && rpm ? t("gear.game.burstV", { n: burst, rpm: fmt(rpm) }) : "";
}

function recoilText({ recoil }: GameInfo): string {
  if (!recoil) return "";
  const up = t(recoil.n > 1 ? "gear.game.recoilV" : "gear.game.recoilV1", { v: degrees(recoil.v), n: recoil.n });
  const parts = [up, t("gear.game.recoilH", { h: degrees(recoil.h) })];
  if (recoil.ads != null) parts.push(t("gear.game.ads", { x: fmt(recoil.ads) }));
  return joined(parts);
}

function hipSpreadText({ disp }: GameInfo): string {
  if (!disp) return "";
  const { stand, crouch, sprint } = disp;
  const move = disp.move === stand ? undefined : disp.move;
  const poses = Object.entries({ stand, crouch, move, sprint }) as ["stand" | "crouch" | "move" | "sprint", number?][];
  return joined(poses.flatMap(([pose, value]) => value == null ? [] : [`${t(`gear.game.pose.${pose}`)} ${degrees(value)}`]));
}

function firingSpreadText({ disp }: GameInfo): string {
  if (!disp) return "";
  const parts: string[] = [];
  if (disp.gain != null) parts.push(t("gear.game.gain", { x: degrees(disp.gain) }));
  if (disp.max != null) parts.push(t("gear.game.max", { x: degrees(disp.max) }));
  if (disp.rec != null) parts.push(t("gear.game.rec", { x: fmt(disp.rec) }));
  if (disp.ads != null) parts.push(t("gear.game.ads", { x: fmt(disp.ads) }));
  return joined(parts);
}

export function gameFilesSection(weapon: Weapon, names: string[]): string {
  const game = weapon.info?.game;
  if (!game) return "";
  const hasLevels = names.length > 1;
  const columns = levelColumns(weapon, hasLevels ? names : []).filter(({ level }) => level <= LAST_LEVEL);
  const rows: Row[] = [
    [t("gear.game.falloff"), falloffText(game.falloff)],
    [t("gear.game.burst"), burstText(game)],
    [t("gear.game.recoil"), recoilText(game)],
    [t("gear.game.hip"), hipSpreadText(game)],
    [t("gear.game.fire"), firingSpreadText(game)],
    [t("gear.game.burn"), columns.length ? "" : burnText(game)],
  ];
  const filled = rows.filter(([, content]) => content).map(([label, content]) => tableRow(label, `<td>${content}</td>`));
  const levels = gameLevelTable(weapon, game, columns);
  if (!filled.length && !levels) return "";
  const table = `<div class="tblwrap"><table class="gtiers"><tbody>${filled.join("")}</tbody></table></div>`;
  return section("g-game", t("gear.game"), `<p class="sub">${t("gear.game.sub", { ver: esc(game.ver || "?") })}</p>
    ${filled.length ? table : ""}${levels}`);
}
