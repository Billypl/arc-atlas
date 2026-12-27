import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './style.css';
import { SOCKET_NAMES, CLASS_NAMES, CONDITION_NAMES } from './names.js';
import { openViewer, viewerPop } from './viewer.js';

// the item pages: this page is served under /loot/ of the same site
const ATLAS = '../';

// Map in units of the in-game map square: (0,0)–(S,S) = DA_*_MapWidgetMetaData (WorldPosition, WorldSize).
const S = 1000;
// ordered for contrast between neighbours: the first six are the ones a family usually needs
const PALETTE = ['#f2b544', '#4fb3e8', '#ef5b4c', '#7bd389', '#c58cf2', '#5ee0d0', '#f29f5c', '#f28cb1', '#a3b4ff',
  '#d7e86a', '#ff6f91', '#9be3ff', '#ffd28a', '#b0f2a0', '#e0a3ff', '#6fd1a6', '#ff9e7a', '#8fa8c8', '#f7e07a', '#c9c9c9'];
// Families: the marker shape says what kind of thing it is, the colour tells items inside a family apart.
// `on` = visible on first visit; the start view stays calm and the player switches on what they look for.
const FAMILIES = [
  { id: 'cache', title: 'Caches', shape: 'diamond', on: true },
  { id: 'container', title: 'Raider containers', shape: 'square', on: true },
  { id: 'arc', title: 'ARC machines', shape: 'triangle', on: false },
  { id: 'husk', title: 'ARC husks', shape: 'triangle-down', on: false }, // a downed machine: the ARC triangle upside down
  { id: 'buried', title: 'Buried and snow piles', shape: 'circle', on: false },
  { id: 'station', title: 'Stations and lockers', shape: 'plus', on: false },
  { id: 'socket', title: 'Environment containers', shape: 'dot', on: false },
];
// colours players learn: the common items are pinned, the rest hash into the palette
const ITEM_COLOR = {
  'Raider Cache': '#f2b544', 'First Wave Cache': '#f29f5c',
  'Medical Bag': '#ef5b4c', 'Ammo Box': '#4fb3e8', 'Weapon Case': '#c58cf2', 'Worn Backpack': '#7bd389',
  'Grenade Tube': '#f29f5c', 'Raider Weapons Rack': '#5ee0d0', 'Basket of Fruit': '#f28cb1',
  'Wasp Husk': '#f2b544', 'Rocketeer Husk': '#ef5b4c', 'Baron Husk': '#c58cf2',
  'ARC Courier': '#5ee0d0', 'Crashed ARC Probe': '#ef5b4c', 'Field Depot': '#4fb3e8',
};
const itemColor = (name) => ITEM_COLOR[name]
  ?? PALETTE[[...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % PALETTE.length];
const FAM = Object.fromEntries(FAMILIES.map((f) => [f.id, f]));
// first match wins (order differs from the display order on purpose: lockers before ARC machines)
const CLASSIFY = [['cache', /Cache/], ['container', /SocketContainer_(Raider|Rsr)|WalkerPayload_Dynamic/], ['husk', /Husk/],
  ['buried', /Buried|Snowpile|StackingBox/], ['station', /Locker|Closet|Colony|Delivery|CardReader|InteractableCore/], ['arc', /./]];
const familyOf = (g) => (g.kind === 'socket' ? 'socket' : CLASSIFY.find(([, rx]) => rx.test(g.id))[0]);
// spawners with several possible points draw their fan of points only from this zoom (or when selected)
const FAN_ZOOM = 1;
// not rounds a player can be in: the tutorial, editor-only layers, a gate condition and a loot-activity layer
// (they keep no or a handful of spawners); spots that exist only there are left out
const HIDDEN_ROUND = /^(FTUE|LockedGate_Condition|LaunchTowerLoot)$|EditorOnly|^Online\./;
// event versions of an item that take the item's place in some rounds (First Wave caches replace Raider Caches
// in Turbulence) — listed under the base item
const ITEM_ALIAS = { 'First Wave Cache': 'Raider Cache' };
// only these suffixes mark an event version; others (high tier, small, medium) hold different loot and stay apart
const EVENT_VARIANTS = new Set(['winter', 'self-destruct', 'First Wave', 'stunning']);

const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
  return e;
};
const label = (n) => (n && (n.en || n.pl)) || '?';
const gname = (g) => (g ? label(g.name) + (g.variant ? ` (${g.variant})` : '') : '?');
const pct = (p) => (p >= 0.995 ? '100%' : p < 0.01 ? '<1%' : `${Math.round(p * 100)}%`);
const condName = (r) => CONDITION_NAMES[r] ?? r.replace(/([a-z])([A-Z])/g, '$1 $2');

// v2 keys: the family defaults replaced the old "everything on" default
const saved = (key, init) => {
  const raw = localStorage.getItem(key);
  return new Set(raw ? JSON.parse(raw) : init);
};
const store = {
  get off() { return saved('off2', []); },
  set off(s) { localStorage.setItem('off2', JSON.stringify([...s])); },
  get seen() { return saved('seen2', []); },
  set seen(s) { localStorage.setItem('seen2', JSON.stringify([...s])); },
  get open() { return saved('open', FAMILIES.filter((f) => f.on).map((f) => f.id)); },
  set open(s) { localStorage.setItem('open', JSON.stringify([...s])); },
};

// loot = index into lootItems while the map shows the containers that can hold one item (search by item)
const state = { index: [], mapId: null, data: null, level: 0, q: '', loot: null, selected: null, off: null, open: store.open };
// Items that can appear in socket containers (scripts/import_data.py → data/items.json): {ids, name{en,pl}, rarity,
// icon}; a socket group's `can` lists indices into it. From the items' own StaticLootPlacement: possible, no odds.
// Raider containers (Ammo Box, Medical Bag …) are not covered: their tables are cooked out of the client.
let lootItems = [];

// ---------- marker shapes (canvas markers and the SVG glyphs in the sidebar share the geometry) ----------
function shapePts(shape, x, y, r) {
  const poly = (n, rot, k) => Array.from({ length: n }, (_, i) => {
    const a = rot + (i * 2 * Math.PI) / n;
    return [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k];
  });
  switch (shape) {
    case 'diamond': return poly(4, -Math.PI / 2, 1.3);
    case 'square': return poly(4, Math.PI / 4, 1.2);
    case 'triangle': return poly(3, -Math.PI / 2, 1.4).map(([px, py]) => [px, py + r * 0.15]);
    case 'triangle-down': return poly(3, Math.PI / 2, 1.4).map(([px, py]) => [px, py - r * 0.15]);
    case 'plus': {
      const a = r * 1.15, b = r * 0.45;
      return [[-b, -a], [b, -a], [b, -b], [a, -b], [a, b], [b, b], [b, a], [-b, a], [-b, b], [-a, b], [-a, -b], [-b, -b]]
        .map(([dx, dy]) => [x + dx, y + dy]);
    }
    default: return null; // circle / dot
  }
}
L.Canvas.include({
  _updateShape(layer) {
    if (!this._drawing || layer._empty()) return;
    const ctx = this._ctx;
    ctx.beginPath();
    shapePts(layer.options.shape, layer._point.x, layer._point.y, Math.max(layer._radius, 1))
      .forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    this._fillStroke(ctx, layer);
  },
});
const ShapeMarker = L.CircleMarker.extend({
  _updateBounds() {
    const r = this._radius * 1.5 + this._clickTolerance();
    this._pxBounds = new L.Bounds(this._point.subtract([r, r]), this._point.add([r, r]));
  },
  _updatePath() {
    if (shapePts(this.options.shape, 0, 0, 1)) this._renderer._updateShape(this);
    else L.CircleMarker.prototype._updatePath.call(this);
  },
});
const marker = (latlng, opts) => new ShapeMarker(latlng, opts);

const SVG = 'http://www.w3.org/2000/svg';
function glyph(shape, color) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('class', 'glyph');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.setProperty('--c', color);
  const pts = shapePts(shape, 8, 8, 5);
  const e = document.createElementNS(SVG, pts ? 'polygon' : 'circle');
  if (pts) e.setAttribute('points', pts.map((p) => p.join(',')).join(' '));
  else for (const [k, v] of [['cx', 8], ['cy', 8], ['r', shape === 'dot' ? 3 : 5.5]]) e.setAttribute(k, v);
  svg.append(e);
  return svg;
}

// ---------- Leaflet map ----------
const map = L.map('map', {
  crs: L.CRS.Simple, minZoom: -1.5, maxZoom: 4, zoomSnap: 0.25, zoomDelta: 0.5, attributionControl: false,
  zoomControl: false, maxBoundsViscosity: 0.9,
});
// bottom-right cluster: 'show whole map', zoom
const wholeCtl = L.control({ position: 'bottomright' });
wholeCtl.onAdd = () => {
  const b = el('a', { class: 'whole', href: '#', role: 'button', title: 'Show whole map', 'aria-label': 'Show whole map',
    onclick: (e) => { e.preventDefault(); showWhole(); } });
  b.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
  const bar = el('div', { class: 'leaflet-bar' }, b);
  L.DomEvent.disableClickPropagation(bar);
  return bar;
};
wholeCtl.addTo(map);
L.control.zoom({ position: 'bottomright' }).addTo(map);
// level switcher: a vertical stack in physical order (top level on top), above the zoom buttons
const levelCtl = L.control({ position: 'bottomright' });
levelCtl.onAdd = () => {
  const box = el('div', { id: 'levels', class: 'leaflet-bar levels', role: 'radiogroup', 'aria-label': 'Map level', hidden: true });
  L.DomEvent.disableClickPropagation(box);
  return box;
};
levelCtl.addTo(map);
// names the level while not on the top one, so a lower level is never mistaken for the surface
const levelBanner = el('div', { class: 'level-banner', hidden: true });
map.getContainer().append(levelBanner);
// a message in the middle of the map (empty map, unknown map in the URL); clicks on it do not reach the map
const mapMsg = el('div', { class: 'mapmsg', role: 'status', hidden: true });
L.DomEvent.disableClickPropagation(mapMsg);
L.DomEvent.disableScrollPropagation(mapMsg);
map.getContainer().append(mapMsg);
let toastTimer;
function toast(text) {
  const t = $('#toast') ?? el('div', { id: 'toast', class: 'toast', role: 'status' });
  map.getContainer().append(t);
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
}
// on touch screens the hit area around a marker is about 44 px wide (the drawn marker stays small)
const renderer = L.canvas({ padding: 0.5, tolerance: matchMedia('(pointer: coarse)').matches ? 16 : 5 });
const imageLayer = L.layerGroup().addTo(map);
const lineLayer = L.layerGroup().addTo(map);
const pointLayer = L.layerGroup().addTo(map);
map.on('click', () => select(null));
let fansShown = null;
map.on('zoomend', () => {
  if (state.data && (map.getZoom() >= FAN_ZOOM) !== fansShown) draw(visibleSpawners());
});

