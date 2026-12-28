// Wybór broni na stronach maszyn i miejsc: strzały i czas liczą się dla niej.
import { gunAt, killPart, type Gun, type Target } from "../../game/time-to-kill";
import { $, $opt } from "../dom";
import { fmt } from "../format";
import { t } from "../i18n";
import { options, selectBox } from "../select";
import { ARCGUN, saveArcGun } from "../settings/gun";
import { idx } from "../view";

const ROMAN = ["I", "II", "III", "IV"];

const levelsOf = (weapon: string): number => ROMAN.filter(level => idx.ITEMS[`${weapon} ${level}`]).length || 1;

/** Wybrana broń; null: dane nie mają żadnej. */
export function gun(): Gun | null {
  const weapons = idx.D.weapons || {};
  const name = weapons[ARCGUN.w] ? ARCGUN.w : Object.keys(weapons)[0];
  if (!name) return null;
  const levels = levelsOf(name);
  return gunAt(weapons[name], Math.min(ARCGUN.lv, levels), levels);
}

export function secs(seconds: number | null): string {
  if (seconds === null) return "–";
  const rounded = seconds >= 20 ? Math.round(seconds) : Math.round(seconds * 10) / 10;
  return t("arc.secs", { n: fmt(rounded) });
}

/** Strzały i czas na zniszczenie, do komórek tabeli. */
export function killCells(target: Target, gun: Gun | null): [shots: string, time: string] {
  const kill = gun && killPart(gun, target);
  return kill ? [fmt(kill.shots), secs(kill.secs)] : ["–", "–"];
}

/** Wpisuje strzały i czas w wiersz tabeli, bez rysowania strony od nowa. */
export function paintKill(row: HTMLElement, target: Target): void {
  const [shots, time] = killCells(target, gun());
  row.querySelector(".k-n")!.textContent = shots;
  row.querySelector(".k-s")!.textContent = time;
}

function gunLine(): string {
  const picked = gun();
  if (!picked) return "";
  return t("arc.gun.line", { d: fmt(picked.shot), a: fmt(picked.armor), w: fmt(picked.weak) });
}

function levelOptions(): string {
  const levels = levelsOf(ARCGUN.w);
  if (levels === 1) return options([{ label: "–" }]);
  const current = Math.min(ARCGUN.lv, levels);
  return options(ROMAN.slice(0, levels).map((label, i) => ({ value: i + 1, label, selected: i + 1 === current })));
}

/** Broń, dla której umiemy policzyć obrażenia strzału. */
function weaponNames(): string[] {
  const weapons = idx.D.weapons || {};
  return Object.keys(weapons)
    .filter(name => gunAt(weapons[name], 1, levelsOf(name)))
    .sort((a, b) => a.localeCompare(b));
}

export function gunPicker(): string {
  const names = weaponNames();
  if (!names.length) return "";
  const weapon = selectBox({
    id: "arc-w",
    label: t("arc.gun"),
    options: options(names.map(name => ({ label: name, selected: name === ARCGUN.w }))),
  });
  const level = selectBox({
    id: "arc-lv",
    label: t("arc.lvl"),
    options: levelOptions(),
    disabled: levelsOf(ARCGUN.w) === 1,
  });
  return `<div class="arc-gun">${weapon}${level}
    <p class="note"><span id="arc-gun-line">${gunLine()}</span><br>${t("arc.gun.est")}</p></div>`;
}

/** Podpina wybór broni; onChange odświeża komórki, żeby nie rysować całej strony od nowa. */
export function bindGun(onChange: () => void): void {
  const weapon = $opt<HTMLSelectElement>("#arc-w");
  const level = $opt<HTMLSelectElement>("#arc-lv");
  if (!weapon || !level) return;
  const changed = (): void => {
    saveArcGun();
    $("#arc-gun-line").textContent = gunLine();
    onChange();
  };
  weapon.onchange = () => {
    ARCGUN.w = weapon.value;
    level.innerHTML = levelOptions();
    level.disabled = levelsOf(ARCGUN.w) === 1;
    changed();
  };
  level.onchange = () => {
    ARCGUN.lv = Number(level.value);
    changed();
  };
}
