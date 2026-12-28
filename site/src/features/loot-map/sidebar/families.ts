// The list of what is on the map: families that fold, with a switch per row.
import { FAMILIES, type Family } from "../../../game/loot-map/families";
import { fullName, label } from "../../../game/loot-map/names";
import { conditionName } from "../../../game/loot-map/object-names";
import type { Row } from "../../../game/loot-map/types";
import { el, type Child } from "../../../shared/el";
import { showOnly, switchGroups } from "../actions";
import { glyph } from "../glyph";
import { isFound, lootMap, state } from "../state";
import { rowThumb } from "../thumbs";
import { isFamilyOpen, isRowOn, setFamilyOpen } from "../visibility";
import { bindPopover } from "./popover";

/* ---------- a row ---------- */

function countOf({ kind, stats: { count, expected, scripted } }: Row): Child {
  if (kind === "placed") return el("span", { title: `${count} placed every round` }, String(count));
  if (kind === "socket") return el("span", { title: `${count} possible spots` }, String(count));
  if (scripted === count) return `${count} · script`;
  const average = Math.round(expected);
  const title = `${count} spawners; about ${average} appear on average`;
  return el("span", { title }, `≈${average}`, el("small", {}, ` / ${count}`));
}

function tagOf({ kind, conditions }: Row): Child {
  if (!conditions) return kind === "placed" && el("small", { class: "tag" }, "always");
  const names = conditions.map(conditionName);
  const text = names.length > 1 ? `${names.length} events` : names[0];
  return el("small", { class: "tag ev", title: `Only during ${names.join(", ")}` }, text);
}

function rowItem(row: Row, { shape }: Family): HTMLElement {
  const { id, kind, category, color, groups, variant, title } = row;
  const isOn = isRowOn(row);
  const src = rowThumb(row);
  const box = el("input", {
    type: "checkbox",
    checked: isOn,
    "data-key": id,
    onchange: () => switchGroups(groups, () => box.checked),
  });
  // with a picture the popover carries the "Includes: …" line; the native title would cover it
  const name = el("span", { class: "nm", title: src ? null : title || id },
    row.label, variant && el("small", {}, ` ${variant}`), tagOf(row));
  const text = el("label", { class: isOn ? "" : "off" }, box, glyph(shape, color), name, el("span", { class: "ct" }, countOf(row)));
  if (src) {
    const note = title ?? (kind === "socket" ? label(category) : null);
    bindPopover(text, box, src, fullName({ name: { en: row.label }, variant }), note);
  }
  const only = el("button", { class: "only", title: `Show only ${row.label}`, onclick: () => showOnly(row) }, "only");
  return el("li", {}, text, only);
}

/* ---------- a family ---------- */

/** Rows of environment containers stand under the names of their categories. */
function rowItems(rows: Row[], family: Family): HTMLElement[] {
  if (family.id !== "socket") return rows.map(row => rowItem(row, family));
  return rows.flatMap((row, i) => {
    const category = label(row.category);
    const isFirst = category !== label(rows[i - 1]?.category);
    return isFirst ? [el("li", { class: "cat" }, category), rowItem(row, family)] : [rowItem(row, family)];
  });
}

function heading({ shape, title }: Family, rows: Row[]): HTMLElement {
  const on = rows.filter(isRowOn).length;
  const isAllOn = on === rows.length;
  const toggle = el("button", {
    class: "link",
    onclick: event => {
      event.preventDefault();
      switchGroups(rows.flatMap(({ groups }) => groups), () => !isAllOn);
    },
  }, isAllOn ? "none" : "all");
  return el("summary", {},
    el("i", { class: "chev", "aria-hidden": "true" }),
    glyph(shape, "var(--muted)"),
    el("span", { class: "fam-t" }, title),
    el("span", { class: "fam-n" }, `${on}/${rows.length}`),
    toggle);
}

function section(family: Family, rows: Row[]): HTMLElement {
  const { id } = family;
  // the search opens every family with matches, and that is not remembered
  const isSearch = !!state.query;
  const list = el("ul", { class: "groups" }, rowItems(rows, family));
  const box = el("details", { class: `fam ${id}`, open: isSearch || isFamilyOpen(id) }, heading(family, rows), list);
  box.addEventListener("toggle", () => {
    if (!state.query) setFamilyOpen(id, box.open);
  });
  return box;
}

/** Environment containers go by category, then the most common first. */
function sorted(rows: Row[], { id }: Family): Row[] {
  const byCategory = (a: Row, b: Row): number =>
    id === "socket" ? label(a.category).localeCompare(label(b.category)) : 0;
  return rows.toSorted((a, b) => byCategory(a, b) || b.stats.count - a.stats.count);
}

/** The rows that have a spot on the open map. */
export const presentRows = (): Row[] => lootMap.rows.filter(({ stats }) => stats.count);

/** Families with at least one row that matches the search. */
export function familyList(): HTMLElement[] {
  const found = presentRows().filter(({ groups }) => groups.some(isFound));
  return FAMILIES.flatMap(family => {
    const rows = found.filter(row => row.family === family.id);
    return rows.length ? [section(family, sorted(rows, family))] : [];
  });
}
