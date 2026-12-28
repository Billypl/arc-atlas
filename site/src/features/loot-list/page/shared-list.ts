// Lista z linku (#calc=…): zastępuje obecną, a poprzednią można przywrócić.
import { calcDecode, sameCalc } from "../../../game/list-link";
import { $opt, esc } from "../../../shared/dom";
import { listChanged } from "../../../shared/page";
import { CALC, loadPrevCalc, saveCalc, savePrevCalc } from "../../../shared/settings/list";
import { V, idx } from "../../../shared/view";
import { t, tn } from "../texts";
import { saveList } from "../undo";

export function importList(code: string): void {
  const { calc, bad } = calcDecode(idx, code);
  const isReplacing = CALC.list.length > 0 && !sameCalc(CALC, calc);
  if (isReplacing) savePrevCalc(CALC);
  Object.assign(CALC, calc);
  saveCalc();
  V.calcNotice = { n: calc.list.length, bad, prev: isReplacing };
  // Hash przechodzi na #list, żeby odświeżenie strony nie wczytywało listy drugi raz.
  try {
    history.replaceState(null, "", "#list");
  } catch {
    location.hash = "list";
  }
}

/** Komunikat po wczytaniu: ile pozycji, ilu nie ma w danych i przywrócenie poprzedniej listy. */
export function importNotice(): string {
  if (!V.calcNotice) return "";
  const { n: count, bad, prev } = V.calcNotice;
  const loaded = t("calc.notice", { items: `<b>${count}</b> ${tn("calc.notice.items", count)}` });
  const restore = prev ? `<button class="btn sm" id="cprev">${t("calc.notice.restore")}</button>` : "";
  const close = `<button class="btn sm" id="cnclose" aria-label="${esc(t("calc.notice.close.aria"))}">${t("calc.notice.close")}</button>`;
  return `<div class="cnote"><span>${loaded}${bad ? ` ${t("calc.notice.bad", { n: bad })}` : ""}</span>${restore}${close}</div>`;
}

export function bindImportNotice(): void {
  const close = $opt("#cnclose");
  if (close) {
    close.onclick = () => {
      V.calcNotice = null;
      listChanged();
    };
  }
  const restore = $opt("#cprev");
  if (!restore) return;
  restore.onclick = () => {
    Object.assign(CALC, { list: [], keep: [], have: {} }, loadPrevCalc());
    V.calcNotice = null;
    saveList();
  };
}
