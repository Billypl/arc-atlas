// Wybór broni w widoku ARC (maszyny i miejsca): strzały i czas liczą się dla niej.
import { gunAt, killPart, type Gun, type Target } from "../game/time-to-kill";
import { t } from "../shared/i18n";
import { ARCGUN, saveArcGun } from "../shared/settings/options";
import { $, $opt, esc, fmt } from "../shared/common";
import { icon } from "../shared/icons";
import { idx } from "../shared/view";

const ROMAN = ["I", "II", "III", "IV"];
const levelsOf = (w: string): number => ROMAN.filter(l => idx.ITEMS[`${w} ${l}`]).length || 1;
export function gun(): Gun | null {
  const ws = idx.D.weapons || {}, w = ws[ARCGUN.w] ? ARCGUN.w : Object.keys(ws)[0];
  if (!w) return null;
  const n = levelsOf(w);
  return gunAt(ws[w], Math.min(ARCGUN.lv, n), n);
}
export const secs = (s: number | null): string => s === null ? "–" : t("arc.secs", { n: fmt(s >= 20 ? Math.round(s) : Math.round(s * 10) / 10) });
export function killCells(p: Target, g: Gun | null): [string, string] {
  const k = g && killPart(g, p);
  return k ? [fmt(k.shots), secs(k.secs)] : ["–", "–"];
}
const gunLine = (g: Gun | null): string => g ? t("arc.gun.line", { d: fmt(g.shot), a: fmt(g.armor), w: fmt(g.weak) }) : "";
const levelOpts = (): string => { const n = levelsOf(ARCGUN.w), cur = Math.min(ARCGUN.lv, n); return n === 1 ? "<option>–</option>" : ROMAN.slice(0, n).map((l, i) => `<option value="${i + 1}"${i + 1 === cur ? " selected" : ""}>${l}</option>`).join(""); };
export function gunPicker(): string {
  const ws = Object.keys(idx.D.weapons || {}).filter(w => gunAt(idx.D.weapons![w], 1, levelsOf(w))).sort((a, b) => a.localeCompare(b));
  if (!ws.length) return "";
  const box = (id: string, label: string, opts: string, off = false) => `<label class="ctl" for="${id}">${label} <span class="selw"><select class="field" id="${id}"${off ? " disabled" : ""}>${opts}</select>${icon("chevron", 12, "cv")}</span></label>`;
  return `<div class="arc-gun">${box("arc-w", t("arc.gun"), ws.map(w => `<option${w === ARCGUN.w ? " selected" : ""}>${esc(w)}</option>`).join(""))}${box("arc-lv", t("arc.lvl"), levelOpts(), levelsOf(ARCGUN.w) === 1)}
    <p class="note"><span id="arc-gun-line">${gunLine(gun())}</span><br>${t("arc.gun.est")}</p></div>`;
}
/** Podpina wybór broni; repaint odświeża komórki, żeby nie rysować całej strony od nowa. */
export function bindGun(repaint: () => void): void {
  const sw = $opt<HTMLSelectElement>("#arc-w"), sl = $opt<HTMLSelectElement>("#arc-lv");
  if (!sw || !sl) return;
  const changed = () => { saveArcGun(); $("#arc-gun-line").textContent = gunLine(gun()); repaint(); };
  sw.onchange = () => { ARCGUN.w = sw.value; sl.innerHTML = levelOpts(); sl.disabled = levelsOf(ARCGUN.w) === 1; changed(); };
  sl.onchange = () => { ARCGUN.lv = Number(sl.value); changed(); };
}
