// The list of what is on the map: families that fold, with a switch per row.
import { FAMILIES, type Family } from "../../../game/loot-map/families";
import type { Row } from "../../../game/loot-map/types";
import { el, type Child } from "../../../shared/el";
import { showOnly, switchGroups } from "../actions";
import { glyph } from "../glyph";
import { isFound, lootMap, state } from "../state";
import { t, tn } from "../texts";
import { rowThumb } from "../thumbs";
import { isFamilyOpen, isRowOn, setFamilyOpen } from "../visibility";
import { conditionList, familyName, fullName, nameOf, variantName } from "../wording";
import { bindPopover } from "./popover";

/* ---------- a row ---------- */

function countOf({ kind, stats: { count, expected, scripted } }: Row): Child {
  if (kind === "placed") return el("span", { title: tn("list.placed", count) }, String(count));
  if (kind === "socket") return el("span", { title: tn("list.possible", count) }, String(count));
  if (scripted === count) return t("list.script", { n: count });
  const average = Math.round(expected);
  return el("span", { title: tn("list.average", count, { average }) }, `≈${average}`, el("small", {}, ` / ${count}`));
}

function tagOf({ kind, conditions }: Row): Child {
  if (!conditions) return kind === "placed" && el("small", { class: "tag" }, t("list.always"));
  const text = conditions.length > 1 ? tn("list.events", conditions.length) : conditionList(conditions);
  return el("small", { class: "tag ev", title: t("list.events.title", { names: conditionList(conditions) }) }, text);
}

/** What the row takes in: the versions of the item, or the category of an environment container. */
function noteOf({ kind, category, versions }: Row): string | null {
  if (versions) return t("list.includes", { names: versions.map(fullName).join(", ") });
  return kind === "socket" ? nameOf(category) : null;
}

function rowItem(row: Row, { shape }: Family): HTMLElement {
  const { id, color, groups, variant, versions } = row;
  const isOn = isRowOn(row);
  const src = rowThumb(row);
  const note = noteOf(row);
  const box = el("input", {
    type: "checkbox",
    checked: isOn,
    "data-key": id,
    onchange: () => switchGroups(groups, () => box.checked),
  });
  // with a picture the popover carries the note; the native title would cover it
  const name = el("span", { class: "nm", title: src ? null : (versions && note) || id },
    nameOf(row.name), variant && el("small", {}, ` ${variantName(variant)}`), tagOf(row));
  const text = el("label", { class: isOn ? "" : "off" }, box, glyph(shape, color), name, el("span", { class: "ct" }, countOf(row)));
  if (src) bindPopover(text, box, src, fullName(row), note);
  const title = t("list.only.title", { name: fullName(row) });
  const only = el("button", { class: "only", title, onclick: () => showOnly(row) }, t("list.only"));
  return el("li", {}, text, only);
}

/* ---------- a family ---------- */

/** Rows of environment containers stand under the names of their categories. */
function rowItems(rows: Row[], family: Family): HTMLElement[] {
  if (family.id !== "socket") return rows.map(row => rowItem(row, family));
  return rows.flatMap((row, i) => {
    const category = nameOf(row.category);
    const isFirst = category !== nameOf(rows[i - 1]?.category);
    return isFirst ? [el("li", { class: "cat" }, category), rowItem(row, family)] : [rowItem(row, family)];
  });
}

function heading({ id, shape }: Family, rows: Row[]): HTMLElement {
  const on = rows.filter(isRowOn).length;
  const isAllOn = on === rows.length;
  const toggle = el("button", {
    class: "map-link",
    onclick: event => {
      event.preventDefault();
      switchGroups(rows.flatMap(({ groups }) => groups), () => !isAllOn);
    },
  }, isAllOn ? t("list.none") : t("list.all"));
  return el("summary", {},
    el("i", { class: "chev", "aria-hidden": "true" }),
    glyph(shape, "var(--muted)"),
    el("span", { class: "fam-t" }, familyName(id)),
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
    id === "socket" ? nameOf(a.category).localeCompare(nameOf(b.category)) : 0;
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
