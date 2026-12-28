/*
 * Wskazana i wybrana część: wiersz tabeli i model razem.
 * Wskazanie podświetla, wybranie zostawia na modelu tylko tę część (reszta przezroczysta).
 */
import { roleOf } from "../../game/machine-parts";
import type { Enemy } from "../../game/machine-types";
import { killPart } from "../../game/time-to-kill";
import { $opt, esc } from "../../shared/dom";
import { gun, secs } from "../../shared/encounters/weapon-picker";
import { ARCGUN } from "../../shared/settings/gun";
import { viewer } from "../../shared/viewer/stage";
import { partName, swatch, toneOf } from "./part-name";
import { partHp } from "./parts-table";
import { t, tn } from "./texts";
import { weakParts } from "./weak-parts";

const each = (selector: string): NodeListOf<HTMLElement> => document.querySelectorAll<HTMLElement>(selector);

export class Highlight {
  /** numer części albo "weak": same słabe punkty */
  private chosen: number | "weak" | null = null;

  constructor(private readonly enemy: Enemy) {}

  /** Wskazana część; null: żadna. */
  point(part: number | null): void {
    viewer?.highlight(part);
    this.paintTip(part);
    for (const row of each(".arc-t tr[data-part]")) row.classList.toggle("hot", row.dataset.part === String(part));
  }

  /** Wybranie tego samego drugi raz pokazuje znowu całą maszynę. */
  choose(next: number | "weak" | null): void {
    this.chosen = next === this.chosen ? null : next;
    viewer?.focus(this.focused());
    for (const button of each("[data-pick]")) {
      button.setAttribute("aria-pressed", String(button.dataset.pick === String(this.chosen)));
    }
    $opt("#arc-weak")?.setAttribute("aria-pressed", String(this.chosen === "weak"));
    this.paintTip(null);
  }

  reset(): void {
    if (this.chosen !== null) this.choose(null);
    viewer?.reset();
  }

  private focused(): Set<number> | null {
    if (this.chosen === null) return null;
    return this.chosen === "weak" ? weakParts(this.enemy) : new Set([this.chosen]);
  }

  /** Etykieta na modelu: wskazana część, a bez wskazania wybrana (na telefonie: dotknięta). */
  paintTip(pointed: number | null): void {
    const tip = $opt("#arc-tip");
    const part = pointed ?? (this.chosen === "weak" ? null : this.chosen);
    if (!tip) return;
    tip.hidden = part === null;
    if (part !== null) tip.innerHTML = this.tipText(part);
  }

  private tipText(index: number): string {
    const part = this.enemy.parts[index];
    const hp = part.hp === undefined ? t("arc.tip.noHp") : `<b>${partHp(part.hp)}</b> HP`;
    const count = part.n > 1 ? `<span class="m">${part.n}×</span>` : "";
    const name = `<span>${esc(partName(part))}</span>`;
    return `${swatch(toneOf(roleOf(this.enemy, part)))}${name}<span>${hp}</span>${count}${this.killText(index)}`;
  }

  private killText(index: number): string {
    const picked = gun();
    const kill = picked && killPart(picked, this.enemy.parts[index]);
    if (!kill) return "";
    const time = kill.secs === null ? "" : `, ${secs(kill.secs)}`;
    return `<span class="m">${esc(ARCGUN.w)}: ${tn("arc.shots", kill.shots)}${time}</span>`;
  }
}
