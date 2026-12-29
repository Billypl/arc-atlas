---
name: ARC Crafting Atlas
description: Stamp-led field reference for ARC Raiders crafting, recycling and gathering, read on a second monitor between raids.
colors:
  ground: "#130918"
  surface: "#1e1224"
  sunk: "#180d1d"
  raised: "#281a2e"
  ink: "#ece2d0"
  muted: "#a89a8c"
  line: "#3a2a3c"
  line-strong: "#5a4560"
  amber: "#f1aa1c"
  on-amber: "#130918"
  accent: "#f1aa1c"
  raid: "#ec5a3c"
  base: "#57bb7c"
  stripe-1: "#26bf57"
  stripe-2: "#f1aa1c"
  stripe-3: "#d63a2a"
  r-common: "#9a9a9a"
  r-uncommon: "#26bf57"
  r-rare: "#00a9f2"
  r-epic: "#e04aae"
  r-legendary: "#ffc600"
  r-amplified: "#e88629"
  rk-common: "#5e5e5e"
  rk-uncommon: "#126b2f"
  rk-rare: "#006491"
  rk-epic: "#ac217c"
  rk-legendary: "#785a00"
  rk-amplified: "#8f4c13"
  paper: "#ece2d0"
  paper-ink: "#130918"
  mark: "#6b4a0c"
  light-ground: "#ece2d0"
  light-surface: "#f7f0e3"
  light-sunk: "#e5d9c4"
  light-raised: "#fbf6ec"
  light-ink: "#130918"
  light-muted: "#6a594d"
  light-line: "#cfbfa6"
  light-line-strong: "#a8957b"
  light-accent: "#875300"
  light-raid: "#aa341a"
  light-base: "#226b3e"
  light-paper: "#fffaf1"
  light-on-sel: "#fffaf1"
  light-mark: "#ffd77a"
typography:
  display:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "76px"
    fontWeight: 900
    lineHeight: 0.88
    letterSpacing: "-0.005em"
    fontVariation: "\"wdth\" 62"
  headline:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 900
    lineHeight: 1
    letterSpacing: "0.015em"
    fontVariation: "\"wdth\" 72"
  verdict:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "24px"
    fontWeight: 900
    lineHeight: 1
    letterSpacing: "0.01em"
    fontVariation: "\"wdth\" 66"
  title:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 900
    lineHeight: 1.05
    letterSpacing: "0.015em"
    fontVariation: "\"wdth\" 72"
  item-name:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 800
    lineHeight: 1.45
    fontVariation: "\"wdth\" 86"
  body:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "\"tnum\" 1"
    fontVariation: "\"wdth\" 100"
  body-sm:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.45
    fontFeature: "\"tnum\" 1"
  label:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 650
    lineHeight: 1.45
    letterSpacing: "0.09em"
  denomination:
    fontFamily: "Archivo, system-ui, sans-serif"
    fontSize: "46px"
    fontWeight: 900
    lineHeight: 0.85
    letterSpacing: "-0.01em"
    fontFeature: "\"tnum\" 1"
    fontVariation: "\"wdth\" 62"
rounded:
  sm: "2px"
  md: "4px"
  count: "9px"
  sheet: "12px"
spacing:
  s-1: "4px"
  s-2: "8px"
  s-3: "12px"
  s-4: "16px"
  s-5: "20px"
  s-6: "24px"
  s-7: "32px"
  s-8: "48px"
  s-9: "64px"
components:
  button-primary:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.on-amber}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "34px"
  button-primary-hover:
    backgroundColor: "#f3b437"
    textColor: "{colors.on-amber}"
  button-secondary:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "34px"
  button-secondary-hover:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 14px"
    height: "34px"
  button-small:
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "28px"
    typography: "{typography.body-sm}"
  input-search:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 40px 0 36px"
    height: "36px"
    typography: "{typography.body}"
  input-field:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "32px"
  sign-band:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.on-amber}"
    height: "48px"
    typography: "{typography.verdict}"
  sign-band-quiet:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    height: "48px"
  next-band:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.on-amber}"
    padding: "6px 24px"
    height: "44px"
  stamp:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.paper-ink}"
    padding: "10px"
    width: "112px"
    height: "138px"
  stamp-row:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.paper-ink}"
    padding: "5px"
    width: "38px"
    height: "44px"
  stamp-token:
    backgroundColor: "{colors.paper}"
    padding: "4px"
    width: "20px"
    height: "24px"
  tab:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    padding: "0 14px"
    height: "42px"
  tab-selected:
    textColor: "{colors.ink}"
  chip:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    rounded: "{rounded.sm}"
    padding: "4px 10px 4px 7px"
    height: "32px"
  chip-selected:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.ink}"
  segmented-selected:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    padding: "0 10px"
    height: "28px"
  count-badge:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.ground}"
    rounded: "{rounded.count}"
    padding: "0 5px"
    height: "18px"