function ll(p) {
  const { pos, size } = state.data.widget;
  return [-((p[1] - pos[1]) / size[1]) * S, ((p[0] - pos[0]) / size[0]) * S];
}
const rectBounds = (r) => [[-(r[1] + r[3]) * S, r[0] * S], [-r[1] * S, (r[0] + r[2]) * S]];

// ---------- object thumbnails (scripts/thumbs.sh → public/thumbs/<group id>.webp) ----------
// index.json lists the groups that have a picture, so nothing ever requests a missing file
let thumbIds = new Set();
const loadThumbs = () => fetch('thumbs/index.json').then((r) => (r.ok ? r.json() : []))
  .then((ids) => { thumbIds = new Set(ids); }).catch(() => {});
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// a group's own picture; a row shows its base version (the Raider Cache, not the winter or self-destruct one)
const thumbOf = (g) => (g && thumbIds.has(g.id) ? `thumbs/${g.id}.webp` : null);
const eventRank = (g) => (g.variant || ITEM_ALIAS[label(g.name)] ? 1 : 0);
const itemThumb = (it) => thumbOf([...it.groups].sort((a, b) => eventRank(a) - eventRank(b)).find((g) => thumbIds.has(g.id)));
const thumbImg = (src, cls) => el('img', { class: cls, src, alt: '', width: 128, height: 128, decoding: 'async' });

// sidebar popover: one shared card beside the hovered or focused row
const tip = el('div', { class: 'thumbtip', 'aria-hidden': 'true', hidden: true });
document.body.append(tip);
let tipFor = null;
function showTip(anchor, src, name, sub) {
  tipFor = anchor;
  tip.replaceChildren(...[thumbImg(src, 'thumb'), el('b', {}, name), sub && el('small', {}, sub)].filter(Boolean));
  tip.hidden = false;
  const r = anchor.getBoundingClientRect();
  const w = tip.offsetWidth, h = tip.offsetHeight;
  let x = r.right + 10, y = r.top + r.height / 2 - h / 2;
  if (x + w > innerWidth - 8) { // no room beside the sidebar (phone layout): above the row, else below
    x = Math.max(8, Math.min(innerWidth - w - 8, r.left + 24));
    y = r.top - h - 6 >= 8 ? r.top - h - 6 : r.bottom + 6;
  }
  tip.style.left = `${x}px`;
  tip.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, y))}px`;
}
function hideTip(anchor) {
  if (anchor && anchor !== tipFor) return;
  tip.hidden = true;
  tipFor = null;
}

$('.kicker').replaceChildren(el('a', { href: ATLAS }, 'Crafting Atlas'), ' · loot map');

// ---------- data ----------
async function loadIndex() {
  const thumbsReady = loadThumbs();
  const itemsReady = fetch('data/items.json').then((r) => (r.ok ? r.json() : [])).catch(() => []);
  state.index = await (await fetch('data/index.json')).json();
  await thumbsReady;
  lootItems = await itemsReady;
  await applyHash();
}

// ---------- URL state ----------
// #<map>/@<x>,<y>,<zoom>/l=<level>&s=<spawner>&p=<group>.<point>&f=<items on>&q=<search>&i=<loot item>
//   x, y: the view centre in game metres; l only off the first level; s or p = the open card; f only when the
//   categories differ from the defaults (indices into the map's sidebar rows, base 36, '-' = none); q = search;
//   i = the item whose containers are shown (its first asset id without DA_Item_).
// Old links (#<map>, #<map>/<round>) still work: segments without '@' or '=' are ignored.
// Pan/zoom/filters replace the history entry; opening a card pushes one, so Back closes it.
const UAID = /^ActorSpawner_UAID_/;
function parseHash(h = location.hash) {
  const [m, ...rest] = h.slice(1).split('/');
  const out = { map: decodeURIComponent(m || ''), view: null, ps: new URLSearchParams() };
  for (const seg of rest) {
    if (seg.startsWith('@')) {
      const v = seg.slice(1).split(',').map(Number);
      if (v.length === 3 && v.every(Number.isFinite)) out.view = v;
    } else if (seg.includes('=')) out.ps = new URLSearchParams(seg);
  }
  return out;
}
const gameXY = (c) => {
  const { pos, size } = state.data.widget;
  return [pos[0] + (c.lng / S) * size[0], pos[1] - (c.lat / S) * size[1]];
};
function filterCode() {
  const its = state.data.items;
  if (its.every((it) => itemOn(it) === FAM[it.family].on)) return null;
  const on = its.flatMap((it, i) => (itemOn(it) ? [i.toString(36)] : []));
  return on.length ? on.join('.') : '-';
}
function applyFilterCode(code) {
  const on = new Set(code === '-' ? [] : code.split('.').map((v) => parseInt(v, 36)));
  const off = state.off;
  state.data.items.forEach((it, i) => it.groups.forEach((g) => (on.has(i) ? off.delete(g.id) : off.add(g.id))));
  store.off = off;
}
function hashFor() {
  const [x, y] = gameXY(map.getCenter());
  const ps = new URLSearchParams();
  if (state.level) ps.set('l', state.level);
  const sel = state.selected;
  if (sel?.type === 'spawner') ps.set('s', sel.id.replace(UAID, '~'));
  if (sel?.type === 'point') ps.set('p', `${sel.group}.${sel.i}`);
  const f = filterCode();
  if (f != null) ps.set('f', f);
  if (state.q) ps.set('q', state.q);
  if (state.loot != null) ps.set('i', lootItems[state.loot].ids[0].replace(/^DA_Item_/, ''));
  return `#${state.mapId}/@${Math.round(x / 100)},${Math.round(y / 100)},${+map.getZoom().toFixed(2)}${ps.size ? `/${ps}` : ''}`;
}
let lastHash = null;
function writeHash(mode = 'replace') {
  if (!state.data) return;
  const h = hashFor();
  if (h === location.hash && mode !== 'push') return;
  lastHash = h;
  const st = { app: true, card: !!state.selected };
  if (mode === 'push') history.pushState(st, '', h);
  else history.replaceState({ ...history.state, ...st }, '', h);
}
function selFromParams(ps) {
  const d = state.data;
  let sel = null, gid = null;
  if (ps.has('s')) {
    const id = ps.get('s').replace(/^~/, 'ActorSpawner_UAID_');
    const s = d.spawners.find((x) => x.id === id);
    if (s && d.groupById.has(s.group)) {
      sel = { type: 'spawner', id, pool: s.activities[0]?.pool ?? null };
      gid = s.group;
    }
  } else if (ps.has('p')) {
    const v = ps.get('p'), k = v.lastIndexOf('.');
    const g = d.groupById.get(v.slice(0, k)), i = +v.slice(k + 1);
    if (g && g.points[i]) { sel = { type: 'point', group: g.id, i }; gid = g.id; }
  }
  // a shared spot whose category this browser hides: show that category
  const it = gid && d.items.find((x) => x.ids.includes(gid));
  if (it && !itemOn(it)) { for (const g of it.groups) state.off.delete(g.id); store.off = state.off; }
  return sel;
}
// mode 'load': everything in the hash (start-up, a hash typed or followed); 'pop': Back/Forward between our own
// entries: only the card and the level (filters and the view stay as the player left them)
async function applyHash(mode = 'load') {
  lastHash = location.hash;
  const h = parseHash();
  const known = state.index.some((m) => m.map === h.map);
  const id = known ? h.map : (state.mapId ?? state.index[0].map);
  if (id !== state.mapId) { await loadMap(id); mode = 'load'; } // loadMap fits the whole map
  if (known) {
    const lv = +h.ps.get('l') || 0;
    state.level = lv < state.data.layers.length ? lv : 0;
    if (mode === 'load') {
      if (h.ps.has('f')) applyFilterCode(h.ps.get('f'));
      state.q = h.ps.get('q') ?? '';
      $('#q').value = state.q;
      const li = h.ps.get('i');
      const k = li ? lootItems.findIndex((x) => x.ids.includes(`DA_Item_${li}`)) : -1;
      state.loot = k >= 0 ? k : null;
      if (h.view) map.setView(ll([h.view[0] * 100, h.view[1] * 100]), h.view[2], { animate: false });
    }
    state.selected = selFromParams(h.ps);
  }
  renderLevels();
  drawImages();
  refresh();
  if (h.map && !known) toast(`There is no map called “${h.map}”. Showing ${label(state.index.find((m) => m.map === id).name)}.`);
}
window.addEventListener('popstate', (e) => {
  if (viewerPop()) { writeHash(); return; } // Back closed the full-screen picture
  if (!state.index.length || !e.state?.app) return; // a hand-made hash: hashchange handles it
  applyHash('pop');
});
window.addEventListener('hashchange', () => {
  if (state.index.length && location.hash !== lastHash) applyHash('load');
});
let viewTimer;
map.on('moveend', () => { clearTimeout(viewTimer); viewTimer = setTimeout(() => writeHash(), 300); });

async function loadMap(mapId) {
  const [d, floors, sections] = await Promise.all([
    fetch(`data/${mapId}.json`).then((r) => r.json()),
    fetch(`data/${mapId}.floors.json`).then((r) => r.json()).catch(() => ({})), // not measured for every map
    fetch(`data/${mapId}.sections.json`).then((r) => r.json()).catch(() => []), // indoor spots with a cut-open building
  ]);
  d.floors = floors;
  d.sections = new Set(sections);
  prepare(d);
  state.mapId = mapId;
  state.data = d;
  state.level = 0;
  state.selected = null;
  // groups seen for the first time get their family's default visibility
  const off = store.off, seen = store.seen;
  for (const g of d.groups) {
    if (seen.has(g.id)) continue;
    seen.add(g.id);
    if (!FAM[g.family].on) off.add(g.id);
  }
  // every category hidden (the 'none' links) is not worth restoring: an empty map with no message
  if (d.groups.every((g) => off.has(g.id))) for (const g of d.groups) if (FAM[g.family].on) off.delete(g.id);
  store.off = off;
  store.seen = seen;
  state.off = off;
  renderMaps();
  renderLevels();
  drawImages();
  fit();
  refresh();
}

