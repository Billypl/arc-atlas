/* ---------- phone menu (⋯): the header tools as a pop-over ---------- */
import { $, $opt } from "../shared/common";
import { icon } from "../shared/icons";

const isOpen = (tools: HTMLElement): boolean => tools.classList.contains("open");

function setOpen(tools: HTMLElement, open: boolean): void {
  tools.classList.toggle("open", open);
  $("#menubtn").setAttribute("aria-expanded", String(open));
}

export function closeMenu(): void {
  const tools = $opt("#tools");
  if (tools && isOpen(tools)) setOpen(tools, false);
}

export function bindMenu(): void {
  const button = $("#menubtn");
  const tools = $("#tools");
  button.innerHTML = icon("more", 18);
  button.onclick = () => {
    const open = !isOpen(tools);
    setOpen(tools, open);
    if (open) tools.querySelector<HTMLElement>("a, button")?.focus();
  };
  document.addEventListener("click", e => {
    const target = e.target as Node;
    if (!button.contains(target) && !tools.contains(target)) closeMenu();
  });
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || !isOpen(tools)) return;
    closeMenu();
    button.focus();
  });
  // My base / Filters open their panels under the bar: the menu steps aside
  for (const id of ["#bbtn", "#fbtn"]) $(id).addEventListener("click", closeMenu);
}