---

# Design System: ARC Crafting Atlas

## Overview

**Creative North Star: "The Raider's Stamp Album"**

A field reference built like a stamp album crossed with terminal wayfinding. Every item is a perforated cream stamp with its rarity printed as a frame and its value as the denomination; every decision is a slim amber sign band that reads in one line. The item name is the headline, set in condensed heavy Archivo at the largest size on the page. Everything else is quiet plum-black ground, cream ink and hairlines.

The density is operational, not editorial: one-row top bar, long scannable trees and tables at a single 14px size ranked by weight, a 400px docked Loot list on wide screens. Sections are not wrapped in card boxes; type, space and 1px rules do the separating, with one exception: on the item page's Overview each content block sits on a quiet surface panel. Colour is spent on meaning only: amber for decisions, rarity hues as game data, red and green for raid and base state.

The palette is the ARC palette, fixed by the user. A light theme reuses the same hues on cream paper, with text-bearing values darkened until they pass WCAG AA on the darkest light background.

**Key Characteristics:**
- Perforated cream stamps are the only item token (or, with Item display: Icons, the dark icon tile); perforation never appears on anything else.
- Amber is reserved for decisions, the primary action and focus.
- One family, Archivo variable; the width axis (62% to 100%) carries the hierarchy.
- Flat at rest; shadows only on layers that float above the page.
- Small corners (2px and 4px); the stamp's scalloped edge is the system's one ornament.
- Tri-colour hazard stripe (green, amber, red) under the top bar as the brand mark.

## Colors

Plum-black ground, cream ink, one amber voice and a set of game-data hues that are never used decoratively.

### Primary
- **Decision Amber** (amber): fills the verdict sign band, the "Next to gather" band, the primary button, the skip link and text selection (sel), always with plum-black text on it (on-amber). As a 2px frame it outlines the "Don't sell, needed for" tab and block that hang from the Keep verdict. As `accent` it is the focus ring, the caret, checkbox tint and the selected chain in graph and map. In the light theme the fill stays the same amber; the text/border/focus role moves to **Burnt Amber** (light-accent), darkened to pass AA as text.

### Secondary
- **Raid Red** (raid): missing quantities, warnings, the "no blueprint" tag, salvaging edges and tags, destructive menu items. Light theme uses the darker light-raid.
- **Base Green** (base): enough / done states, the "have blueprint" tag, recycling edges and tags, success toast icon. Light theme uses light-base.

### Tertiary
- **Rarity hues** (r-common through r-amplified): the game's own colours for Common, Uncommon, Rare, Epic, Legendary and Amplified. Used for stamp frames, the tint of mounted album tokens, rarity marks in lists and the dock, and graph/map nodes. On cream stamp paper the rarity word uses the darkened **rarity-on-paper** set (rk-*), and the light theme swaps the r-* values to the same darkened set.
- **Hazard Stripe** (stripe-1, stripe-2, stripe-3): three full-width 2px lines stacked under the top bar (green on top, then amber, then red), a 6px band. Nowhere else.

### Neutral
- **Plum-Black Ground** (ground): page background, input wells, segmented-control trough.
- **Plum Surface** (surface): dock, drawers, popovers, toast, quiet sign band, secondary buttons.
- **Sunk Plum** (sunk): top bar and graph/map canvas.
- **Raised Plum** (raised): hover and selected row backgrounds, selected chips.
- **Cream Ink** (ink): all primary text; also the "selected" signal (tab underline, current nav underline, switch on, filled chip checkbox, count badges).
- **Dust Muted** (muted): secondary text, labels, inactive tabs and controls.
- **Hairline** (line) and **Strong Hairline** (line-strong): row dividers, control borders; strong for hover borders, popover borders, empty album slots.
- **Stamp Paper** (paper) with **Paper Ink** (paper-ink): the stamp face. Light theme paper is the brighter light-paper so stamps still read against a cream ground.
- **Find Highlight** (mark): background of search-match highlights.