// class name → readable name for groups the game gives no display name (BP_Rsr_WeaponsRack_01_Dynamic → Raider Weapons Rack)
const humanize = (id) => id.replace(/^BP_/, '').replace(/^(SocketContainer|SalvageContainer)_/, '').replace(/_C$/, '')
  .replace(/^BuriedDetectableItem_/, 'Buried_').replace(/^Rsr_/, 'Raider_').replace(/SpawnItem/, 'Item')
  .split('_').filter((t) => !/^(\d+|[A-Z]|Dynamic|WA)$/.test(t)).join(' ')
  .replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
// variants sharing an in-game name (e.g. two "Ammo Crates") — suffix derived from the class name
const VARIANT = [[/SelfDestruct/, 'self-destruct'], [/Snow|Winter/, 'winter'], [/FirstWave/, 'First Wave'],
  [/HighTier|DynamicHigh/, 'high tier'], [/Stunning/, 'stunning'], [/Medium/, 'medium'], [/Small/, 'small']];

function prepare(d) {
  const color = new Map();
  // the importer falls back to the bare class name ("Rsr WeaponsRack 01 Dynamic"); tidy those too
  const rawName = (id) => id.replace(/^BP_(SocketContainer_|SalvageContainer_)?/, '').replace(/_C$/, '').replace(/_/g, ' ');
  for (const g of d.groups) {
    const named = g.kind === 'socket' ? SOCKET_NAMES.find(([rx]) => rx.test(g.tag?.split('.').slice(3).join('.') ?? ''))
      : !g.name?.pl && CLASS_NAMES.find(([rx]) => rx.test(g.id));
    if (named) g.name = { ...g.name, en: named[1] };
    else if ((!g.name?.pl && !g.name?.en) || label(g.name) === rawName(g.id)) g.name = { en: humanize(g.id) };
  }
  // parts of one environment object share a name on purpose (a counter with five lids): no variant suffix
  const byName = new Map();
  for (const g of d.groups) if (g.kind !== 'socket') byName.set(label(g.name), [...(byName.get(label(g.name)) || []), g]);
  for (const gs of byName.values()) {
    if (gs.length < 2) continue;
    for (const g of gs) g.variant = VARIANT.find(([rx]) => rx.test(g.id))?.[1] ?? null;
    const plain = gs.filter((g) => !g.variant);
    if (plain.length > 1) for (const g of plain) g.variant = g.id.replace(/^BP_/, '').replace(/_/g, ' '); // no known suffix — class name
  }
  // colour: fixed per item name, the same on every map (variants of one item share it); sockets per category
  const cats = [...new Set(d.groups.filter((g) => g.kind === 'socket').map((g) => label(g.category)))].sort();
  for (const g of d.groups) {
    g.family = familyOf(g);
    g.color = g.kind === 'socket' ? PALETTE[(cats.indexOf(label(g.category)) + 3) % PALETTE.length]
      : itemColor(ITEM_ALIAS[label(g.name)] ?? label(g.name));
    color.set(g.id, g.color);
  }
  d.groupById = new Map(d.groups.map((g) => [g.id, g]));
  d.poolById = new Map(d.pools.map((p) => [p.id, p]));
  for (const s of d.spawners) {
    s.types.sort((a, b) => b.w - a.w);
    s.group = s.types[0].group;
    const pts = s.points.length ? s.points : [s.pos];
    s.center = [0, 1, 2].map((k) => pts.reduce((a, p) => a + p[k], 0) / pts.length);
  }
  d.items = buildItems(d);
  prepareRounds(d);
}

// ---------- rounds ----------
// All map conditions on one map. Each spot knows the rounds it can appear in and its chance in each; the map shows
// the chance in a normal round (or the best one for spots that exist only under a condition).
function chanceIn(s, r) {
  if (s.layer && s.layer !== r) return 0;
  return 1 - s.activities.filter((a) => a.rounds.includes(r)).reduce((q, a) => q * (1 - a.p), 1);
}
function prepareRounds(d) {
  d.playerRounds = d.rounds.filter((r) => !HIDDEN_ROUND.test(r));
  for (const s of d.spawners) {
    if (!s.activities.length) { // script / quest spawner: present whenever its layer is
      s.byRound = null;
      s.when = s.layer ? (HIDDEN_ROUND.test(s.layer) ? [] : [s.layer]) : d.playerRounds;
      continue;
    }
    s.byRound = new Map(d.playerRounds.map((r) => [r, chanceIn(s, r)]).filter(([, p]) => p > 0));
    s.when = [...s.byRound.keys()];
  }
  // event versions of one item stand on the same spot (Raider Cache, its winter and self-destruct versions): one
  // marker per item and spot, carrying the others as alts
  const itemOf = new Map(d.items.flatMap((it) => it.ids.map((id) => [id, it])));
  const stacks = new Map();
  for (const s of d.spawners) {
    if (!s.when.length) continue;
    const k = `${itemOf.get(s.group)?.id}|${s.pos.map((v) => Math.round(v / 100)).join(',')}`; // versions share the actor spot, not the fan
    stacks.set(k, [...(stacks.get(k) || []), s]);
  }
  d.shown = [];
  for (const st of stacks.values()) {
    const std = (s) => s.byRound?.get('Standard') ?? (s.byRound ? 0 : 0.5);
    st.sort((a, b) => std(b) - std(a));
    const [s, ...alts] = st;
    s.alts = alts;
    const rounds = new Set(st.flatMap((x) => x.when));
    s.whenAll = d.playerRounds.filter((r) => rounds.has(r));
    if (st.some((x) => x.byRound)) {
      s.byRoundAll = new Map(s.whenAll.map((r) => [r, 1 - st.reduce((q, x) => q * (1 - (x.byRound?.get(r) ?? 0)), 1)]));
      s.p = s.byRoundAll.get('Standard') ?? Math.max(...s.byRoundAll.values());
    } else s.p = null;
    d.shown.push(s);
  }
}
const pointOk = (p) => !p[3] || !HIDDEN_ROUND.test(p[3]);
// null = every round; otherwise a short phrase for the tooltip and the card
function whenText(rs) {
  const all = state.data.playerRounds;
  if (!rs.length || rs.length >= all.length) return null;
  if (rs.includes('Standard')) return `not during ${all.filter((r) => !rs.includes(r)).map(condName).join(', ')}`;
  return `only during ${rs.map(condName).join(', ')}`;
}
const eventOnly = (rs) => !rs.includes('Standard') && rs.length < state.data.playerRounds.length;

// Sidebar rows. Groups with one name (after ITEM_ALIAS) that never appear in the same round are versions of one
// item swapped by round events (Raider Cache → winter / self-destruct / First Wave): one row, one toggle.
// Groups that coexist in a round stay apart (Ammo Box vs Ammo Box high tier hold different loot).
function buildItems(d) {
  const EVERY = '*every*';
  const rounds = new Map(); // group id → Set of rounds it appears in
  const add = (id, r) => rounds.set(id, (rounds.get(id) || new Set()).add(r));
  for (const s of d.spawners) {
    if (s.layer) add(s.group, s.layer);
    else if (!s.activities.length) add(s.group, EVERY);
    else for (const a of s.activities) for (const r of a.rounds) add(s.group, r);
  }
  for (const g of d.groups) if (g.kind !== 'spawn') for (const p of g.points) add(g.id, p[3] || EVERY);
  const disjoint = (a, b) => {
    const ra = rounds.get(a.id) || new Set(), rb = rounds.get(b.id) || new Set();
    if (ra.has(EVERY) || rb.has(EVERY)) return false;
    for (const r of ra) if (rb.has(r)) return false;
    return true;
  };
  const items = [];
  const byKey = new Map();
  for (const g of d.groups) {
    const name = ITEM_ALIAS[label(g.name)] ?? label(g.name);
    const key = g.kind === 'socket' ? `socket|${label(g.category)}|${name}` : `${g.kind}|${g.family}|${name}`;
    const cands = byKey.get(key) || [];
    // event versions join the item; a base (no suffix) joins its event versions; anything else stays its own row
    const mergeable = (x) => !x.variant || EVENT_VARIANTS.has(x.variant) || ITEM_ALIAS[label(x.name)];
    // mesh variants of one object (BP_HarvesterLocker, _01_B, _02_A …) are the same thing to a player
    const model = (x) => x.id.replace(/(_\d+|_[A-Z])+$/, '');
    let it = g.kind === 'socket' ? cands[0] // parts of one object (lids, drawers, doors) — always one row
      : cands.find((c) => c.groups.every((m) => model(m) === model(g)))
        ?? (mergeable(g) ? cands.find((c) => c.groups.every((m) => mergeable(m) && disjoint(m, g))) : null);
    if (!it) {
      it = { id: g.id, name, family: g.family, kind: g.kind, category: g.category, color: g.color, groups: [] };
      cands.push(it);
      byKey.set(key, cands);
      items.push(it);
    }
    it.groups.push(g);
  }
  for (const it of items) {
    // mesh variants stand side by side (counts add up); event versions replace each other (counts do not)
    const m0 = it.groups[0].id.replace(/(_\d+|_[A-Z])+$/, '');
    it.coexist = it.kind === 'socket' || it.groups.every((g) => g.id.replace(/(_\d+|_[A-Z])+$/, '') === m0);
    // a merged row is named after the item; a lone group keeps its suffix (e.g. "high tier")
    it.variant = it.groups.length > 1 ? null : it.groups[0].variant;
    it.label = it.groups.length > 1 ? it.name : label(it.groups[0].name);
    it.ids = it.groups.map((g) => g.id);
    if (it.groups.length > 1 && it.kind !== 'socket') it.title = `Includes: ${it.groups.map(gname).join(', ')}`;
  }
  return items;
}
const itemOn = (it) => it.ids.some(groupOn);

