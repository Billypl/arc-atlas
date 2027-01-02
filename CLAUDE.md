# ARC Atlas

One site (crafting atlas + loot map) and the pipeline that prepares its data. See README.md for the layout and commands.
**This repository is public.**

## Architecture: features on a few layers

```
site/src/
  app/        start, routes, header, the list of features
  features/   one folder per feature: home, items, gear, graph, machines, places, loot-list, drawers, loot-map, …
  shared/     what features share: item links and stamps, icons, 3D, language, theme, saved settings
  game/       pure logic without DOM or texts: recipes, worth, time to kill, spot counts
```

1. **Imports only go down:** `app → features → shared → game`. `game/` imports nothing above it: an item link in `shared/` has
   to know the game data, while a calculation never needs a button.
2. **Features don't import each other.** What two features need goes down to `shared/` or `game/`; to show another feature,
   link to its address. Example: the item page takes "On the map" counts from `game/` and links to the loot map.
3. **The site and the pipeline meet only in `data/`** (and in the untracked `assets/`, fetched at run time). The site never
   imports from `pipeline/`, and the pipeline never reads `site/`. A change to a file's format changes both sides and a test
   in the same commit.
4. **A feature keeps its view, styles, texts and tests in its own folder.** Adding one means a new folder, one entry in
   `app/pages.ts` with its address, and a link in the header if it is a section of its own.
5. **No separate npm packages.** It is one site.

`site/tests/architecture.test.ts` checks rules 1–3 for the site, and that no files import each other in a
circle. Don't loosen it to make a change pass: move the code.

### How the site fits together

- `app/pages.ts` is the one list of pages: address, menu section, title and what draws the panel. `route.ts` reads the
  addresses from it, and a test checks that the header menu has a link for every section.
- The header is the same on all three HTML pages (`index.html`, `loot/index.html`, `loot/items.html`): its parts are in
  `app/parts/`, `page-parts-plugin.ts` puts them in, `app/header.ts` binds them. `app/loot-page.ts` starts it on the loot pages.
- A view never imports `app/`. To redraw or to go to another address it calls `shared/page.ts`, which `app/start.ts` plugs
  into at start.

`features/gear/` is the example to follow for a new feature:

- its rules are pure functions in `game/` (`addons.ts`, `effects.ts`, `weapon.ts`), each with a test next to it
- `gear.ts` is the entry with `renderGear` and `bindGear`; the other files are named after a part of the view
- texts are in `texts/{en,pl}.ts`; `texts/index.ts` joins them with the shared ones through `withTexts()`
- styles are in `gear.css`, imported by the entry; what other pages also use is in `shared/` with its own small CSS file

`features/loot-map/` and `features/encyclopedia/` build DOM elements with `el()` from `shared/el.ts`; the other features
write HTML as text. Names from the game's data go through `nameOf()` (`shared/i18n/name-of.ts`); sorting groups, marker
colours and addresses use the English one, so that they are the same in both languages.

Keep moves and behaviour changes in separate commits. The site works after every commit.

## Small files by splitting, never by squeezing

Limits for code: **300 lines per file, 140 characters per line, one statement per line.** Tests, interface texts (`en.ts`,
`pl.ts`), data and styles don't count. `site/tests/limits.test.ts` and `pipeline/tests/test_limits.py` check them.

**Never squeeze code to fit a limit.** Readable code that is too long gets split; it doesn't get denser. Forbidden:

- several statements on one line, expressions glued with commas, nested ternaries, `&&` or `||` in place of an `if`
- shortened names, and dropping comments, blank lines, types, checks or error handling to save lines
- hiding code where the limit doesn't look: in a string, a data file, a test or an excluded name
- raising a number in `limits.json`, adding a file to it, or changing the limits, without the user's go-ahead

**Prefer extracting and splitting into functions.** Do it while writing, not once the limit is hit:

- One function does one thing and its name says what. When it needs comments like "now the second part", or grows past
  about 40 lines, turn its parts into functions with names of their own.
- Take calculation out of views: numbers and decisions go to `game/` as pure functions with tests; the view only builds
  HTML and binds events, in separate functions.
- Code needed a second time becomes a function instead of a copy.
- Split a file by topic and name the new one after it (`gear/stats.ts`, `gear/slots.ts`), never `gear2.ts` or `helpers.ts`.
- If a file is about one thing and has no natural seam, say so and ask, instead of cutting it in half.

Older files over a limit are listed in `limits.json` next to each test, and their numbers only go down. To add something to
such a file, first extract the part you are changing, in its own commit. When a file got smaller, `npm run limits` (site) or
`LOWER_LIMITS=1 python3 pipeline/tests/test_limits.py` lowers its numbers. A moved file takes its entry along.

## Never commit

- Game assets or anything that contains them: map images, icons, models, renders, raw exports. They belong in `assets/` or
  the ignored folders listed in the README.
- Keys, the script seed, tokens.
- Personal data: host names, network addresses, home paths, links to private pages.
- Data from sources whose licence doesn't allow it. `data/place-models.json` must stay without the Emperor's machine
  positions; `place_models.py` writes the full version to `data/local/`.

`npm run build` leaves the loot map out; `build:loot`, which the public page uses, includes it. Files from the game may be on
the public page, but never in a repository.

## Working here

- Tests: `npm test` and `npm run typecheck` in `site/`, `python3 -m unittest discover pipeline/tests` in the root.
- Look at UI changes in a browser: desktop and phone width, English and Polish.
- Every interface text exists in both languages.
- Keep the language of comments and docs that a file already has (the atlas: Polish, the loot map: English). Commit
  messages, issues and PRs are in English.
- Never start a full export or render without the user's go-ahead: `render_map.sh`, `exporter meshes` over a whole map,
  `shoot_blender.sh` or `bench/run.py` over all scenes. They take hours. A few sample spots are fine.
- Blender renders on the graphics card. The card is a preference of the process and is not saved in a `.blend`, so every
  script that renders calls `use_gpu()` from `spot_render/cycles.py` (`pipeline/tests/test_gpu.py` checks it). Before a long
  run, look at `nvidia-smi` while a sample renders: a card near 0 % means that it runs on the CPU.
- A batch starts a new Blender per picture or chunk, which reads the scripts again. A fix therefore works from the next one
  on, without stopping the queue: test it on a copy first, then replace the file in one step (`mv`).
- Before saying that something is not in the game files, go through the checklist in `pipeline/datamine/EXTRACTING.md` §10.
- Record what you learn about the game files in `EXTRACTING.md`, and about rendering in `pipeline/maps/docs/PIPELINE.md`.
- Record a dead end only if someone could walk into it again: what looked right, why it was wrong, how to tell. Two or three lines
  next to the topic, no diary. Update or replace the old entry instead of adding another one.
- Use a git worktree for parallel work, so sessions don't switch each other's branch.