### Named Rules
**The Amber Is a Decision Rule.** Amber fills only the verdict band, the "Next to gather" band, the primary action and text selection; as a line it frames only the Keep block and its connector, the focus ring and the selected graph/map chain. Selected tabs, nav, chips and segments, hover states, counts, badges and blueprint tags use ink, muted, red or green, never amber.

**The Rarity Is Data Rule.** Rarity hues mean exactly what they mean in the game and are never used for decoration, and never alone: every rarity mark is a distinct shape at 8 to 11px (common circle, uncommon diamond, rare square, epic triangle, legendary star, amplified chevron, no rarity a hollow ring), the same shapes in lists, the dock, the graph and the map.

**The Light Theme Earns AA Rule.** Light-theme text colours are the dark-theme hues darkened until they reach at least 4.5:1 on the darkest light background (light-sunk). Hues and roles do not change; only lightness does.

## Typography

**Display Font:** Archivo (variable, width 62 to 125%, weight 100 to 900, self-hosted, with system-ui fallback)
**Body Font:** Archivo at normal width
**Label/Mono Font:** Archivo; no second family, numerals are tabular everywhere

**Character:** One grotesque stretched two ways: condensed and black for names, verdicts and numerals so they hit like stencilled signage; normal width and regular weight for tables and running text so long lists stay readable.

### Hierarchy
- **Display** (900, clamp(40px, 7.4cqi, 76px), 0.88, width 62%, uppercase): the item or amplification name on its page; the Loot list page title uses the same treatment at clamp(40px, 6cqi, 64px). Long names step down to clamp(34px, 5.6cqi, 60px).
- **Headline** (900, 30px, 1.0, width 72%, uppercase): drawer titles and loading/error state headings.
- **Verdict** (900, 24px, 1.0, width 66%, uppercase): the verb in a sign band (KEEP, SELL · value, RECYCLE · value, NO VALUE); 20px at 70% for the "Next to gather" item name.
- **Title** (900, 22px, 1.05, width 72%, uppercase): section headings (Crafting chain, home sections, amplification steps) and the dock's Loot list title.
- **Item name** (800, 15px, width 86%): item names in stamp rows and base-station rows.
- **Body** (400, 14px, 1.45, tabular numerals): tables, trees, facts, running text; prose capped at 60 to 75ch. Quantities rank by weight (800) at the same size, not by size.
- **Body small** (400, 12.5px): notes, sub-lines, meta.
- **Label** (650, 11px, 0.09em, uppercase, muted): table headers, fact terms (Craft, Salvage, Recycle, Loot), dock section labels, legend headers.
- **Denomination** (900, 46px, 0.85, width 62%): the value printed on a header stamp; steps to 37 / 30 / 25px as digits grow (34px and down on phones), 10.5px centred on row stamps.

### Named Rules
**The One Family Rule.** Archivo only. Hierarchy comes from width and weight on the variable axes, never from a second typeface.

**The Same Size, Heavier Rule.** Inside tables and trees everything is body size; importance is weight (600 to 800) and ink vs muted, so columns align and scanning stays flat.

## Layout

Single main column with a docked Loot list. At 1200px and up the shell is `1fr | 400px`: the dock is sticky under the top bar, full height, on the surface colour with a hairline on its left. A chevron button in the dock header collapses it to a 46px rail (vertical "Loot list" label in condensed caps plus the target count badge; the whole rail is the expand button), the main column taking the freed width; the column width eases out over 200ms while the panel keeps its full width and is clipped, so nothing rewraps mid-transition. The choice persists (`arc-dock`). Below 1200px there is no dock; the full Loot list page is the List. The content page is capped at 1280px (1440px on the Loot list page) and uses container queries (`page`) for its own breakpoints at 1060, 900, 760, 640, 560 and 480px.