// ---------- visibility ----------
const groupOn = (id) => !state.off.has(id);
// Search: every word of the query has to hit a word of the name or category (English or Polish), allowing a small
// typo ('amo box' finds Ammo Box: one edit for words up to 5 letters, two for longer ones); the class id matches as
// a plain substring. The same words also find items (lootMatches), offered above the results.
const fold = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
function lev(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j), pp = prev;
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], pp[j - 2] + 1); // swapped letters
    }
    pp = prev;
    prev = cur;
  }
  return prev[b.length];
}
// a typo never in the first letter ('trash' must not find 'crash'); a word still being typed matches the beginning
// of a word exactly, or with one typo from six letters on ('weapn ca' → Weapon Case)
function wordHit(tok, w) {
  if (w.includes(tok)) return true;
  if (tok.length < 3 || tok[0] !== w[0]) return false;
  const tol = tok.length >= 6 ? 2 : 1;
  return lev(tok, w) <= tol || (tok.length >= 6 && [-1, 0, 1].some((k) => lev(tok, w.slice(0, tok.length + k)) <= 1));
}
let qTokens = [], qFor = null;
function matchQ(g) {
  if (!state.q) return true;
  if (qFor !== state.q) { qFor = state.q; qTokens = fold(state.q).split(/[^a-z0-9]+/).filter(Boolean); }
  if (g.id && fold(g.id).includes(fold(state.q))) return true;
  g._words ??= [...new Set([g.name?.pl, g.name?.en, label(g.name), g.variant, g.category?.pl, g.category?.en]
    .filter(Boolean).flatMap((t) => fold(t).split(/[^a-z0-9]+/)).filter(Boolean))];
  return qTokens.every((tok) => g._words.some((w) => wordHit(tok, w)));
}
// what the map and the spot list show: while an item is picked, the containers that can hold it (whatever the
// category switches and the text search say); otherwise the switched-on categories that match the search
const shown = (g) => (state.loot != null ? !!g?.can?.includes(state.loot) : !!g && groupOn(g.id) && matchQ(g));

// ---------- search by item ----------
const wordsOf = (...ts) => [...new Set(ts.filter(Boolean).flatMap((t) => fold(t).split(/[^a-z0-9]+/)).filter(Boolean))];
// items whose name (English or Polish) has every word of the query, best first: whole-name prefix, then shorter
function lootMatches(q) {
  const toks = fold(q).split(/[^a-z0-9]+/).filter(Boolean);
  if (!toks.length || !lootItems.length) return [];
  const f = fold(q);
  return lootItems.map((it, k) => ({ it, k }))
    .filter(({ it }) => (it._w ??= wordsOf(it.name.en, it.name.pl)) && toks.every((t) => it._w.some((w) => wordHit(t, w))))
    .sort((a, b) => (fold(b.it.name.en).startsWith(f) - fold(a.it.name.en).startsWith(f)) || a.it.name.en.length - b.it.name.en.length);
}
// the container kinds on this map that can hold item k, and how many spots they have; mesh variants of one object
// count as one kind, as in the category list (it = its sidebar row)
function lootGroups(k) {
  const by = new Map();
  for (const g of state.data.groups) {
    if (!g.can?.includes(k)) continue;
    const n = g.points.filter(pointOk).length;
    if (!n) continue;
    const it = state.data.items.find((x) => x.ids.includes(g.id));
    const key = it?.id ?? g.id;
    const e = by.get(key) ?? { g, it, n: 0 };
    e.n += n;
    by.set(key, e);
  }
  return [...by.values()].sort((a, b) => b.n - a.n);
}
const lootIcon = (it, size = 28) => (it.icon
  ? el('img', { class: 'loot-ic', src: `icons/${it.icon}.webp`, alt: '', width: size, height: size, loading: 'lazy' })
  : el('span', { class: 'loot-ic', style: `width:${size}px;height:${size}px` }));
const rarityTag = (it) => it.rarity && el('small', { class: `rar r-${it.rarity.toLowerCase()}` }, it.rarity);
function pickLoot(k) {
  state.loot = k;
  state.q = '';
  $('#q').value = '';
  if (state.selected) select(null);
  refresh();
  $('#groups .loot-head button')?.focus({ preventScroll: true });
}
function clearLoot() {
  state.loot = null;
  refresh();
  $('#q').focus({ preventScroll: true });
}
const RAIDER_NOTE = 'Raider containers (Ammo Box, Medical Bag, backpacks, Weapon Case …) are not included: the server rolls their contents and the game files do not list them.';

const visibleSpawners = () => state.data.shown.map((s) => ({ s, p: s.p }));

// ---------- sidebar ----------
function renderMaps() {
  $('#mapsel').replaceChildren(...state.index.map((m) => el('option', { value: m.map, selected: m.map === state.mapId }, label(m.name))));
}

function levelLabel(l, layers) {
  if (/_Bottom$/.test(l.texture)) return 'Lower level';
  if (/underground$/i.test(l.texture)) return 'Underground';
  return layers.some((x) => /_Bottom$/.test(x.texture)) ? 'Upper level' : 'Surface';
}
function renderLevels() {
  const box = $('#levels');
  const layers = state.data.layers;
  box.hidden = layers.length < 2;
  box.replaceChildren(...layers.map((l, i) => el('button', {
    role: 'radio', 'aria-checked': String(i === state.level), class: i === state.level ? 'on' : '',
    onclick: () => setLevel(i),
  }, levelLabel(l, layers))));
  levelBanner.hidden = !state.level;
  levelBanner.textContent = state.level ? `${levelLabel(layers[state.level], layers)} · other levels: dashed outlines` : '';
}
// The level of a spot: the level the in-game map shows there, from the game's map-layer volumes
// (scripts/map_layers.py, scripts/import_data.py). Spots of the other levels stay on the map as dashed outlines,
// so a spot on a stairway or under a balcony is still found from either level.
const spawnerLevel = (s) => s.lv ?? 0;
const pointLevel = (g, i) => g.lv?.[i] ?? 0;
function selLevel(sel) {
  if (sel.type === 'point') return pointLevel(state.data.groupById.get(sel.group), sel.i);
  const s = state.data.spawners.find((x) => x.id === sel.id);
  return s ? spawnerLevel(s) : state.level;
}
const levelName = (i) => levelLabel(state.data.layers[i], state.data.layers);
function setLevel(i, redraw = true) {
  if (i === state.level) return;
  state.level = i;
  renderLevels();
  drawImages();
  if (redraw) { draw(visibleSpawners()); writeHash(); }
}

function renderGroups(vis) {
  const d = state.data;
  const stats = new Map(); // group → {n, exp}
  for (const { s, p } of vis) {
    const st = stats.get(s.group) || { n: 0, exp: 0, script: 0 };
    st.n++;
    if (p == null) st.script++; else st.exp += p;
    stats.set(s.group, st);
  }
  for (const g of d.groups) {
    if (g.kind === 'spawn') continue;
    stats.set(g.id, { n: g.points.filter(pointOk).length, exp: 0, script: 0 });
  }
  // stacked event versions count once (under the item's main version); mesh variants and parts of one object stand
  // side by side — add them up
  const itemStats = (it) => it.ids.map((id) => stats.get(id) || { n: 0, exp: 0, script: 0 })
    .reduce((m, st) => (it.coexist || it.kind === 'spawn' ? { n: m.n + st.n, exp: m.exp + st.exp, script: m.script + st.script } : st.n > m.n ? st : m),
      { n: 0, exp: 0, script: 0 });

  const box = $('#groups');
  hideTip();
  // the sidebar is rebuilt on every change: keep keyboard focus on the same row
  const focusKey = box.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  box.replaceChildren();
  if (state.loot != null) {
    box.append(lootPanel(vis));
    if (focusKey) box.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
    return;
  }
  const present = d.items.filter((it) => itemStats(it).n);
  const shown = present.filter(itemOn).length;
  const defaults = present.every((it) => itemOn(it) === FAM[it.family].on);
  box.append(el('p', { class: 'summary', role: 'status' },
    `${shown} ${shown === 1 ? 'category' : 'categories'} on the map`,
    !defaults && el('button', { class: 'link', onclick: () => setGroups(present.flatMap((it) => it.groups), (g) => FAM[g.family].on) }, 'reset')));
  const lm = state.q ? lootMatches(state.q) : [];
  if (lm.length) box.append(lootSuggest(lm));
  const rl = state.q && resultList(vis);
  if (rl && !(lm.length && rl.dataset.empty)) box.append(rl); // items only: no empty "spots" heading under them

  for (const fam of FAMILIES) {
    const its = present.filter((it) => it.family === fam.id && it.groups.some(matchQ));
    if (!its.length) continue;
    its.sort((a, b) => (fam.id === 'socket' ? label(a.category).localeCompare(label(b.category)) : 0) || itemStats(b).n - itemStats(a).n);
    const onN = its.filter(itemOn).length;
    const allOn = onN === its.length;
    const list = el('ul', { class: 'groups' });
    let lastCat = null;
    for (const it of its) {
      const st = itemStats(it);
      const cond = itemConditions(it, vis);
      if (fam.id === 'socket' && label(it.category) !== lastCat) {
        lastCat = label(it.category);
        list.append(el('li', { class: 'cat' }, lastCat));
      }
      const count = it.kind === 'spawn'
        ? (st.script === st.n ? `${st.n} · script` : el('span', { title: `${st.n} spawners; about ${Math.round(st.exp)} appear on average` }, `≈${Math.round(st.exp)}`, el('small', {}, ` / ${st.n}`)))
        : el('span', { title: it.kind === 'placed' ? `${st.n} placed every round` : `${st.n} possible spots` }, `${st.n}`);
      const on = itemOn(it);
      const src = itemThumb(it);
      const chk = el('input', { type: 'checkbox', checked: on, 'data-key': it.id, onchange: (e) => setGroups(it.groups, () => e.target.checked) });
      const row = el('label', { class: on ? '' : 'off' },
        chk,
        glyph(fam.shape, it.color),
        // with a picture the popover carries the "Includes: …" line; the native title would cover it
        el('span', { class: 'nm', title: src ? null : it.title || it.id }, it.label, it.variant && el('small', {}, ` ${it.variant}`),
          cond ? el('small', { class: 'tag ev', title: `Only during ${cond.map(condName).join(', ')}` }, cond.length > 1 ? `${cond.length} events` : condName(cond[0]))
            : it.kind === 'placed' && fam.id !== 'socket' && el('small', { class: 'tag' }, 'always')),
        el('span', { class: 'ct' }, count));
      if (src) {
        const show = () => showTip(row, src, it.label + (it.variant ? ` (${it.variant})` : ''),
          it.title ?? (it.kind === 'socket' ? label(it.category) : null));
        row.addEventListener('mouseenter', show);
        row.addEventListener('mouseleave', () => hideTip(row));
        chk.addEventListener('focus', () => { if (chk.matches(':focus-visible')) show(); }); // keyboard, not a click
        chk.addEventListener('blur', () => hideTip(row));
      }
      list.append(el('li', {}, row, el('button', { class: 'only', title: `Show only ${it.label}`, onclick: () => solo(it) }, 'only')));
    }
    const head = el('summary', {},
      el('i', { class: 'chev', 'aria-hidden': 'true' }),
      glyph(fam.shape, 'var(--muted)'),
      el('span', { class: 'fam-t' }, fam.title),
      el('span', { class: 'fam-n' }, `${onN}/${its.length}`),
      el('button', { class: 'link', onclick: (e) => { e.preventDefault(); setGroups(its.flatMap((it) => it.groups), () => !allOn); } }, allOn ? 'none' : 'all'));
    const sec = el('details', { class: `fam ${fam.id}`, open: !!state.q || state.open.has(fam.id) }, head, list);
    sec.addEventListener('toggle', () => {
      if (state.q) return; // search opens every family with matches; do not remember that
      sec.open ? state.open.add(fam.id) : state.open.delete(fam.id);
      store.open = state.open;
    });
    box.append(sec);
  }
  if (focusKey) box.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  if (!box.querySelector('.fam') && !lm.length) {
    box.append(el('p', { class: 'empty' }, `No container or item matches “${state.q}”. Items found only in raider containers are not listed: the server rolls those. `,
      el('button', { class: 'link', onclick: clearSearch }, 'Clear search')));
  }
}

