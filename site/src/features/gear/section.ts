/* ---------- sekcja zakładki i tabela poziomów ---------- */
import { levelOf } from "../../game/weapon-stats/compute";
import type { Weapon } from "../../game/weapon";
import { esc } from "../../shared/common";

/** Sekcja z nagłówkiem; `body` zaczyna się od nowej linii pod nim. */
export function section(id: string, title: string, body: string): string {
  return `<section class="sec gsec" aria-labelledby="${id}"><h2 id="${id}">${title}</h2>
    ${body}</section>`;
}

export const tableRow = (label: string, cells: string): string => `<tr><th scope="row">${label}</th>${cells}</tr>`;

/** Kolumna tabeli: broń na jednym poziomie. */
export interface LevelColumn {
  name: string;
  level: number;
  /** krótki nagłówek: „III”, a bez poziomu cała nazwa */
  label: string;
  /** klasa kolumny otwartego poziomu */
  current: string;
}

export function levelColumns(weapon: Weapon, names: string[]): LevelColumn[] {
  return names.map(name => ({
    name,
    level: levelOf(name),
    label: esc(name.slice(weapon.base.length + 1) || name),
    current: name === weapon.name ? " cur" : "",
  }));
}