The item Overview is one tab in two equal columns split by a hairline: left "← Comes from" (crafting, loot and rewards, recycling and salvaging), right "Goes into →" (amplifications, the crafting chain), the same words and arrows as the graph's side captions, each heading in 24px condensed caps with its count in quiet 13px muted text. Subsections inside a column are label-style caps headings. The Overview is a container (`ov`): two columns from 1100px of container width (1440 with the dock collapsed, 1600+ with it open), otherwise stacked with Comes from first (1440 with the dock open, laptops, phones). Each column is its own container (`ovc`) and compacts by its own width: the recycling table shows # · tag, name and by-products ("also gives: …", 12.5px muted, on the same line, wrapping as one unit) · a path button · rarity · measures, and at 720px and below drops rarity and the measures not sorted on (loops shrink to a warning mark). The path (step kinds, quantities, intermediate items) never takes row space: a 28px ghost icon button (40px on touch) opens it in a surface popover with the Pop shadow, on hover and on click/tap/Enter (pinned, aria-expanded), closed by a second click, Esc or a click outside; the "Goes into" crafting chain (toolbar, tree and "Show all" on one panel) is one line per row in fixed columns with caps headers once above: Item (tree indent, chevron, rarity mark, name with ellipsis and full name in its title) · Qty (the factors along the path, this row's own first, e.g. "2 × 2", so the tail lines up under the row above; muted ×) · Total (= N, 800 weight) · Station · Notes (blueprint mark first, then badges, then "N more", kept to one line; what doesn't fit is in the cell's title), numbers in tabular figures and right-aligned; the item column shrinks by one indent per level so every other column lines up across depths, and at 560px and below station and notes drop to a small muted second line under the name (names may wrap there). Long lists (recycling sources, the first level of the uses tree, rewards, amplification tables) show 10 rows with "Show all N" and back "Show fewer". Rows are compact: 6px cell padding, 30px tree rows. Each column keeps at most four controls visible; the rest sit under More options.

The top bar is one 56px row on the sunk colour followed by the 6px hazard stripe (three stacked 2px lines). At 1100px and up the nav reads Map, Loot list (with the target count badge), My base, Filters, and the page you are on carries a 2px ink underline; below 1100px the nav, language and theme move into a "more" popover and Loot list becomes a bordered button in the bar; below 760px the bar is brand, search, Loot list and more, and page padding drops from 32px to 16px. Drawers (My base, Filters) are 480px right-side sheets that become bottom sheets on phones.

The loot map (`/loot/`) fills the window under the top bar: a 320px list on the sunk colour, the map, and the card of the selected spot. The card is a docked column (clamp(440px, 36vw, 720px)) that narrows the map instead of covering it, and answers in this order: name (30px condensed caps beside a 72px picture, stays while the rest scrolls), the chance as a 44px amber number, the render of the spot edge to edge in 16:9 with the view switch and the full-screen button on it, then the chance by map condition, the floor, the kinds, and what it can contain as a grid of 48px icon plates. How the game rolls it is folded at the end. Under 1100px the card takes the place of the list; under 760px list and card are bottom sheets over the map.

Spacing runs on a 4px-based scale (s-1 4px to s-9 64px). Sections in a panel are 32px apart; home columns 48px to 64px; rows inside lists are 7 to 10px tall padding with 1px dividers. Touch targets grow to 44px under `pointer: coarse` for every control.

The item head is the fixed composition: breadcrumb, then stamp + display name + meta + actions on one grid row, then the full-bleed verdict band (it reaches out through the page padding), whose right end bends down into the "Don't sell, needed for" block beside the facts list.

### Named Rules
**The No Box Rule.** Content sections are never wrapped in cards. They are separated by type, 32px of space and 1px hairlines. Borders are for controls, floating layers, the album's slots and the needed-for block that hangs from the verdict band.

**Exception: Overview content panels.** On the item page's Overview tab ("Comes from" | "Goes into"), each content block (a recipe, Where to find and buy, Rewards, the recycling and salvaging table with its controls and legend, an amplification table, the uses tree) sits on a quiet panel: surface fill, 1px line border, 4px radius, 12px/16px padding (12px sides in a narrow column), no shadow. The section heading and its one-line explainer stay above the panel, outside it, with more space above the heading than below. Panels are never nested: a panel holds rows, tables and trees, never another panel. Sibling blocks of one section (Where to find and Rewards) sit side by side when the column gives each 300px.

## Elevation & Depth