// items whose name matches the search: picking one shows the containers that can hold it
function lootSuggest(lm) {
  const ul = el('ul', {});
  for (const { it, k } of lm.slice(0, 6)) {
    const n = lootGroups(k).reduce((a, x) => a + x.n, 0);
    ul.append(el('li', {}, el('button', {
      class: 'res item', 'data-key': `loot:${k}`, onclick: () => pickLoot(k),
      'aria-label': `${label(it.name)}, item${it.rarity ? `, ${it.rarity}` : ''}, ${n ? `${n} possible spots on this map` : 'in no container on this map'}`,
    }, lootIcon(it), el('span', { class: 'nm' }, label(it.name), rarityTag(it)), el('span', { class: 'ct' }, n ? `${n} spots` : 'none here'))));
  }
  return el('section', { class: 'results loot-sug', 'aria-label': 'Items' }, el('h3', {}, 'Items: where can I find it?'), ul,
    lm.length > 6 && el('p', { class: 'more-res' }, `and ${lm.length - 6} more items: type more of the name`));
}

// one item picked: the container kinds that can hold it on this map, then their spots
function lootPanel(vis) {
  const it = lootItems[state.loot];
  const gs = lootGroups(state.loot);
  const total = gs.reduce((a, x) => a + x.n, 0);
  return el('section', { class: 'loot', 'aria-label': `Containers that can hold ${label(it.name)}` },
    el('div', { class: 'loot-head' }, lootIcon(it, 44),
      el('div', {}, el('h3', {}, label(it.name)), el('p', { class: 'muted' }, rarityTag(it),
        gs.length ? ` ${gs.length} kind${gs.length === 1 ? '' : 's'} of container · ${total} spots on this map` : ' in no container on this map')),
      el('button', { class: 'x', 'aria-label': 'Show all containers again', title: 'Show all containers again', onclick: clearLoot }, '×')),
    it.atlas && el('p', { class: 'to-atlas' }, el('a', { href: `${ATLAS}#${it.atlas}` }, 'What is it needed for? Open in the Crafting Atlas')),
    el('details', { class: 'note' }, el('summary', {}, 'Possible spots, not odds. Raider containers not included. ', el('span', { class: 'why' }, 'Why?')),
      el('p', {}, 'The game files list which containers an item can appear in, not how likely it is. ', RAIDER_NOTE)),
    gs.length > 0 && el('ul', { class: 'loot-kinds' }, gs.map(({ g, it: row, n }) => el('li', {}, glyph(FAM[g.family].shape, row?.color ?? g.color),
      el('span', { class: 'nm' }, row?.label ?? gname(g), row?.variant && ` ${row.variant}`, el('small', {}, ` ${label(g.category)}`)),
      el('span', { class: 'ct' }, `${n}`)))),
    // the spots one by one: the keyboard and screen-reader way to them, folded (on the map they are the point)
    gs.length > 0 && lootSpots(vis, total));
}
let lootSpotsOpen = false;
function lootSpots(vis, total) {
  const d = el('details', { class: 'loot-spots', open: lootSpotsOpen }, el('summary', {}, `List the ${total} spots`), resultList(vis));
  d.addEventListener('toggle', () => { lootSpotsOpen = d.open; });
  return d;
}

// While searching, the spots on the map that match, as a list: the keyboard (and screen reader) way to a spot.
// Enter opens the card and moves the map there; arrow keys move through the list (ArrowDown from the search box).
const RESULT_MAX = 60;
function resultList(vis) {
  const d = state.data;
  const rows = [];
  for (const { s, p } of vis) {
    const g = d.groupById.get(s.group);
    if (!shown(g)) continue;
    rows.push({ g, p: p ?? -1, at: s.center, extra: p != null ? pct(p) : 'script', when: whenText(s.whenAll), lv: spawnerLevel(s),
      sel: { type: 'spawner', id: s.id, pool: s.activities[0]?.pool ?? null } });
  }
  for (const g of d.groups) {
    if (g.kind === 'spawn' || !shown(g)) continue;
    g.points.forEach((pt, i) => {
      if (!pointOk(pt)) return;
      // picked item: every row is a possible spot anyway; its position tells them apart
      const extra = state.loot != null ? `${Math.round(pt[0] / 100)}, ${Math.round(pt[1] / 100)}` : g.kind === 'placed' ? 'always' : 'maybe';
      rows.push({ g, p: g.kind === 'placed' ? 1.01 : -2, at: pt, extra, lv: pointLevel(g, i),
        when: pt[3] && whenText([pt[3]]), sel: { type: 'point', group: g.id, i } });
    });
  }
  rows.sort((a, b) => b.p - a.p || gname(a.g).localeCompare(gname(b.g)));
  const hidden = rows.length || state.loot != null ? [] : d.groups.filter((g) => !groupOn(g.id) && matchQ(g));
  const sec = el('section', { class: 'results', 'aria-label': 'Matching spots' },
    state.loot == null && el('h3', {}, rows.length ? `Spots on the map (${rows.length})` : 'No matching spots on the map'),
    hidden.length > 0 && el('p', { class: 'more-res' }, 'The matches are in hidden categories. ',
      el('button', { class: 'link', onclick: () => setGroups(hidden, () => true) }, 'Show them')));
  const list = el('ul', {});
  const levels = d.layers.length > 1;
  for (const r of rows.slice(0, RESULT_MAX)) {
    const [x, y] = [r.at[0] / 100, r.at[1] / 100].map(Math.round);
    const lv = levels ? levelName(r.lv) : null;
    list.append(el('li', {}, el('button', {
      class: 'res', 'data-key': JSON.stringify(r.sel), 'aria-label': `${gname(r.g)}, ${state.loot != null ? 'possible spot' : r.extra}${r.when ? `, ${r.when}` : ''}${lv ? `, ${lv}` : ''}, at ${x}, ${y}`,
      onclick: () => openSpot(r.sel, r.at),
    }, glyph(FAM[r.g.family].shape, r.g.color), el('span', { class: 'nm' }, gname(r.g), r.when && el('small', {}, ` · ${r.when}`),
      lv && el('small', { class: `tag lv${r.lv === state.level ? '' : ' away'}` }, lv)),
      el('span', { class: 'ct' }, r.extra))));
  }
  sec.append(list);
  if (rows.length > RESULT_MAX) {
    sec.append(el('p', { class: 'more-res' }, `and ${rows.length - RESULT_MAX} more`,
      state.loot != null ? ' on the map' : ': narrow the search to list them'));
  }
  if (!rows.length && !hidden.length) sec.dataset.empty = '1';
  return sec;
}
function openSpot(sel, at) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const z = Math.max(map.getZoom(), 1.5);
  if (reduce) map.setView(ll(at), z); else map.flyTo(ll(at), z, { duration: 0.5 });
  select(sel);
}

// the conditions an item needs, when it never shows in a normal round (null otherwise)
function itemConditions(it, vis) {
  const ids = new Set(it.ids);
  const rs = [];
  for (const { s } of vis) if (ids.has(s.group)) rs.push(s.whenAll);
  for (const g of it.groups) if (g.kind !== 'spawn') for (const p of g.points) if (pointOk(p)) rs.push(p[3] ? [p[3]] : state.data.playerRounds);
  if (!rs.length || !rs.every(eventOnly)) return null;
  return [...new Set(rs.flat())];
}

// switch groups on or off; on(g) says whether g should be visible
function setGroups(gs, on) {
  const off = state.off;
  for (const g of gs) on(g) ? off.delete(g.id) : off.add(g.id);
  store.off = off;
  refresh();
}
function solo(it) {
  state.open.add(it.family);
  store.open = state.open;
  const keep = new Set(it.ids);
  setGroups(state.data.groups, (g) => keep.has(g.id));
}

// ---------- drawing ----------
// The other levels are drawn dimmed under the current one. Levels do not cover the same area (Stella Montis: the
// lower level reaches past the upper image), so a spot of another level sits on its own level's dimmed image
// instead of in black.
function drawImages() {
  imageLayer.clearLayers();
  const layers = state.data.layers;
  const cur = layers[state.level];
  for (const l of layers) if (l !== cur) L.imageOverlay(`maps/${l.texture}.webp`, rectBounds(l.rect), { opacity: 0.3 }).addTo(imageLayer);
  L.imageOverlay(`maps/${cur.texture}.webp`, rectBounds(cur.rect)).addTo(imageLayer);
}

