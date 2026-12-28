// Menu „⋯” w nagłówku doku: wyzerowanie „mam” i wyczyszczenie Listy.
import { $opt, esc } from "../../../shared/dom";
import { icon } from "../../../shared/icons";
import { CALC } from "../../../shared/settings/list";
import { t } from "../texts";
import { clearList, resetOwned } from "../undo";

export function menu(): string {
  const { list, keep, have } = CALC;
  const canReset = Object.keys(have).length > 0;
  const canClear = list.length > 0 || keep.length > 0;
  return `<div class="menu"><button class="btn ico sm" id="dmore" aria-haspopup="menu" aria-expanded="false" aria-controls="dmenu"`
    + ` aria-label="${esc(t("list.more"))}">${icon("more", 16)}</button>
    <div class="menu-pop" id="dmenu" role="menu" hidden>
      <button role="menuitem" data-dact="reset" ${canReset ? "" : "disabled"}>${t("calc.resetHave")}</button>
      <button role="menuitem" class="danger" data-dact="clear" ${canClear ? "" : "disabled"}>${t("list.clear")}</button></div></div>`;
}

interface Menu {
  button: HTMLElement;
  box: HTMLElement;
}

/** Dok rysuje się od nowa, więc menu szukamy za każdym razem. */
function find(): Menu | null {
  const button = $opt("#dmore");
  const box = $opt("#dmenu");
  return button && box ? { button, box } : null;
}

function setOpen({ button, box }: Menu, isOpen: boolean): void {
  box.hidden = !isOpen;
  button.setAttribute("aria-expanded", String(isOpen));
}

const itemsOf = ({ box }: Menu): HTMLElement[] => [...box.querySelectorAll<HTMLElement>("button:not([disabled])")];

function onKey(event: KeyboardEvent, own: Menu): void {
  const items = itemsOf(own);
  const current = items.indexOf(document.activeElement as HTMLElement);
  switch (event.key) {
    case "Escape":
      setOpen(own, false);
      own.button.focus();
      break;
    case "ArrowDown":
      items[(current + 1) % items.length]?.focus();
      break;
    case "ArrowUp":
      items[(current - 1 + items.length) % items.length]?.focus();
      break;
    case "Tab":
      setOpen(own, false);
      return;
    default:
      return;
  }
  event.preventDefault();
}

function onAction(event: MouseEvent): void {
  const button = (event.target as Element).closest<HTMLElement>("[data-dact]");
  if (!button) return;
  if (button.dataset.dact === "clear") clearList();
  else resetOwned();
  $opt("#dmore")?.focus();
}

let isPageBound = false;

/** Klik poza menu zamyka je; jeden nasłuch na całą stronę. */
function bindPage(): void {
  if (isPageBound) return;
  isPageBound = true;
  document.addEventListener("click", ({ target }) => {
    const own = find();
    if (!own || own.box.hidden) return;
    const isInside = [own.button, own.box].some(part => part.contains(target as Node));
    if (!isInside) setOpen(own, false);
  });
}

export function bindMenu(): void {
  bindPage();
  const own = find();
  if (!own) return;
  own.button.onclick = () => {
    setOpen(own, own.box.hidden !== false);
    if (!own.box.hidden) itemsOf(own)[0]?.focus();
  };
  own.box.onkeydown = event => onKey(event, own);
  own.box.onclick = onAction;
}
