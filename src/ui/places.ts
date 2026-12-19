/* ---------- a place with ARC loot (#place-<id>): how to get in, what to break, who defends it, loot ---------- */
// places.json ładuje się dopiero tutaj. Opisy wejścia są w i18n (place.<id>.*), łup w data.json.
import type { Place, Places } from "../data/types";
import { getLang, t } from "../i18n";
import { lootList, loadEnemies, loadFailed, loading, scrollSide, sideList } from "./arcs";
import { $opt, esc, fmt, help, link, wikiUrl } from "./common";
import { bindGun, gun, gunPicker, killCells } from "./gun";
import { icon } from "./icons";
import { V, idx } from "./view";

type Key = Parameters<typeof t>[0];
let data: Places | null = null;

const arcLink = (id: string, label?: string): string => `<a class="wl" href="#arc-${id}">${esc(label ?? idx.D.arcs?.find(a => a.id === id)?.name[getLang()] ?? id)}</a>`;
/** [[Przedmiot]], [[arc:id|odmieniona nazwa]] i [[place:id|…]] w tekstach i18n. Teksty są nasze, więc HTML zostaje. */
export const rich = (s: string): string => s.replace(/\[\[(?:(arc|place):)?([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, kind: string | undefined, id: string, label?: string) =>
  kind === "arc" ? arcLink(id, label) : kind === "place" ? `<a class="wl" href="#place-${id}">${esc(label ?? id)}</a>` : link(id));

/** Kroki i zagrożenia: jeden punkt na linię; brak tekstu to pusty klucz. */
function points(id: string, kind: "how" | "danger", tag: "ol" | "ul"): string {
  const rows = t(`place.${id}.${kind}` as Key).split("\n").filter(Boolean);
  if (rows.length === 1) tag = "ul"; // jeden krok to nie kolejność
  return rows.length ? `<section class="arc-atk" aria-labelledby="pl-${kind}"><h2 id="pl-${kind}">${t(`place.${kind}`)}</h2><${tag} class="pl-steps">${rows.map(r => `<li>${rich(r)}</li>`).join("")}</${tag}></section>` : "";
}

const times = (a: number, b: number): string => a === b ? `${a}×` : `${a}–${b}×`;
type Group = [string, number, number][];
/** Przy wielu składach sama lista maszyn z zakresem sztuk; kto może nie przyjść, ma 0. */
export function mix(groups: Group[]): Group {
  const ids = [...new Set(groups.flat().map(k => k[0]))];
  return ids.map(id => {
    const n = groups.map(g => g.find(k => k[0] === id));
    return [id, Math.min(...n.map(k => k?.[1] ?? 0)), Math.max(...n.map(k => k?.[2] ?? 0))];
  });
}
const group = (g: Group): string => g.map(([id, a, b]) => `<span class="pl-m"><b>${times(a, b)}</b> ${arcLink(id)}</span>`).join(" ");
function defenders(p: Place): string {
  if (!p.guards && !p.waves) return "";
  const waves = (p.waves || []).map(w => {
    const many = w.groups.length > 3;
    const note = many ? t("place.wave.mix") : w.groups.length > 1 ? t("place.wave.one") : "";
    return `<div class="pl-wave"><h3>${t(`place.wave.${w.k}` as Key)}${note ? ` <span class="m">${note}</span>` : ""}</h3><ul>${(many ? [mix(w.groups)] : w.groups).map(g => `<li>${group(g)}</li>`).join("")}</ul></div>`;
  }).join("");
  return `<section class="arc-atk" aria-labelledby="pl-def"><h2 id="pl-def">${t("place.defenders")}</h2>
    ${p.guards ? `<p>${t("place.guards")} ${p.guards.map(g => arcLink(g)).join(", ")}</p>` : ""}${waves}</section>`;
}

/** Cele nie mają klas części jak maszyny, więc liczą się ×1. */
const target = (x: NonNullable<Place["targets"]>[number]) => ({ cls: "Normal" as const, hp: x.hp });
function targets(p: Place): string {
  if (!p.targets) return "";
  const hp = p.targets.some(x => x.hp), g = gun();
  const rows = p.targets.map((x, i) => { const [n, s] = killCells(target(x), g); return `<tr data-t="${i}"><td>${t(`place.t.${x.k}`)} <span class="arc-x">${x.n}×</span></td><td class="num"><b>${fmt(x.hp)}</b></td><td class="num k-n">${n}</td><td class="num k-s">${s}</td></tr>`; }).join("");
  return `<section class="arc-atk" aria-labelledby="pl-t"><h2 id="pl-t">${t("place.targets")}</h2>${hp ? gunPicker() : ""}
    ${hp ? `<div class="tblwrap"><table class="arc-t pl-t"><thead><tr><th>${t("place.th.target")}</th><th class="num">${t("arc.th.hp")}</th><th class="num">${t("arc.th.shots")}</th><th class="num">${t("arc.th.time")}</th></tr></thead><tbody>${rows}</tbody></table></div>`
      : `<ul>${p.targets.map(x => `<li><b>${x.n}×</b> ${t(`place.t.${x.k}`)} <span class="m">· ${t("place.noHp")}</span></li>`).join("")}</ul>`}</section>`;
}

const current = (): Place => data!.places.find(p => p.id === V.place) ?? data!.places[0];

export function renderPlace(): string {
  if (!data) return loading();
  const p = current(), info = idx.D.places?.find(x => x.id === p.id), l = getLang();
  return `<div class="arcs">${sideList(p.id)}
    <div class="arc-main">
      <header class="arc-h"><h1>${esc(p.name[l])}</h1><p class="arc-hp">${p.maps.map(m => esc(data!.maps[m][l])).join(", ")}</p></header>
      <p class="pl-lead">${rich(t(`place.${p.id}.lead` as Key))}</p>
      <div class="arc-cols pl-cols">
        <div class="arc-data">${points(p.id, "how", "ol")}${points(p.id, "danger", "ul")}</div>
        <div class="arc-data">${lootList(info?.loot || [])}${targets(p)}${defenders(p)}</div>
      </div>
      <div>${help("places", t("place.line", { v: esc(data.version) }), t("place.how.note"))}
      ${info?.wiki ? `<p><a class="btn sm" href="${wikiUrl(info.wiki)}" target="_blank" rel="noopener">${t("head.wiki")}${icon("external", 14)}</a></p>` : ""}</div>
    </div></div>`;
}

export function bindPlace(redraw: () => void): void {
  if (!data) {
    Promise.all([import("../../places.json"), loadEnemies()])
      .then(([m]) => { data = m.default as unknown as Places; if (V.view === "arcs" && V.place) redraw(); }).catch(loadFailed);
    return;
  }
  const p = current();
  document.title = `${p.name[getLang()]} · ${t("place.title")} · ARC Raiders Crafting Atlas`;
  scrollSide();
  bindGun(() => {
    for (const tr of document.querySelectorAll<HTMLElement>("tr[data-t]")) {
      const [n, s] = killCells(target(p.targets![Number(tr.dataset.t)]), gun());
      $opt(`tr[data-t="${tr.dataset.t}"] .k-n`)!.textContent = n;
      $opt(`tr[data-t="${tr.dataset.t}"] .k-s`)!.textContent = s;
    }
  });
}