// The whole map: every level image plus every spot (on Stella Montis the lower level reaches past the upper image).
// Zooming out stops where it fills the view; panning stops a little past its edge.
let wholeBounds = null;
function fit() {
  const b = L.latLngBounds(state.data.layers.flatMap((l) => rectBounds(l.rect)));
  for (const s of state.data.spawners) b.extend(ll(s.center));
  for (const g of state.data.groups) if (g.kind !== 'socket') for (const p of g.points) b.extend(ll(p));
  wholeBounds = b.pad(0.04);
  limitView();
  showWhole();
}
function limitView() {
  if (!wholeBounds) return;
  map.setMinZoom(-3); // getBoundsZoom is clamped by minZoom
  const z = Math.floor(map.getBoundsZoom(wholeBounds, false, L.point(0, coveredBottom())) / 0.25) * 0.25;
  map.setMinZoom(Math.min(z, map.getMaxZoom()));
  // room below the map for the phone's bottom sheet (CRS.Simple: 2^zoom px per map unit)
  const mb = wholeBounds.pad(0.2);
  map.setMaxBounds(mb.extend([mb.getSouth() - coveredBottom() / 2 ** z, mb.getWest()]));
}
// on a phone the bottom sheet covers the lower part of the map: fit the map into the part above it
const coveredBottom = () => (matchMedia('(max-width: 760px)').matches ? $('#side').offsetHeight : 0);
const showWhole = () => wholeBounds && map.fitBounds(wholeBounds, { animate: false, paddingBottomRight: [0, coveredBottom()] });
map.on('resize', limitView);

function highlightSets() {
  const sel = state.selected;
  if (!sel || sel.type !== 'spawner') return null;
  const s = state.data.spawners.find((x) => x.id === sel.id);
  const pool = sel.pool && state.data.poolById.get(sel.pool);
  const members = new Set(pool ? pool.spawners : [s.id]);
  // rivals: spawners in other branches of the same k-of-n node
  const act = s.activities.find((a) => a.pool === sel.pool);
  const node = act?.choices.at(-1)?.node;
  const rivals = new Set();
  if (node) {
    for (const x of state.data.spawners) {
      if (members.has(x.id)) continue;
      if (x.activities.some((a) => a.choices.some((c) => c.node === node))) rivals.add(x.id);
    }
  }
  return { members, rivals };
}

// marker tooltip: the object's picture above the text when there is one (fixed size, so Leaflet places the tooltip
// right before the image has loaded; the image is only requested when the tooltip opens)
function markerTip(m, g, text, dy) {
  const src = thumbOf(g);
  m.bindTooltip(src ? `<img src="${src}" alt="" width="128" height="128"><span>${esc(text)}</span>` : esc(text),
    { direction: 'top', offset: [0, dy], className: src ? 'thumb-tt' : '' });
}

// Dashed outlines mean one thing only: a spot on another level. A spot that exists only under a map condition gets
// a thin light ring around it instead.
const eventRing = (c, radius, o) => L.circleMarker(c, { renderer, radius, weight: 1, color: '#e8ecf1', opacity: 0.85 * o, fill: false, interactive: false });

function draw(vis) {
  lineLayer.clearLayers();
  pointLayer.clearLayers();
  const d = state.data;
  const hl = highlightSets();
  // the pool stands out by size and its light outline; the rest only steps back a little, or the map looks empty
  const DIM = 0.6;
  const dim = (on) => (hl && !on ? DIM : 1);
  // spots of the current level go on top of the other levels' outlines (and win the click where they overlap)
  const top = [];
  const levels = d.layers.length > 1;
  const away = (lv) => (levels && lv !== state.level ? ` · ${levelName(lv)}` : '');

  // sockets and placed objects
  for (const kind of ['socket', 'placed']) {
    for (const g of d.groups) {
      if (g.kind !== kind || !shown(g)) continue;
      g.points.forEach((p, i) => {
        if (!pointOk(p)) return;
        const big = kind === 'placed';
        const selHere = state.selected?.type === 'point' && state.selected.group === g.id && state.selected.i === i;
        const here = pointLevel(g, i) === state.level;
        const m = marker(ll(p), {
          // while an item is picked its containers are the point of the map: bigger, outlined
          renderer, shape: FAM[g.family].shape, radius: big ? 5.5 : state.loot != null ? 4.5 : 2.6,
          weight: big || state.loot != null ? 1.5 : 0, color: selHere ? '#fff' : '#0b0d10',
          fillColor: g.color, fillOpacity: (big ? 0.95 : 0.8) * dim(false), opacity: dim(false),
        });
        const w = p[3] && whenText([p[3]]);
        if (selHere) m.setStyle({ weight: 3, radius: 9 });
        else if (!here) m.setStyle({ fillOpacity: 0, color: g.color, weight: 1, opacity: 0.6 * dim(false), dashArray: big ? '2 2' : null });
        else if (w) top.push(eventRing(ll(p), big ? 9 : 5, dim(false)));
        markerTip(m, g, gname(g) + (w ? ` · ${w}` : '') + away(pointLevel(g, i)), -4);
        m.on('click', (e) => { L.DomEvent.stop(e); select({ type: 'point', group: g.id, i }); });
        if (here || selHere) top.push(m); else m.addTo(pointLayer);
      });
    }
  }

  // spawners
  const sorted = vis.filter(({ s }) => shown(d.groupById.get(s.group)))
    .sort((a, b) => (a.p ?? 0) - (b.p ?? 0));
  fansShown = map.getZoom() >= FAN_ZOOM;
  for (const { s, p } of sorted) {
    const g = d.groupById.get(s.group);
    const on = !hl || hl.members.has(s.id);
    const rival = hl?.rivals.has(s.id);
    const isSel = state.selected?.id === s.id;
    const here = spawnerLevel(s) === state.level;
    const c = ll(s.center);
    const alpha = p == null ? 0.25 : 0.3 + 0.7 * p;
    const o = on || rival ? 1 : DIM;
    if (s.points.length > 1 && here && (fansShown || isSel || (hl && on))) {
      for (const q of s.points) {
        L.polyline([c, ll(q)], { renderer, color: g.color, weight: 1, opacity: 0.35 * o, dashArray: '2 4', interactive: false }).addTo(lineLayer);
        L.circleMarker(ll(q), { renderer, radius: 1.8, weight: 0, fillColor: g.color, fillOpacity: 0.75 * o, interactive: false }).addTo(lineLayer);
      }
    }
    const m = marker(c, {
      renderer,
      shape: FAM[g.family].shape,
      radius: isSel ? 10 : hl && on ? 8 : 6.5,
      weight: isSel ? 3 : hl && on ? 2.5 : rival ? 2 : 1.5,
      color: isSel ? '#fff' : hl && on ? '#ffe9a8' : rival ? '#ffe9a8' : '#0b0d10',
      opacity: o,
      fillColor: g.color,
      fillOpacity: (p == null ? 0 : alpha) * o,
    });
    // another level: an outline in the item's colour, dashed (a pool member there keeps its highlight)
    if (!here && !isSel) m.setStyle({ radius: hl && on ? 7 : 5.5, fillOpacity: 0, color: g.color, weight: hl && on ? 2 : 1.5, dashArray: '3 3', opacity: 0.75 * o });
    else if (p == null) m.setStyle({ color: g.color, weight: 2, opacity: o });
    // spots that exist only under a map condition: a light ring around the marker
    else if (eventOnly(s.whenAll) && !isSel && !(hl && on)) top.push(eventRing(c, 10, o));
    const w = whenText(s.whenAll);
    markerTip(m, g, `${gname(g)} · ${p != null ? pct(p) : 'script'}${w ? ` · ${w}` : ''}${away(spawnerLevel(s))}`, -6);
    m.on('click', (e) => {
      L.DomEvent.stop(e);
      select({ type: 'spawner', id: s.id, pool: s.activities[0]?.pool ?? null });
    });
    if (here || isSel) top.push(m); else m.addTo(pointLayer);
  }
  for (const m of top) m.addTo(pointLayer);
  emptyMessage();
}

// nothing on the map: say why and offer the way back
function emptyMessage() {
  const empty = pointLayer.getLayers().length === 0;
  mapMsg.hidden = !empty;
  if (!empty) return;
  const btn = (text, onclick) => el('button', { class: 'btn', onclick }, text);
  const hits = state.q ? state.data.groups.filter(matchQ) : [];
  const items = state.q ? lootMatches(state.q) : [];
  mapMsg.replaceChildren(...(state.loot != null
    ? [el('p', {}, `${label(lootItems[state.loot].name)} is in no container on this map.`), btn('Show all containers again', clearLoot)]
    : state.q && !hits.length && items.length
    ? [el('p', {}, `“${state.q}” is an item. Pick it in the list to see the containers that can hold it.`)]
    : state.q && hits.length
    ? [el('p', {}, `“${state.q}” matches only hidden categories.`), btn('Show them', () => setGroups(hits, () => true))]
    : state.q ? [el('p', {}, `Nothing on this map matches “${state.q}”.`),
      el('p', { class: 'muted' }, 'Items found only in raider containers are not listed: the server rolls those.'), btn('Clear search', clearSearch)]
    : [el('p', {}, 'All categories are hidden.'),
      btn('Show the default categories', () => setGroups(state.data.groups, (g) => FAM[g.family].on))]));
}
function clearSearch() {
  $('#q').value = '';
  state.q = '';
  refresh();
}

// ---------- info card ----------
// 3D renders of the spot (scripts/scene.py + scripts/shoot.mjs) — shown when they exist
const shotId = (ref) => ref.replace(/[^A-Za-z0-9_.-]/g, '_');
function shots(ref, title) {
  const base = `shots/${state.mapId}/${shotId(ref)}`;
  const fig = el('figure', { class: 'shot', hidden: true });
  const img = el('img', { alt: 'Render of the spot, open full screen', role: 'button', tabindex: '0' }); // not lazy: the figure stays hidden until the image loads
  const tabs = el('div', { class: 'seg mini' });
  const cut = state.data.sections.has(shotId(ref));
  const VIEWS = [['eye', 'Eye level'], ['top', 'From above'], ...(cut ? [['section', 'Cut open']] : [])];
  let at = 'eye';
  const show = (view) => {
    at = view;
    img.src = `${base}.${view}.jpg`;
    for (const b of tabs.children) b.classList.toggle('on', b.dataset.view === view);
  };
  for (const [view, label] of VIEWS) {
    tabs.append(el('button', { 'data-view': view, onclick: () => show(view) }, label));
  }
  img.addEventListener('load', () => { fig.hidden = false; });
  img.addEventListener('error', () => { if (img.src.endsWith('.eye.jpg')) fig.remove(); });
  const full = () => openViewer(VIEWS.map(([view, label]) => ({ view, label, src: `${base}.${view}.jpg` })),
    VIEWS.findIndex(([view]) => view === at), title, (p) => { if (p.view !== at) show(p.view); });
  img.addEventListener('click', () => { img.focus({ preventScroll: true }); full(); });
  img.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); full(); } });
  fig.append(img, tabs, el('figcaption', {}, `Rebuilt from game files and path-traced — geometry and lamps are exact, materials simplified. The beam marks the spot; anything in front of it is see-through.${cut ? ' Cut open: the building from the side, with the sun turned to shine into the rooms.' : ''}`));
  show('eye');
  return fig;
}

