/*
 * Zmiany Listy, które da się cofnąć: migawka stanu, zmiana, komunikat „… · Cofnij”. Cofnięcie przywraca migawkę
 * dokładnie.
 */
import { clearCalc, resetHave, restoreCalc, snapCalc, type CalcState } from "../../game/list";
import { $opt } from "../../shared/dom";
import { listChanged } from "../../shared/page";
import { dockCollapsed } from "../../shared/settings/dock";
import { CALC, saveCalc, savePrevCalc } from "../../shared/settings/list";
import { toast } from "../../shared/toast";
import { t } from "./texts";

export function saveList(): void {
  saveCalc();
  listChanged();
}

/** Po „Cofnij” fokus nie może zostać na znikającym komunikacie: wraca do akcji Listy (pełna strona albo dok). */
function focusListActions(): void {
  const dockAction = $opt(dockCollapsed() ? "#drail" : "#dmore");
  const target = $opt("#cclear") || dockAction || $opt("#main");
  target?.focus();
}

export function undoable(message: string, change: (calc: CalcState) => void): void {
  const snapshot = snapCalc(CALC);
  change(CALC);
  saveList();
  toast(message, {
    undo: () => {
      restoreCalc(CALC, snapshot);
      saveList();
      toast(t("toast.restored"));
      focusListActions();
    },
  });
}

/** Wyczyszczona Lista trafia też do „poprzedniej listy”, więc nie ginie nawet po zniknięciu komunikatu. */
export function clearList(): void {
  savePrevCalc(CALC);
  undoable(t("toast.cleared"), clearCalc);
}

export const resetOwned = (): void => undoable(t("toast.haveReset"), resetHave);
