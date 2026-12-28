/* ---------- „Dodaj do Listy” z dowolnego miejsca ---------- */
import { calcAdd } from "../game/crafting";
import type { Qty } from "../game/types";
import { t, tn } from "../i18n";
import { CALC, saveCalc } from "../state/calc";
import { esc } from "./common";
import { listChanged } from "./page";
import { toast } from "./toast";

/** Dodaje pozycje do Listy bez zmiany strony i pokazuje komunikat z linkiem do Listy. */
export function addToList(items: Qty[], label = items[0]?.[0]): void {
  for (const [name, quantity] of items) calcAdd(CALC, name, quantity);
  saveCalc();
  listChanged();
  const message = items.length === 1
    ? t("toast.added", { item: `<b>${esc(label)}</b>` })
    : tn("toast.addedN", items.length);
  toast(message);
}