Flat at rest, with tonal layering: sunk (top bar, canvases) below ground (page) below surface (dock, drawers) below raised (hover, selection). Shadows exist only on layers that float over content: popovers, search suggestions, the map/graph info card, toast and drawers. In the light theme the shadows warm to brown, and the stamps gain a soft paper drop shadow so cream-on-cream stays legible; mounted album tokens get an ink-toned perforation outline plus a 1px shadow.

### Shadow Vocabulary
- **Pop** (`box-shadow: 0 12px 32px -8px rgb(0 0 0 / .55), 0 2px 6px rgb(0 0 0 / .35)`; light `0 12px 32px -8px rgb(60 35 20 / .35), 0 2px 6px rgb(60 35 20 / .18)`): menus, suggestions, toast, map/graph card, mobile tools menu.
- **Sheet** (`box-shadow: -24px 0 48px -24px rgb(0 0 0 / .5)`; bottom sheet `0 -24px 48px -24px rgb(0 0 0 / .5)`): drawers.
- **Paper** (`filter: drop-shadow(0 1px 1px rgb(60 35 20 / .28)) drop-shadow(0 3px 6px rgb(60 35 20 / .14))`, light theme only): stamps.
- **Mounted token** (`filter: drop-shadow(0 0 .5px var(--paper-ink)) drop-shadow(0 0 .5px var(--paper-ink)) drop-shadow(0 1px 1px rgb(60 35 20 / .35))`, light theme only): album tokens that are filled, so their perforation reads on cream.

### Named Rules
**The Flat-By-Default Rule.** Nothing in the page flow casts a shadow. Depth comes from the four tonal steps; a shadow means "this floats and will go away".

## Shapes

Small, nearly square corners: 2px for chips, slots, menu items and highlights; 4px for buttons, inputs, popovers and canvases; 9px pill only for numeric count badges; 12px only on the top corners of a phone bottom sheet. The stamp is the one organic silhouette: a scalloped perforated edge cut with a radial-gradient mask (5px radius on header stamps, 2.5px on row stamps, 2px on tokens), with a 3px rarity frame and a 1px inner rule printed inside the face. Missing album slots and ghost tokens use a 1.5px dashed strong hairline; filled ones go solid. Selection is drawn as a 2px ink underline (tabs, nav, segmented control), never a pill.

### Named Rules
**The Perforation Is Only for Items Rule.** The stamp edge marks an item token and nothing else: not buttons, not panels, not amplifications (amplification pages deliberately have no stamp).

## Components

### Buttons
Compact and square-shouldered, built for repeated clicks.
- **Shape:** gently squared (4px), 34px tall (28px small; 40 to 44px on touch).
- **Primary:** Decision Amber fill with plum-black 600 text; one per view (Add to loot list, Open full loot list).
- **Hover / Focus:** border to strong hairline and background to raised; primary lightens 12% toward white. Active nudges down 1px. Focus is a 2px accent ring at 2px offset. Transitions 180ms on the expo-out curve.
- **Secondary / Ghost:** surface fill with hairline border; ghost has no fill or border until hover. Icon buttons are square at control height.

### Sign Band (signature)
- **Style:** one line, at least 48px tall, amber fill, plum-black text: condensed black verb, a 2px vertical rule, then the reason in 15px with quantities bold.
- **States:** Keep ("KEEP | needed for N things · surplus: sell for X, recycling gives Y") whenever the item is needed for something; otherwise Sell · value or Recycle · value with the other option as the reason.
- **Variants:** the item verdict runs full bleed; in the Keep state its right end becomes a tab (Don't sell: needed for N things) framed in 2px amber that opens into the amber-framed needed-for list. The quiet variant (surface fill, muted verb, hairline inset) is for items with no decision. The "Next to gather" band in the dock and Loot list page uses the same grammar with a small caps label.

### Stamps (signature)
Every stamp takes its frame colour from the item's rarity (3px frame plus a 1px inner rule on the header stamp, 2px on smaller sizes); paper and ink are fixed.
- **Header stamp** (112 x 138px, 84 x 104px on phones): name in 8.5px caps at the top, denomination in the middle, rarity word at the bottom in its on-paper colour.
- **Row stamp** (38 x 44px): the value centred in 10.5px condensed black; when the item has no value, its rarity shape instead. Used in stamp rows (home, amplification costs).
- **Item display: Icons** (default; Simplified is the stamp face above): the item is shown as an **icon tile** instead of a stamp, after the wiki's own item image. A 4px-cornered plate with a 135-degree wash from the rarity hue mixed 42% into surface plum (top-left; grey Common gets 48% so it still reads as a tier, gold Legendary 36% so it stays gold) through a half-strength mid tone into deep cool plum-black #0e0a1a (bottom-right), a 1px inset rule of the rarity hue at 24% alpha on all four sides, and the transparent wiki render centred at about 84% of the tile with a soft dark drop shadow. No text on the tile: rarity is in the meta line, value in the verdict band. The plate stays dark in the light theme (it is the picture's backing) and keeps the game's bright rarity hues there. Header tile 112px square with a 94px picture (84 / 70px on phones); row tile 36px square with a 30px picture, centred in the 38px row-stamp column so names align. Album tokens stay stamps; items without a picture keep the stamp. Thumbnails are about 2x the picture: 192px for the header, 64px for rows.
- **Token** (20 x 24px, no text): mounted in an album slot when you have enough, its face tinted with the rarity colour (28% into paper in dark, 40% in light); an unfilled dashed token when missing.