// which floor the spot is on (scripts/floors.py, measured from the level geometry): words plus a section of the
// building with the marker on the right floor. Nothing for spots that are not measured
const listAnd = (xs) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;
function floorWords(c) {
  const on = (c.levels ?? []).filter((l) => l[2]).map((l) => l[1]);
  const nums = on.filter((n) => typeof n === 'number'), cellar = on.filter((n) => /^B/.test(n));
  const out = [];
  if (cellar.length) out.push(cellar.length > 1 || cellar[0] !== 'B1' ? `Basement ${listAnd(cellar.map((n) => n.slice(1)))}` : 'Basement');
  if (nums.length) out.push(c.of === 1 && !cellar.length ? 'Under a roof, one level' : `Floor${nums.length > 1 ? 's' : ''} ${listAnd(nums)} of ${c.of}`);
  if (on.includes('roof')) out.push('On the roof');
  if (c.cov) out.push('On the ground, under cover');
  if (c.out) out.push('Outdoors');
  return out.map((t, i) => i ? t[0].toLowerCase() + t.slice(1) : t).join(' or ');
}
function floorBox(ref) {
  const cs = state.data.floors?.[shotId(ref)];
  if (!cs?.length) return null;
  const [c, ...rest] = cs;
  const at = (c.levels ?? []).filter((l) => l[2]);
  const h = at.length === 1 ? Math.round(at[0][0]) : 0;
  const others = [...new Set(rest.map(floorWords))].filter((t) => t !== floorWords(c));
  const sub = [
    h && `${Math.abs(h)} m ${h > 0 ? 'above' : 'below'} the ${c.gr ? 'ground' : 'lowest'} floor`,
    at.length === 1 && at[0][1] === 1 && c.of > 1 && `This is the ${c.gr ? 'ground' : 'lowest'} floor`,
    others.length && `Other points of this spot: ${others.map((t) => t[0].toLowerCase() + t.slice(1)).join('; ')}`,
  ].filter(Boolean);
  return el('div', { class: 'floors' },
    el('div', {}, el('b', {}, floorWords(c)), sub.map((t) => el('p', { class: 'muted' }, t))),
    c.levels?.length > 1 && floorSection(c));
}
function floorSection(c) {
  const lv = c.levels, W = 132, L = 34, R = 92, GAP = 17;
  const tall = Math.max(...lv.slice(1).map((l, i) => l[0] - lv[i][0]), 1);
  const ys = [0]; // to scale, but never closer than the labels need
  for (let i = 1; i < lv.length; i++) ys.push(ys[i - 1] + Math.max(GAP, (lv[i][0] - lv[i - 1][0]) / tall * 30));
  const open = lv.at(-1)[1] !== 'roof'; // no roof found above the last floor: leave the section open
  const H = ys.at(-1) + (open ? GAP : 0) + 26;
  const y = (i) => H - 8 - ys[i];
  const ground = y(Math.max(0, lv.findIndex((l) => l[1] === 1)));
  const name = (n) => n === 'roof' ? 'Roof' : n;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Section of the building, ${c.of} floor${c.of > 1 ? 's' : ''}; the spot is marked: ${floorWords(c)}`);
  const top = y(lv.length - 1) - (open ? GAP : 0);
  svg.innerHTML = `${c.gr ? `<path class="soil" d="M0 ${ground}H${L}M${R} ${ground}H${W}"/>` : ''}
    <path class="wall" d="M${L} ${y(0)}V${top}M${R} ${y(0)}V${top}"/>`
    + lv.map((l, i) => `<path class="${l[1] === 'roof' ? 'roof' : 'slab'}${l[2] ? ' on' : ''}" d="M${L} ${y(i)}H${R}"/>
      <text class="${l[2] ? 'on' : ''}" x="${L - 5}" y="${y(i) - 3}" text-anchor="end">${name(l[1])}</text>
      ${l[2] ? `<circle cx="${(L + R) / 2}" cy="${y(i) - 6}" r="4"/>` : ''}
      ${l[0] ? `<text class="m" x="${R + 5}" y="${y(i) - 3}">${l[0] > 0 ? '+' : '−'}${Math.abs(Math.round(l[0]))} m</text>` : ''}`).join('');
  return svg;
}

// card header: the object's picture (the game model alone; the render further down shows the spot), name, family
function cardHead(g, sub) {
  const src = thumbOf(g);
  if (state.data.layers.length > 1) sub = `${sub} · ${levelName(selLevel(state.selected))}`;
  return el('header', { class: 'card-head' },
    src ? thumbImg(src, 'thumb sm') : glyph(FAM[g.family].shape, g.color),
    el('div', {}, el('h2', { id: 'info-title' }, gname(g)), el('p', { class: 'muted' }, sub)));
}

const fmtPos = (p) => p.slice(0, 3).map((v) => (v / 100).toFixed(0)).join(', ') + ' m';

if (import.meta.env.DEV) window.__select = (sel) => select(sel); // dev hook for headless checks
// opening a card pushes a history entry (Back closes it); switching between cards replaces it; closing a card we
// pushed goes Back, so a later Back leaves the page instead of reopening it.
// Focus moves into the card on open and back to what opened it (a list row) on close.
let opener = null;
function select(sel) {
  const was = state.selected;
  if (!sel && !was) return;
  if (sel && !was) opener = document.activeElement !== document.body ? document.activeElement : null;
  state.selected = sel;
  if (sel) setLevel(selLevel(sel), false); // a spot of another level (a dashed outline, a search result) brings its level
  renderInfo();
  draw(visibleSpawners());
  if (sel && !was) $('#info').focus({ preventScroll: true });
  if (sel) requestAnimationFrame(revealSelected);
  if (!sel) {
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }
  if (!sel && history.state?.card && history.state?.pushed) { history.back(); return; }
  if (sel && !was) {
    lastHash = hashFor();
    history.pushState({ app: true, card: true, pushed: true }, '', lastHash);
  } else writeHash();
}

// a socket container: the items that can appear in it (the picked item first); each one picks that item
let canOpen = false;
function canContain(g) {
  const its = g.can.map((k) => ({ k, it: lootItems[k] })).filter((x) => x.it)
    .sort((a, b) => (b.k === state.loot) - (a.k === state.loot) || label(a.it.name).localeCompare(label(b.it.name)));
  const d = el('details', { class: 'can', open: canOpen || state.loot != null },
    el('summary', {}, `Can contain ${its.length} item${its.length === 1 ? '' : 's'}`),
    el('p', { class: 'muted' }, 'Possible items from the game files, not how likely each one is. Pick one to see every container that can hold it.'),
    el('ul', {}, its.map(({ k, it }) => el('li', { class: k === state.loot ? 'cur' : '' },
      el('button', { class: 'can-it', onclick: () => pickLoot(k) }, lootIcon(it, 22), el('span', {}, label(it.name))), rarityTag(it)))));
  d.addEventListener('toggle', () => { canOpen = d.open; });
  return d;
}

// how the game picks the spot stays available under 'Details' (kept open while the player switches cards)
let detailsOpen = false;
function details(...kids) {
  const d = el('details', { class: 'more', open: detailsOpen }, el('summary', {}, 'Details: how the game rolls it'),
    ...kids.flat(2).filter((k) => k != null && k !== false));
  d.addEventListener('toggle', () => { detailsOpen = d.open; });
  return d;
}

// The card answers the player's question first: what is here and how likely; the spawner internals fold away.
function renderInfo() {
  const box = $('#info');
  const sel = state.selected;
  if (!sel) { box.hidden = true; document.body.classList.remove('card-open'); return; }
  const d = state.data;
  const close = el('button', { class: 'x', 'aria-label': 'Close', onclick: () => select(null) }, '×');
  const share = el('button', { class: 'share', onclick: async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(location.href); b.textContent = 'Link copied'; } catch { b.textContent = 'Copy the address bar'; }
    setTimeout(() => { b.textContent = 'Copy link'; }, 2000);
  } }, 'Copy link');
  box.hidden = false;
  document.body.classList.add('card-open');
  const put = (...kids) => box.replaceChildren(el('div', { class: 'grab', 'aria-hidden': 'true' }), close, share,
    ...kids.flat(3).filter((k) => k != null && k !== false));

  if (sel.type === 'point') {
    const g = d.groupById.get(sel.group);
    const p = g.points[sel.i];
    const w = p[3] && whenText([p[3]]);
    put(
      cardHead(g, g.kind === 'placed' ? FAM[g.family].title : `Container in the environment · ${label(g.category)}`),
      g.kind === 'placed'
        ? el('p', { class: 'big' }, el('b', {}, 'Always here'), w ? ` ${w}` : ' every round')
        : [el('p', { class: 'big' }, el('b', {}, 'Maybe'), ' — a possible loot spot', w ? `, ${w}` : ''),
          el('p', { class: 'muted' }, 'Not every one of these holds loot: the game caps how many in an area do.'),
          g.can?.length > 0 && canContain(g)],
      floorBox(`${g.id}#${sel.i}`),
      g.kind === 'placed' && shots(`${g.id}#${sel.i}`, gname(g)),
      details(el('dl', {},
        g.kind === 'socket' && [el('dt', {}, 'Cap'), el('dd', {}, 'LootPlacementLimiter (area loot cap)')],
        g.tag && [el('dt', {}, 'Tag'), el('dd', { class: 'mono' }, g.tag)],
        el('dt', {}, 'Position'), el('dd', { class: 'mono' }, fmtPos(p)),
        el('dt', {}, 'Class'), el('dd', { class: 'mono' }, g.id))));
    return;
  }

  const s = d.spawners.find((x) => x.id === sel.id);
  const g = d.groupById.get(s.group);
  const acts = [...s.activities].sort((a, b) => (b.pool === sel.pool) - (a.pool === sel.pool));
  const p = s.p;
  const hl = highlightSets();
  const w = whenText(s.whenAll);
  const by = s.byRoundAll ? [...s.byRoundAll] : [];
  const base = s.byRoundAll?.has('Standard') ? 'Standard' : by.find(([, x]) => x === p)?.[0];
  // conditions where the chance differs from the headline one
  const diff = by.filter(([r, x]) => r !== base && Math.abs(x - p) > 0.02);
  // other versions of the item on this spot (winter cache in Cold Snap …)
  const versions = [s, ...s.alts].filter((x, i, a) => a.findIndex((y) => y.group === x.group) === i);
  // a spawner that picks one of several objects: their shares by weight
  const wsum = s.types.reduce((a, t) => a + t.w, 0);
  const kinds = [...Map.groupBy(s.types, (t) => gname(d.groupById.get(t.group)))]
    .map(([n, ts]) => [n, ts.reduce((a, t) => a + t.w, 0) / wsum]);
  put(
    cardHead(g, FAM[g.family].title),
    p != null
      ? el('p', { class: 'big' }, el('b', {}, pct(p)), ' chance it spawns',
        base === 'Standard' ? ' in a normal round' : base ? ` during ${condName(base)}` : '')
      : el('p', { class: 'big' }, el('b', {}, 'Script'), ' — placed by a quest or script, not by the loot roll'),
    kinds.length > 1 && el('p', { class: 'kinds' }, 'Can be ', kinds.flatMap(([n, f], i) => [
      i ? (i === kinds.length - 1 ? ' or ' : ', ') : '', el('b', {}, n), el('small', {}, ` ${pct(f)}`)])),
    w && el('p', { class: 'when' }, w[0].toUpperCase() + w.slice(1)),
    diff.length > 0 && el('dl', { class: 'by-round' }, [...Map.groupBy(diff, ([, x]) => pct(x))]
      .flatMap(([v, rs]) => [el('dt', {}, v), el('dd', {}, rs.map(([r]) => `during ${condName(r)}`).join(', '))])),
    versions.length > 1 && el('p', { class: 'note' }, 'Versions on this spot: ',
      versions.map((x) => `${gname(d.groupById.get(x.group))} (${whenText(x.when) ?? 'every round'})`).join('; ')),
    s.points.length > 1 && el('p', { class: 'note' }, `It appears at one of ${s.points.length} nearby points (zoom in to see them).`),
    floorBox(s.id),
    shots(s.id, gname(g)),
    details(
      s.types.length > 1 && el('p', { class: 'note' }, 'Weights: ',
        s.types.map((t) => `${gname(d.groupById.get(t.group))} ${t.w}`).join(', ')),
      !s.activities.length && el('p', { class: 'note' }, 'No map activity triggers it — a script or quest does.'),
      acts.map((a) => {
        const cur = a.pool === sel.pool;
        return el('div', { class: `pool ${cur ? 'cur' : ''}`, onclick: () => select({ ...sel, pool: a.pool }) },
          el('div', { class: 'path' }, a.activity || '(unnamed)'),
          el('p', {}, 'The game rolls ', el('b', {}, a.min === a.max ? `${a.max}` : `${a.min}–${a.max}`), ` of the ${a.of} spawners in this pool`,
            a.of > 1 ? ` (each ~${pct(a.p / Math.max(1e-9, a.choices.reduce((q, c) => q * c.p, 1)))})` : '', '.'),
          a.choices.map((c) => el('p', { class: 'choice' },
            `First, node "${c.title || '?'}" picks ${c.min === c.max ? c.max : `${c.min}–${c.max}`} of ${c.of} branches`,
            c.branch ? ` — this one is "${c.branch}"` : '', c.weighted ? ' (weighted)' : '', ` · ${pct(c.p)}`)),
          el('p', { class: 'rounds' }, a.rounds.filter((r) => !HIDDEN_ROUND.test(r)).map((r) => el('span', {}, condName(r)))),
          cur && hl && el('p', { class: 'muted' }, `Highlighted: ${hl.members.size} loot spawners in this pool`,
            hl.rivals.size ? `; thin yellow outline = ${hl.rivals.size} from competing branches` : ''));
      }),
      el('dl', {}, el('dt', {}, 'Position'), el('dd', { class: 'mono' }, fmtPos(s.center)),
        s.source && [el('dt', {}, 'Level instance'), el('dd', { class: 'mono' }, s.source)],
        el('dt', {}, 'Spawner'), el('dd', { class: 'mono' }, s.id))));
}

