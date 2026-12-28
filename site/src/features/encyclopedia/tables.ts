// The loot tables page.
import { tableName } from "../../game/encyclopedia/drops";
import type { LootTable, TableEntry } from "../../game/encyclopedia/types";
import { $ } from "../../shared/dom";
import { el } from "../../shared/el";
import { encyclopedia } from "./data";
import { entryName, stack } from "./wording";

const SHOWN = 10;

const entryRow = (entry: TableEntry): HTMLElement => el("li", {}, `${entryName(entry)} — stack ${stack(entry)}`);

function tableCard({ id, entries }: LootTable): HTMLElement {
  const rest = entries.length - SHOWN;
  const rows = el("ul", { class: "lt-entries" },
    entries.slice(0, SHOWN).map(entryRow),
    rest > 0 && el("li", {}, `… and ${rest} more`));
  return el("div", { class: "lt-card" }, el("h3", {}, tableName(id)), entries.length > 0 && rows);
}

export function drawTables(): void {
  const { lootTables } = encyclopedia;
  const content = lootTables.length
    ? el("div", { class: "table-list" }, lootTables.map(tableCard))
    : el("p", { class: "empty" }, "No loot table data loaded.");
  $("#p-tables").replaceChildren(content);
}
