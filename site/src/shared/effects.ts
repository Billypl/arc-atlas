/* ---------- efekty modów i amplifikacji jako lista ---------- */
import { meritRank, parseFx, type Fx } from "../game/effects";
import { t } from "../i18n";
import "./effects.css";
import { esc } from "./common";

function effectItem(fx: Fx, note: string): string {
  if (fx.good === null) return `<li class="fx">${esc(fx.stat)}${note}</li>`;
  const verdict = esc(fx.good ? t("gear.fx.good") : t("gear.fx.bad"));
  const marker = `<span class="fxm" aria-hidden="true"></span>`;
  const text = `<b>${esc(fx.val)}</b> ${esc(fx.stat)}<span class="vh">, ${verdict}</span>`;
  return `<li class="fx ${fx.good ? "up" : "dn"}" title="${verdict}">${marker}${text}${note}</li>`;
}

const gameNote = (shown: string): string =>
  `<span class="lo-w" title="${esc(t("gear.amp.shown", { x: shown }))}">*</span>`;

/**
 * Lista efektów: najpierw zalety, potem wady (kolejność z wiki w obrębie grupy).
 * `shownInGame`: efekt → inny opis w grze (wartość pochodzi z kodu gry), dopisek z gwiazdką.
 */
export function fxList(effects: string[], shownInGame?: Map<string, string>): string {
  if (!effects.length) return "";
  const parsed = effects.map(text => ({ fx: parseFx(text), shown: shownInGame?.get(text) }));
  parsed.sort((a, b) => meritRank(a.fx) - meritRank(b.fx));
  const items = parsed.map(({ fx, shown }) => effectItem(fx, shown ? gameNote(shown) : ""));
  return `<ul class="fxs">${items.join("")}</ul>`;
}

const SLOT_GROUPS = ["magazine", "stock", "muzzle", "underbarrel"] as const;

/** „Magazine Mod” → „slot magazynka” (nieznana grupa: w brzmieniu wiki). */
export function conflictText(conflict: string): string {
  const name = conflict.replace(/\s+Mod$/i, "").toLowerCase();
  const group = SLOT_GROUPS.find(known => known === name);
  return group ? t(`slotgrp.${group}`) : conflict;
}