// ---------- refresh ----------
function refresh() {
  writeHash();
  const vis = visibleSpawners();
  renderGroups(vis);
  renderInfo();
  draw(vis);
}

$('#mapsel').addEventListener('change', (e) => loadMap(e.target.value));
$('#groups').addEventListener('scroll', () => hideTip(), { passive: true });
let qt;
$('#q').addEventListener('input', (e) => { clearTimeout(qt); qt = setTimeout(() => { state.q = e.target.value.trim(); refresh(); }, 120); });
$('#q').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); visibleRows()[0]?.focus(); }
});
// list rows that can take focus (not the ones in a folded list)
const visibleRows = () => [...$('#groups').querySelectorAll('.res')].filter((b) => b.offsetParent);
// arrow keys move through every list row (items, then spots); up from the first goes back to the search box
$('#groups').addEventListener('keydown', (e) => {
  if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || !e.target.classList?.contains('res')) return;
  e.preventDefault();
  const bs = visibleRows();
  const i = bs.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1);
  if (i < 0) $('#q').focus(); else bs[Math.min(i, bs.length - 1)].focus();
});
document.addEventListener('keydown', (e) => {
  const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName);
  if (e.key === '/' && !typing) { e.preventDefault(); $('#q').focus(); return; }
  if (e.key !== 'Escape') return;
  if ($('#help').open) { $('#help').open = false; return; }
  select(null);
});
// legend popover: closes on a click anywhere else
document.addEventListener('click', (e) => { if (!$('#help').contains(e.target)) $('#help').open = false; });

function renderLegend() {
  const row = (g, text) => el('li', {}, g, el('span', {}, text));
  $('#legend').replaceChildren(
    el('h3', {}, 'Shape = what it is'),
    el('ul', {}, FAMILIES.filter((f) => f.id !== 'socket').map((f) => row(glyph(f.shape, 'var(--text)'), f.title))),
    el('h3', {}, 'Reading the markers'),
    el('ul', {},
      row(el('span', { class: 'lg-fade' }, glyph('circle', 'var(--accent)'), glyph('circle', 'var(--accent)')), 'Brighter = higher chance it spawns in a normal round'),
      row(el('span', { class: 'lg-event' }, glyph('circle', 'var(--accent)')), 'Light ring = only during a map condition (hover for which)'),
      row(el('span', { class: 'lg-hollow' }, glyph('circle', 'var(--accent)')), 'Hollow = spawned by a script or quest, not by the loot roll'),
      row(el('span', { class: 'lg-level' }, glyph('circle', 'var(--accent)')), 'Dashed outline = on another level (maps with levels); click it to go there'),
      row(el('span', { class: 'lg-fan' }), `Zoom in to see the fan of points a spawner picks one from`),
      row(glyph('dot', '#7bd389'), 'Small dots = containers in furniture and equipment (possible spots, off by default)')),
    el('p', {}, 'Click a marker to highlight its whole pool. Press / to search, Esc to close.'));
}
renderLegend();

// ---------- phone: the sidebar is a bottom sheet (peek: map + search, half: the list, full) ----------
// Dragging works on the sheet's header only, so the list scrolls normally and the map keeps its own gestures.
const phone = matchMedia('(max-width: 760px)');
const SNAPS = ['peek', 'half', 'full'];
function setSheet(v) {
  document.body.dataset.sheet = v;
  $('#sheet').setAttribute('aria-expanded', String(v !== 'peek'));
  $('#sheet').setAttribute('aria-label', v === 'full' ? 'Show less of the list' : 'Show more of the list');
}
setSheet('peek');
$('#sheet').addEventListener('click', () => {
  const v = document.body.dataset.sheet;
  setSheet(v === 'full' ? 'peek' : SNAPS[SNAPS.indexOf(v) + 1]);
});
$('#q').addEventListener('focus', () => { if (phone.matches && document.body.dataset.sheet === 'peek') setSheet('half'); });
{
  const side = $('#side');
  let y0 = null, h0 = 0, moved = false, onBtn = false;
  side.querySelector('header').addEventListener('pointerdown', (e) => {
    if (!phone.matches || e.target.closest('select, input, summary, #help')) return;
    y0 = e.clientY; h0 = side.offsetHeight; moved = false; onBtn = e.target === $('#sheet');
  });
  side.addEventListener('pointermove', (e) => {
    if (y0 == null) return;
    const dy = e.clientY - y0;
    if (!moved && Math.abs(dy) > 6) { moved = true; side.setPointerCapture(e.pointerId); } // a tap stays a click
    if (moved) { side.style.transition = 'none'; side.style.height = `${Math.max(80, Math.min(innerHeight - 40, h0 - dy))}px`; }
  });
  const end = () => {
    if (y0 == null) return;
    y0 = null;
    if (!moved) return;
    const h = side.offsetHeight;
    side.style.transition = side.style.height = '';
    // nearest snap point; the button's own click is swallowed after a drag
    const best = SNAPS.map((v) => [v, Math.abs(h - ({ peek: 158, half: innerHeight * 0.5, full: innerHeight - 56 })[v])])
      .sort((a, b) => a[1] - b[1])[0][0];
    setSheet(best);
    if (onBtn) $('#sheet').addEventListener('click', (e) => e.stopImmediatePropagation(), { once: true, capture: true });
  };
  side.addEventListener('pointerup', end);
  side.addEventListener('pointercancel', end);
}
// keep the zoom / level buttons above whatever covers the bottom of the map
function bottomUi() {
  const info = $('#info');
  const h = phone.matches ? Math.max($('#side').offsetHeight, info.hidden ? 0 : info.offsetHeight) : 0;
  document.documentElement.style.setProperty('--bottom-ui', `${h}px`);
}
new ResizeObserver(bottomUi).observe($('#side'));
new ResizeObserver(bottomUi).observe($('#info'));
phone.addEventListener('change', bottomUi);
// a card on a phone covers the lower part of the map: keep the selected spot in the visible part
function revealSelected() {
  const sel = state.selected;
  if (!sel || !phone.matches) return;
  const p = sel.type === 'point' ? state.data.groupById.get(sel.group).points[sel.i] : state.data.spawners.find((x) => x.id === sel.id).center;
  map.panInside(ll(p), { paddingTopLeft: [24, 24], paddingBottomRight: [24, $('#info').offsetHeight + 24] });
}

loadIndex().catch((err) => {
  $('#groups').replaceChildren(el('p', { class: 'empty' }, `No data (${err.message}). Run: npm run data`));
});
if (import.meta.env.DEV) window.app = { state, select, map, ll };