### Chips
- **Style:** transparent with hairline border, 2px corners, muted 13px text and a leading 16px checkbox square.
- **State:** selected fills raised, text to ink 650, the checkbox fills ink with a ground-coloured check.

### Cards / Containers
- **Corner Style:** 4px where present.
- **Background:** surface for floating layers (popovers, map card, toast, drawers) and for the Overview content panels (flat, hairline, no shadow); none for other content sections.
- **Shadow Strategy:** pop shadow only when floating (see Elevation).
- **Border:** strong hairline on floating layers; hairline on the switch row and canvases.
- **Internal Padding:** 12 to 16px on floating cards, 20 to 24px in drawers.

### Inputs / Fields
- **Style:** ground-coloured well with hairline border, 4px corners; 36px tall in the top bar with a leading search icon and a `/` shortcut key cap, 56px on home.
- **Focus:** border turns accent plus a 1px accent ring; no glow.
- **Have counts:** borderless right-aligned numerals in raid red until enough, then ink; on focus they gain a ground well and accent border.

### Navigation
- **Top bar:** brand in 850 condensed caps, search, then plain text links (500, ink) with surface-fill hover; the current route gets a 2px ink underline. Language is a segmented control; theme is a square icon button.
- **Tabs:** 15px 600 muted; selected goes ink with a 2px ink underline on the hairline. An item page has two: Overview and Graph (older saved "uses" / "sources" values open Overview).
- **Mobile:** tools collapse into a 280px popover with 44px rows.

### Album Slots (signature)
Materials in the Loot list as rows on the surface: token, name, have, need. Missing is a dashed strong-hairline outline with an unfilled dashed token and a red have count; enough is a solid hairline row on surface with a mounted, rarity-tinted stamp token and ink numbers.

## Do's and Don'ts

### Do:
- **Do** put amber only on the verdict band and its Keep frame, the "Next to gather" band, the single primary action, focus rings, text selection and the selected graph/map chain.
- **Do** draw every rarity mark as its own shape (circle, diamond, square, triangle, star, chevron, hollow ring), and use the darkened rk-* set for rarity text on cream.
- **Do** set item names, verdicts and denominations in Archivo 900 at 62 to 72% width, uppercase; set tables and prose at normal width.
- **Do** separate sections with type, 32px of space and 1px hairlines.
- **Do** give every control a 44px target under `pointer: coarse`.
- **Do** keep light-theme text colours at 4.5:1 or better on light-sunk (#e5d9c4).
- **Do** carry the 6px stripe (green, amber, red 2px lines stacked) directly under the top bar.

### Don't:
- **Don't** change the ARC palette's hues; tune lightness only, for contrast.
- **Don't** use amber for selected tabs, chips or nav, hover, counts, badges, tags or decoration; those are ink, muted, red or green.
- **Don't** put the perforated stamp edge on anything that is not an item.
- **Don't** wrap content sections in card boxes (the Overview content panels are the one exception, never nested) or give in-flow elements a shadow.
- **Don't** introduce a second typeface; hierarchy comes from Archivo's width and weight.
- **Don't** use rarity colours for anything but rarity, or show rarity by colour alone.
