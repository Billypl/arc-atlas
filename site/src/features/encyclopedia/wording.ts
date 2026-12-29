// Numbers and names, written the same way on every page.
import type { TableEntry } from "../../game/encyclopedia/types";
import { getLang } from "../../shared/i18n";
import { t } from "./texts";

export const percent = (share: number): string => `${Math.round(share * 100)}%`;

/** "2–5" */
export const stack = ({ stackMin, stackMax }: { stackMin: number; stackMax: number }): string => `${stackMin}–${stackMax}`;

/** What the entry draws from; an empty query takes anything. */
export const entryName = ({ query }: TableEntry): string => query || t("enc.tables.any");

/** A category, a type or a family; one without words of its own stays as the game writes it. */
export const valueName = (value: string): string => t(`enc.value.${value}` as "enc.value.ARC") ?? value;

/** The other language's name, shown smaller: guides and the wiki use the English one. */
export const otherName = ({ en, pl }: { en: string; pl?: string | null }): string => (getLang() === "pl" ? en : pl) ?? "";
