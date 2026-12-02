# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Delegated: **Vite + vanilla TypeScript, static build output** (no UI framework).

Why: the current app is about 1,400 lines of framework-free JS. Its data indexing and calculator logic (`calcRun`, recycle/salvage search, alternatives) can move into typed modules unchanged instead of being rewritten for a framework. Vite gives modules, a dev server and a static `dist/` that `build_site.py` can copy to the Pi, with no runtime server. Tests move from the `globalThis.__arcTest` hook to importing the modules directly. Revisit a component framework (e.g. Svelte) only if the redesigned UI state outgrows hand-written rendering.

The old constraints are lifted: the single self-contained `index.html` and publishing as a Claude artifact are no longer required.

## Users

International ARC Raiders players who plan their crafting and looting. Most use the app **on a desktop**: on a second monitor or by alt-tabbing out of the game between raids, deciding what to keep, what to sell or recycle, and what to gather next. Phone use is occasional (a quick look-up) and secondary.

## Product Purpose

The app answers the item questions the game itself doesn't:
- What is this item needed for, directly and further down the crafting chain?
- How do I get it: crafting, loot sources, recycling in base, salvaging in a raid?
- Should I keep it, sell it or recycle it?

For a planned build, the calculator works out what is still missing, with your current inventory taken into account.

Success means a player gets from "I have this item / I want that item" to a confident decision or a gather list in seconds, without going through wiki pages.

## Positioning

The app is built on the whole dependency graph from arcraiders.wiki: Cargo tables plus data parsed from item, Amplified Weapons and Amplified Research pages. It does not show one item at a time. That makes possible:
- transitive "needed for" chains;
- loop warnings (an item crafted from itself);
- by-products;
- comparing recycling in base with salvaging in a raid;
- value metrics per 100 value and per kg;
- a calculator that handles partial inventory at any level, alternative recipes, a "will get it ready-made" list, and unlock requirements (stations, blueprints).

## Operating Context

- Used alongside the game, usually between raids. The answer must be scannable at a glance.
- Lists are shared with friends through links (`#calc=` in the URL fragment, Discord-safe).
- Data comes from arcraiders.wiki via `fetch_data.py` and is refreshed weekly on the host. The data timestamp is shown in the UI.
- Hosted at arc.billy.pl on the homelab Raspberry Pi (`services/games/arc-atlas` in the homelab repo). `build_site.py` publishes the build there.

## Capabilities and Constraints

- **Item search:** by name, across all items, with a filter for items that aren't used in crafting. Search also covers amplifications.
- **Item page:**
  - rarity, value, weight and stack size;
  - "don't sell, needed for" (stations, projects, quests);
  - uses tree, sources (craft, loot, recycle, salvage), dependency graph, and a map of all chains.
- **Amplification pages:** unlock task, research cost, weapon materials.
- **Calculator:**
  - list of target items, per-item "have" counts, and alternatives ("or");
  - raid-salvage toggle;
  - "my base" (station levels and owned blueprints, saved locally);
  - shareable link, with restore of the previous list.
- **Settings:** light/dark theme, saved in localStorage.
- **Language:** English by default, with a switch to Polish. All UI copy moves to a string table. Game item names come from the wiki and stay in English.
- **Data:** arcraiders.wiki is the only source. The app never makes up item data.
- **Deploy:** static files on the Pi. No backend.
- **Tests:** the calculator and the wiki parsers have tests (`tests/`). They must keep passing through the migration.

## Brand Commitments

- The name is **ARC Crafting Atlas**.
- It is an unofficial fan tool. It credits arcraiders.wiki as the data source and must not present itself as an official Embark Studios product.
- Rarity colours mean the same as in the game. They are data, not decoration.
- **The ARC palette is binding (user decision, 2026-11-30).** The colours stay; a redesign changes type, density and composition, not the palette.
  - Dark theme: plum-black `#130918` ground, `#1e1224` surface, `#180d1d` sunk, cream `#ece2d0` ink, `#a89a8c` muted, `#3a2a3c` lines, amber `#f1aa1c` accent.
  - State colours: raid `#ec5a3c`, base `#57bb7c`.
  - Tri-colour hazard stripe: `#26bf57` / `#f1aa1c` / `#d63a2a`.
  - Light theme: cream `#ece2d0` ground, `#f7f0e3` surface, `#130918` ink, `#a86800` accent.
  - Exact values may be tuned for contrast (WCAG AA); the hues and roles stay.
- Copy is written in players' language and answers the questions players ask (keep / sell / recycle). Developer jargon (Cargo table names) doesn't belong in the main UI.

## Evidence on Hand

- `data.json`: the full item, crafting, recycling, workshop, project, quest, loot-source, research and amplification data from the wiki.
- `.impeccable/critique/`: a design critique from 2026-11-29 (26/40) with its priority issues.
- There are no usage statistics, testimonials or user counts. Don't fabricate any.

## Product Principles

1. **Answer first, explain on demand.** The verdict or gather list comes first. Instructions sit behind disclosure, not in walls of text.
2. **The plan is the workspace.** The calculator/list is a persistent destination you can reach from anywhere. It is not a sub-view of the item that happens to be open.
3. **Desktop-first density, phone-safe.** The layout is tuned for a second monitor next to the game, and quick look-ups still work on a phone.
4. **Never lose the player's work.** Lists, "have" counts and base settings persist, and destructive actions can be undone.
5. **Wiki-true.** Everything shown comes from the wiki data and says where it comes from.
