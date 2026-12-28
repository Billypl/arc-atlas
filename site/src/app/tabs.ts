/* ---------- tabs: ARIA tablist with arrow keys, Home and End ---------- */
import { gearKind } from "../features/gear/kind";
import { renderPanel } from "../shared/page";
import { TABS, saveTab, type Tab } from "../shared/settings/tab";
import { $ } from "../shared/dom";
import { V } from "../shared/view";

// Zakładka „Uzbrojenie” jest tylko dla broni i modów: wybrana na innym przedmiocie pokazuje Przegląd,
// ale zostaje zapamiętana na następną broń.
const isAvailable = (tab: Tab): boolean => tab !== "gear" || !!gearKind(V.cur);

export const currentTab = (): Tab => isAvailable(V.tab) ? V.tab : "overview";

const tabButtons = (): NodeListOf<HTMLElement> => document.querySelectorAll<HTMLElement>(".tab");

export function paintTabs(): void {
  const current = currentTab();
  for (const button of tabButtons()) {
    const selected = button.dataset.tab === current;
    button.hidden = !isAvailable(button.dataset.tab as Tab);
    button.setAttribute("aria-selected", String(selected));
    button.tabIndex = selected ? 0 : -1;
  }
  $("#panel").setAttribute("aria-labelledby", "tab-" + current);
}

export function selectTab(tab: Tab): void {
  V.tab = tab;
  saveTab(tab);
}

function showTab(tab: Tab): void {
  selectTab(tab);
  paintTabs();
  renderPanel();
}

/** Zakładka, na którą przechodzi klawisz, albo null, gdy to nie klawisz nawigacji. */
function tabForKey(key: string): Tab | null {
  const tabs = TABS.filter(isAvailable);
  const at = tabs.indexOf(currentTab());
  switch (key) {
    case "ArrowRight":
      return tabs[(at + 1) % tabs.length];
    case "ArrowLeft":
      return tabs[(at - 1 + tabs.length) % tabs.length];
    case "Home":
      return tabs[0];
    case "End":
      return tabs[tabs.length - 1];
    default:
      return null;
  }
}

export function bindTabs(): void {
  for (const button of tabButtons()) {
    button.onclick = () => showTab(button.dataset.tab as Tab);
    button.onkeydown = e => {
      const next = tabForKey(e.key);
      if (!next) return;
      e.preventDefault();
      showTab(next);
      $(`#tab-${next}`).focus();
    };
  }
}
