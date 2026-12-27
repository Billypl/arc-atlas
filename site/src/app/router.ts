/* ---------- adres → stan widoku → strona ---------- */
// Trasy (ui/route.ts): bez hasha strona główna; nieznany hash: „nie ma takiej strony”; #items, #items-<rodzaj>,
// #amps (katalog); #<przedmiot> (strona przedmiotu z zakładkami), #amp-<amplifikacja>, #map (mapa wszystkiego),
// #list (pełna Lista), #calc=… (Lista z linku; po wczytaniu hash przechodzi na #list), #arcs i #arc-<id> (maszyny),
// #places i #place-<id> (miejsca z łupem).
import { slug } from "../data/util";
import { gearKind } from "../features/gear/kind";
import { applyLoadout } from "../features/gear/link";
import { t } from "../i18n";
import { RECENT, noteRecent } from "../state/recent";
import { importCalc } from "../ui/calc";
import { resolve, type Route } from "../ui/route";
import { settleScroll } from "../ui/scroll";
import { toast } from "../shared/toast";
import { V, idx } from "../shared/view";
import { parseAddress } from "./address";
import { closeMenu } from "./menu";
import { show } from "./render";
import { selectTab } from "./tabs";

const PLACE = "place:";

function setView({ view, id }: Route): void {
  const isPlace = id.startsWith(PLACE);
  V.view = view;
  V.ampCur = view === "amp" ? id : null;
  V.cat = view === "items" ? id : "";
  V.miss = view === "missing" ? id : "";
  V.place = view === "arcs" && isPlace ? id.slice(PLACE.length) : "";
  V.arc = view === "arcs" && !isPlace ? id : "";
}

function setItem(name: string): void {
  if (name === V.cur) return;
  V.cur = name;
  V.uncap.clear();
  V.treeFilter = "";
  V.keepAll = false;
}

/** Zakłada dodatki z linku na broń i otwiera Uzbrojenie; hash wraca potem do samej broni. */
function openLoadout(name: string, path: string, code: string): void {
  const unknown = applyLoadout(name, code);
  selectTab("gear");
  try {
    history.replaceState(null, "", "#" + path);
  } catch { /* zostaje hash z linkiem */ }
  if (unknown) setTimeout(() => toast(t("lo.linkBad", { n: unknown })), 0);
}

/** Mapa i Lista pokazują „bieżący” przedmiot: bez otwartego żadnego to ostatnio oglądany albo Chemicals. */
function ensureItem(): void {
  if (V.cur) return;
  const recent = RECENT.find(name => idx.SLUG.get(slug(name)) === name);
  V.cur = recent || idx.SLUG.get("chemicals") || idx.NAMES[0];
}

/** Otwiera stronę spod obecnego adresu; fromTop: od góry, nawet jeśli była już oglądana. */
export function openAddress(fromTop = false): void {
  closeMenu();
  const { path, loadout, list } = parseAddress(location.hash.slice(1));
  if (list !== null) importCalc(list);
  const route = resolve(path, idx);
  setView(route);
  if (route.view === "item") {
    setItem(route.id);
    if (loadout !== null && gearKind(route.id) === "weapon") openLoadout(route.id, path, loadout);
    noteRecent(route.id);
  }
  ensureItem();
  show(route);
  settleScroll(fromTop);
}
