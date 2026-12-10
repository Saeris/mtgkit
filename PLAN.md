# Keyrune / Mana monorepo: implementation plan

This file is the single source of truth for the migration. Every implementing agent reads it first. If a phase discovers that part of the contract below cannot work as written, it fixes the contract here (in the "Amendments" section at the bottom, with the reason) instead of silently diverging.

## Goal

Turn `@saeris/react-keyrune` (a 2018 React wrapper around the Keyrune icon font, built with nwb) into a Vite+ monorepo that ships SVG-based Magic: The Gathering icon components for React, Vue, Svelte and Astro, plus framework-agnostic core packages, for both upstream icon families: [Keyrune](https://github.com/andrewgioia/keyrune) (set symbols) and [Mana](https://github.com/andrewgioia/mana) (mana and card symbols). It absorbs the sibling libraries `react-mana`, `vue-keyrune` and `vue-mana`. The demo becomes an Astro docs site with a react-icons style icon browser, deployed to Cloudflare.

## Reference material

Read these instead of guessing at conventions. The scratchpad copies are fresh shallow clones of the remotes; the user's local checkouts of the same repos are behind and must not be used.

| What                                            | Where                                                                                                                |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Tooling conventions (single package)            | `<scratchpad>/refs/library-template`                                                                                 |
| Monorepo + Astro docs conventions               | `<scratchpad>/refs/mirrordown`                                                                                       |
| README format                                   | Valimock's `README.md` and the Mirrordown root `README.md`                                                           |
| Upstream Keyrune 3.19.0 (read-only browse copy) | `<scratchpad>/upstream/keyrune`                                                                                      |
| Upstream Mana 1.18.0 (read-only browse copy)    | `<scratchpad>/upstream/mana`                                                                                         |
| The v1 library and demo being replaced          | `git show master:src/keyrune.js`, `git show master:demo/src/index.js` (and siblings)                                 |
| SVG linked parameters                           | https://pepelsbey.dev/articles/svg-link-params/ (digest in "Rendering contract")                                     |
| Client-side search in Astro                     | https://evilmartians.com/chronicles/how-to-add-fast-client-side-search-to-astro-static-sites (digest in "Docs site") |

Rules for all agents: follow `AGENTS.md` once Phase 1 has created it. Use `vp` for everything (`vp install`, `vp check`, `vp test`, `vp run`), never the package manager directly. Do not commit, push, publish, or claim npm names. Do not write outside this repository except in the scratchpad. Soft-wrap markdown prose.

Added after Phase 1 started, also in the scratchpad `refs` folder beside the two above: `figma-plugin-template` (the user's Figma plugin conventions: read its `SPEC.md`, `AGENTS.md` and `.claude/skills/figma-plugin-*`), `phosphor-figma` (the Phosphor Icons Figma plugin source, MIT) and `phosphor-homepage` (the phosphoricons.com source, MIT). The Phosphor repos are UX and behaviour references, not code to copy.

## Decisions

These were made from the brief and the reference repos. The ones marked **(confirm)** are the user's to overrule before the first publish; they are cheap to change until then.

1. **Layout.** `packages/*` for published packages, `tools/*` for private build tooling, `plugins/*` for design-tool plugins (the Figma plugin), `docs` for the site, `scripts` for repo scripts. Yarn 4 workspaces, `nodeLinker: node-modules`, shared versions in the `.yarnrc.yml` catalog, exactly as the template and Mirrordown do.
2. **Package names.** Superseded by the mtgkit rename ("Added after Phase 2" below, and the "Rename and restructure" amendment for the final list). Two cores, one per icon family, because the upstream packages version independently and a consumer of one family should not download the other. The original plan kept the existing npm names of `@saeris/react-keyrune`, `@saeris/react-mana`, `@saeris/vue-keyrune` and `@saeris/vue-mana` and added Svelte and Astro packages per family; `@mtgkit/react` and `@mtgkit/vue` replace those four, and one package per framework covers both families.

3. **Upstream sync.** Both upstream npm packages ship their `svg/` sources (434 and 308 files), so each core takes its upstream as a pinned `devDependency` (`keyrune`, `mana-font`) and generates everything from `node_modules`. Syncing with upstream is a version bump plus `vp run generate`. Generated files are committed, so a sync shows up as a reviewable diff and consumers of the repo need no generate step.
4. **Default branch (confirm).** The template's workflows and Bumpy config target `main`; this repo is on `master`. Everything is written for `main`. The user renames the branch on GitHub.
5. **Docs domain.** Superseded: the site is `https://mtgkit.dev` ("Added after Phase 2"), set once as the Astro `site`.
6. **JSR.** Optional in the template; skipped.
7. **No generated per-icon components.** react-icons generates one component per icon. Here each framework gets one generic component that takes either a code string (sprite) or a tree-shakeable icon data object (inline). Same bundle result, a fraction of the generated code, identical API in four frameworks.

## Rendering contract

Three ways to put an icon on a page, all fed by the same generated assets. The sprite and the per-icon SVG files author every paint as `env(--name, fallback)` so they are ready for CSS linked parameters and render normally everywhere else.

What the linked-parameters article establishes (September 2026): the page sets `link-parameters: param(--name, value)` on the element that carries the image (an `<img>` or an element with a CSS image; it is not inherited, and a wrapper does nothing); the SVG reads it with `env(--name, fallback)` in presentation attributes or its own `<style>`. Only Firefox Nightly 153+ and Safari TP 253 (flagged) implement it. It works for `<img>` and CSS images only: `<svg><use href>` and `<object>` get no parameters, though `currentColor` and inherited custom properties do cross the `<use>` boundary. `param(--x, currentcolor)` does not work (the keyword resolves inside the image). `@supports (link-parameters: param(--a, red))` detects it. Fragments (`sprite.svg#id` via `<view>` or `:target` stacks) work in `<img>`. Because every `env()` carries a fallback, enhancement is free.

| Mode                                          | Markup                                                  | When                                                                                   | Colouring                                                                                                                                                                                                                                                     |
| --------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sprite** (default for a code string)        | `<svg class="ss …"><use href="{sprite}#{code}"/></svg>` | Codes known only at runtime, e.g. from card data. One cached file, no icon data in JS. | `currentColor` and custom properties, which inherit into the `<use>` shadow tree. Same-origin only.                                                                                                                                                           |
| **Inline** (an icon data object)              | `<svg class="ss …"><path d="…"/></svg>`                 | Zero-config, SSR-safe, tree-shaken. The react-icons experience.                        | Same custom properties.                                                                                                                                                                                                                                       |
| **CSS image** (stylesheet only, no component) | `<i class="ss ss-leg"></i>`                             | No framework; drop-in replacement for the upstream font classes.                       | Today: `mask-image` over a `background` (one paint, gradients for free). Under `@supports (link-parameters: …)`: `background-image` with per-layer `param()`s, which is what makes multi-layer icons (duo set symbols, mana costs) colourable from CSS alone. |

One custom-property vocabulary drives all three: the core's stylesheet maps props/classes (rarity, gradient, foil, cost colours) to properties such as `--ss-fill` and `--ss-border`; the SVGs read `env(--ss-fill, var(--ss-fill, currentColor))` or the equivalent that Phase 2 proves in real browsers. Class prefixes stay upstream's: `ss` for Keyrune, `ms` for Mana.

The sprite URL resolves as: `sprite` prop, then a per-framework provider/config, then the default `/keyrune.svg` (or `/mana.svg`). Docs show how to serve it (copy to `public`, or import the asset URL through the bundler).

## Core package contract (`@mtgkit/keyrune`; `@mtgkit/mana` mirrors it)

| Export            | Contents                                                                                                                                                                                                                                                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `.`               | Metadata and helpers only, no path data: the set list (code, name, category, layers), a `SetCode` union type, `categories`, `rarities`, `sizes`, rarity alias resolution, the shared function that turns component props into the class list / attributes / style, and `renderToString(props)` returning the canonical `<svg>` markup for any TypeScript consumer. |
| `./icons`         | One named export per icon holding its data (code, name, viewBox, layers with path data). Uniform prefix so codes that start with a digit stay valid identifiers: `ssLeg`, `ss10e`; for Mana `msG`, `msAbilityFlying`. `sideEffects: false`.                                                                                                                        |
| `./sprite.svg`    | The sprite sheet: `<symbol>`s for `<use>`, plus whatever `<view>`/stack structure `<img>` and CSS images need.                                                                                                                                                                                                                                                     |
| `./svg/*.svg`     | One optimised file per icon, same `env()` authoring.                                                                                                                                                                                                                                                                                                               |
| `./css`           | The stylesheet the components rely on: sizes, fixed width, rarity colours, gradients, foil (Mana: cost, split costs, shadow, half, loyalty), and the `@supports` linked-parameters branch.                                                                                                                                                                         |
| `./icons.css`     | Class-per-icon rules for the CSS image mode.                                                                                                                                                                                                                                                                                                                       |
| `./metadata.json` | The metadata as JSON, for the docs search index and non-JS consumers.                                                                                                                                                                                                                                                                                              |

`renderToString` is the canonical output. Every framework component must produce markup equal to it for the same props, after whitespace/attribute-order normalisation. That parity test is the main acceptance criterion for Phases 3 and 4.

## Component contract

`Keyrune` props, keeping every v1 prop: `set` (code string, sprite mode), `icon` (data object, inline mode), `rarity` (`common`/`c`, `uncommon`/`u`, `rare`/`r`, `mythic`/`m`, `timeshifted`/`t`), `size` (`2x`–`6x`), `fixed`, `gradient`, `foil`, plus new `title` (accessible name; without it the icon is decorative and `aria-hidden`), `sprite` (URL override), and pass-through of class and other attributes to the `<svg>`.

`Mana` props, keeping every v1 prop: `symbol`, `icon`, `size`, `cost`, `shadow` (implies `cost`), `half`, `fixed`, `loyalty` (0–20), plus `title` and `sprite`.

Breaking changes for 2.0: renders `<svg>` instead of `<i>`; no `keyrune` / `mana-font` peer dependency and no font; ESM only; React 18+, Vue 3, Svelte 5, Astro 5+. The Vue packages keep `app.use()` plugin installation.

Packaging per framework: React is built with `vp pack` (tsdown). Vue is written as `defineComponent` + `h()` in plain TypeScript, so it needs no SFC compiler and also builds with `vp pack`. Svelte ships `.svelte` source with types the way `@sveltejs/package` does. Astro ships its `.astro` file as source.

## Phases

Each phase ends with `vp check`, `vp test` and `vp run -r build` passing from the repo root, and a report of what was verified, what was not, and any amendment made to this file.

### Phase 1: Foundation (one agent)

- Remove nwb, Babel, ESLint, Prettier, lint-staged, Snyk, Codecov, Greenkeeper, Travis, Jest, Sass, emotion and their config files; drop the Yarn 1 lockfile.
- Recreate the root from library-template and Mirrordown: Yarn 4 with the pinned release, `.yarnrc.yml` catalog, `vite.config.ts` (lint and fmt from `@saeris/configs`, tasks, test projects), `tsconfig.json`, `.gitignore`, `.gitattributes`, `.vscode`, `AGENTS.md` (with a `CLAUDE.md` pointing at it), `.bumpy`.
- GitHub workflows: `ci.yml`, `bumpy-check.yml`, `release.yml`, combining the template's plan / version-pr / publish job split and trusted publishing with Mirrordown's monorepo handling. Repository guards use `== 'mtgkit/mtgkit'` (since the rename).
- Scaffold every workspace in the table above with its `package.json`, `vite.config.ts`, `tsconfig.json` and a placeholder entry, with framework dependencies already installed, so later agents working in parallel never need to touch the lockfile for the common case.
- `git mv demo docs`; move `resources/header.png` to `docs/public/`; delete the old React demo source (it stays readable through `git show master:…`), keeping the public assets; leave a minimal Astro 7 shell with `wrangler.jsonc` so the workspace builds.

### Phase 2: Icon pipeline and `@mtgkit/keyrune` (one agent)

- `tools/icon-pipeline`: read upstream SVGs, optimise (SVGO), normalise viewBoxes, rewrite paints to `env()`, assemble layers, emit per-icon files, sprite, icon data modules, metadata and CSS. Parameterised so Mana reuses it.
- Keyrune specifics: set names and categories parsed from upstream `less/icons.less` comments; duo/border/colour/white layers composed per `less/duo.less` and `less/border.less`; rarity colours, gradients and foil from `less/rarities.less`.
- `packages/keyrune` per the core contract, with the `generate` task and committed output.
- Prove the rendering contract in a real browser (sprite via `<use>`, inline, mask, fragment in `<img>`), and record what was and was not verifiable (linked parameters themselves need Firefox Nightly).
- Tests that encode intent: every upstream SVG yields an icon; every code in `icons.less` has metadata; rarity aliases resolve; `renderToString` snapshots for representative prop combinations; the sprite contains a symbol per icon.

### Phase 3: in parallel (five agents)

- **`@mtgkit/mana`** on the Phase 2 pipeline: costs and their colours, split costs, shadow, half, loyalty with numbers, DFC, duo, aliases, all from upstream `sass/`.
- **`@mtgkit/react`, `@mtgkit/vue`, `@mtgkit/svelte`, `@mtgkit/astro`** (since the rename, one package per framework for both families): one agent each, starting with `Keyrune`, implementing the component contract, the sprite provider/config idiom for that framework, SSR-string parity tests against `renderToString`, and a package README.

### Phase 4: in parallel (six agents)

- **`Mana` in `@mtgkit/react`, `@mtgkit/vue`, `@mtgkit/svelte`, `@mtgkit/astro`**: the Phase 3 framework agents add the Mana component to their package.
- **Docs site** in `docs` (Astro 7, CSS modules, modern CSS first, minimal JS):
  - The site is a digital sticker sheet for engineers and designers: the fastest path from "I need the Legends symbol" to SVG or code on the clipboard. It combines the best of react-icons (families and categories, per-framework import snippets) and phosphoricons.com (a persistent toolbar whose controls restyle the whole grid live, an inline detail panel, URL-addressable state). Study both live sites with the browser tools and both Phosphor source clones (`refs/phosphor-homepage`) before designing.
  - Toolbar, always reachable: search, family switch (Keyrune / Mana), the family's style controls (Keyrune: rarity, gradient, foil; Mana: cost, shadow), a size slider and a colour picker. These set custom properties on the grid container, so the whole sheet restyles with no per-icon script; `:has()` and custom properties do the work wherever possible.
  - Grid: every icon rendered from the sprite, grouped by category with sticky category headings and a category/tag filter, keyboard navigable (arrow keys move through the grid), with counts and a proper empty state.
  - Detail panel for the selected icon, inline in the grid as Phosphor does it: large live preview reflecting the toolbar state, name, code, category and aliases, then one-click actions: copy SVG (which pastes straight into Figma as a vector), copy the snippet for React / Vue / Svelte / Astro / HTML+CSS / CSS image with the current props filled in, copy the code or name, download SVG and PNG. Icons are draggable out of the page as SVG. Every copy confirms with a toast/live-region message.
  - All state lives in the URL (`?q=`, family, selected icon, style controls) so any view can be linked and shared.
  - Search following the Evil Martians article: MiniSearch, index built at build time by a static endpoint (`/search-index.json`) from core metadata plus guide content, fetched lazily on first focus, field boosts (code and name over category and aliases), prefix and fuzzy matching, Ctrl/Cmd+K, arrow-key navigation with focus kept in the input. Added beyond the article: `?q=` URL sync, combobox/listbox ARIA, a live region for result counts.
  - Guides as content: installation, one page per framework, rendering modes and linked parameters, serving the sprite, migrating from v1.
  - `wrangler.jsonc` for Cloudflare Workers static assets and the `build:site` task, as Mirrordown has them.
- **Figma plugin** in `plugins/figma` (private `@mtgkit/figma`, Bumpy-ignored), in the style of the Phosphor Icons plugin, built on the user's figma-plugin-template (React UI inlined to one HTML file, typed IPC bridge between UI and sandbox, generated manifest):
  - UI: search, Keyrune / Mana switch, the same style controls as the docs toolbar, a virtualised icon grid, recently used icons, a resizable window whose size persists in `clientStorage`, Figma theme colours.
  - Placing icons: click inserts next to the current selection (or at the viewport centre) and selects the new node; drag-and-drop places at the drop point through Figma's `drop` event. The node is a named, aspect-locked frame of flattened vectors (`Keyrune / LEG / Legends`), multi-layer icons keep one named vector per layer, and rarity colours, gradients and foil become real Figma solid and gradient paints.
  - Icon data is bundled from the cores, so the manifest declares no network access. Editor types: Figma, FigJam, Slides.
  - Tests: the sandbox logic against a mocked `figma` global and the IPC contract, as the template does; the UI exercised in a browser. Loading it into Figma itself is manual (Plugins → Development → Import plugin from manifest → `plugins/figma/dist/manifest.json`).
  - Release: a `plugin.zip` attached to a GitHub Release, as the template's workflow does; publishing to Figma Community is manual because Figma has no publish API.
  - The workspace skeleton and its dependencies are added between Phases 2 and 3, before any agents run in parallel, so the lockfile is settled.

### Added after Phase 2: rename, font package, header artwork

These came from the user after Phase 2 and are settled at the Phase 2 → 3 boundary, before the framework agents start, because the rename decides how many framework packages there are.

- **Rename: the project is now `mtgkit`** (decided by the user, who has claimed the `@mtgkit` npm scope). This supersedes Decision 2's package table. The rename itself runs after the Mana core agent finishes, so its imports are not pulled out from under it.

  | Directory             | npm name                | Notes                                                                                   |
  | --------------------- | ----------------------- | --------------------------------------------------------------------------------------- |
  | `packages/keyrune`    | `@mtgkit/keyrune`       | core, set symbols                                                                       |
  | `packages/mana`       | `@mtgkit/mana`          | core, mana and card symbols                                                             |
  | `packages/react`      | `@mtgkit/react`         | exports `Keyrune` and `Mana`; replaces `@saeris/react-keyrune` and `@saeris/react-mana` |
  | `packages/vue`        | `@mtgkit/vue`           | exports both; replaces `@saeris/vue-keyrune` and `@saeris/vue-mana`                     |
  | `packages/svelte`     | `@mtgkit/svelte`        | exports both                                                                            |
  | `packages/astro`      | `@mtgkit/astro`         | exports both                                                                            |
  | `packages/beleren`    | `@mtgkit/beleren`       | the font; replaces `@saeris/typeface-beleren-bold`                                      |
  | `tools/icon-pipeline` | `@mtgkit/icon-pipeline` | private                                                                                 |
  | `plugins/figma`       | `@mtgkit/figma`         | private, the Figma plugin                                                               |
  | `docs`                | `@mtgkit/docs`          | private                                                                                 |

  Every new package starts at `0.0.0`. Each framework package depends on both cores and re-exports nothing from them beyond types; a consumer who uses only `Keyrune` pays nothing for `Mana` after tree-shaking. The five old `@saeris/*` packages are not in this repo any more; the user deprecates them on npm with a pointer to their replacement. The GitHub repository slug is assumed to be `mtgkit/mtgkit` (the pattern of `mirrordown/mirrordown` and `discordkit/discordkit`) unless the user says otherwise, and it appears in exactly the places a search for it finds: `repository`/`homepage` fields, workflow guards, README links. JSR publishing stays out.

- **Beleren font package**, replacing the user's `@saeris/typeface-beleren-bold` (2018), laid out the way Fontsource lays out its packages so it can be self-hosted the same way: `index.css` plus per-weight/style CSS, `files/*.woff2` and `.woff`, `metadata.json` and `unicode.json`. Sources are the font files already in that package (Bold, SmallCaps Bold, SmallCaps Bold Italic); the build converts to WOFF2 and writes the CSS, with `font-display: swap`. The docs site consumes it for its headings in place of the loose files in `docs/public/fonts`. The typeface is Wizards of the Coast's, so the package carries the same notice the old one did; whether to publish it is the user's call.
- **Header artwork as SVG.** `docs/public/header.png` (the Legends set symbol beside the wordmark in Beleren Bold, with a soft shadow, on slate blue) is regenerated by a script as `logo-light.svg` and `logo-dark.svg`, the way Discordkit's README header works (`<picture>` with a `prefers-color-scheme` source). The script takes the symbol from the Keyrune core and converts the wordmark to outlines with the font file, so the artwork has no font dependency, follows the project name, and can be rebuilt after a rename.
- **Boundary housekeeping** in the same step: the `plugins/figma` workspace skeleton; replacing the `development` export condition with one Vite does not switch on by itself in consumers' projects (the published tarballs do not contain `src/*.ts`, so today a consumer's Vite dev server would resolve to a missing file); and clearing the lint warnings Phase 2 left.

- **Docs domain: `https://mtgkit.dev`** (the user owns it). This supersedes Decision 5; the rename step sets it as the Astro `site` and it is the NSID authority (`dev.mtgkit.*`) for the lexicons below.

### Next workstream: `@mtgkit/lexicons` (research and proposal first)

The icon packages feed a larger project: a collection-management and decklist application for ATProto in which a user's collection and decklists live in their own PDS (permissioned through Spaces) and stay portable. Its first piece is a lexicons package, authored with Valibot + Valicon + Valimock, describing collection entries, decklists, and card + set metadata, published so other Magic apps in the Atmosphere can interoperate, with lossless import/export for MTG Arena and the tools people already use (Scryfall, TopDecked, ManaBox, Loopline and others).

Constraints set by the user: the lexicons that describe the primitives are agnostic to public versus private (a record schema does not know whether it lives in a public repo or a Space; Spaces are new and many of their problems are still open); the lexicons are composable, with deliberate layers of abstraction, following prior art in the lexicon community; and the scope is Magic only, not a generic abstraction for trading or collectible card games.

Lexicon NSIDs and record shapes are permanent public contracts, so this does not go straight to code. Three research reports are being written to the scratchpad folder `lexicon-research/` (the user's own prior art in Valicon, Terrarium, Discordkit, TMDBkit, Scribe and Compendium; the current state of ATProto lexicons and permissioned data; the Magic ecosystem's identifiers and interchange formats). They are synthesised into a design proposal for the user to review. Implementation as `packages/lexicons` starts only after that review, and is independent of the phases above.

### Phase 5: Release readiness (one agent, then a review pass)

- Root README in the Mirrordown/Valimock format (centred header, badges, package table by framework and family, usage per framework, local development, acknowledgements, licence), with the Travis/Codecov/Snyk/Greenkeeper badges gone and the header image pointing at its new home. A README per package. `CONTRIBUTING.md` and `LICENSE.md` updated, including the upstream SIL OFL and Wizards of the Coast notices.
- Bump files: major for the four existing packages, initial release for the new ones. `fledgling` blocks for trusted publishing.
- Full verification from a clean install, and an independent code review of the whole diff.

## What only the user can do

- `npm login` and `npx fledgling add …` to claim the new package names and configure trusted publishing; create the `publish` environment; add the `BUMPY_GH_TOKEN` secret.
- Connect the repo to Cloudflare Workers Builds (root directory `docs`), move the domain, and retire the Vercel project.
- Import the built Figma plugin into the Figma desktop app to try it, choose its Community name, and publish it from there (Figma assigns the plugin id on first publish; it then goes into `figma.manifest.ts`).
- Archive the absorbed `react-keyrune`, `react-mana`, `vue-keyrune` and `vue-mana` repositories, and deprecate the old packages on npm with a pointer to their mtgkit replacements.

The ordered, current version of this list is "What Only a Human Can Do" in `AGENTS.md`. The repository is `Saeris/mtgkit` (see "Owner decisions and the new repository" under Amendments); where earlier amendments say `mtgkit/mtgkit`, they record the plan as it stood then.

## Amendments

### Phase 1

1. **Generated output path.** Everything a core generates (icon data modules, sprite, per-icon SVGs, CSS, metadata JSON) goes under `packages/<core>/src/generated/`. The root `vite.config.ts` excludes `packages/*/src/generated/**` from both `fmt` and `lint`, and `.gitattributes` marks it `linguist-generated`. Hand-written code (the `.` entry, helpers, `renderToString`) stays outside it and imports from it. Exports for asset files (`./sprite.svg`, `./svg/*.svg`, `./css`, …) may point into `src/generated` (add it to `files`) or be copied into `dist` by the build: Phase 2's choice, but keep the generated sources in that one folder.
2. **How each kind of package builds** (each package's `build` task in its `vite.config.ts`; the root `build` task is `vp run -r build`, which orders by workspace dependencies):
   - Cores, React, Vue and `tools/icon-pipeline`: `vp pack` (entry `src/index.ts`, `dts: true`) to `dist/index.mjs` + `dist/index.d.mts`. Exports: `".": { "@mtgkit/source": "./src/index.ts", "types": "./dist/index.d.mts", "default": "./dist/index.mjs" }` plus `"./package.json"`. Add a subpath by adding a `pack.entry` key and a matching export with the same three conditions. (`@mtgkit/source` replaced `development` in the rename step; see "Rename and restructure".)
   - Svelte: `svelte-check --fail-on-warnings && svelte-package -i src -o dist`. `.svelte` files ship as source (TypeScript `<script lang="ts">` is left in place; Svelte 5 compiles it natively) with `.svelte.d.ts` beside them. Exports: `".": { "@mtgkit/source": "./src/index.ts", "types": "./dist/index.d.ts", "svelte": "./dist/index.js", "default": "./dist/index.js" }`. svelte-package also copies `src/__tests__` into `dist`; `files` excludes `*.test.*` / `*.spec.*` and the test include is `src/**`, so they are neither published nor run twice.
   - Astro: no compile step; the package ships `src` and exports `".": "./src/index.ts"`. Its `build` task is `astro check`, which type-checks the `.astro` files (`vp check` cannot read them). Verified that the docs site can import and render a component from it. `src/astro.d.ts` declares `*.astro` modules so the type-aware lint in `vp check` can follow `index.ts`'s re-exports; `astro check` resolves the real component types ahead of it.
3. **Tests.** The root `test.projects` is `["packages/*/vite.config.ts", "plugins/*/vite.config.ts", "tools/*/vite.config.ts"]` (config files rather than folders since the rename step, so a folder that is not a workspace yet is not a project); each workspace's own `vite.config.ts` `test` block configures it (`name` from its `package.json`, `include: ["src/**/*.{test,spec}.{ts,tsx}"]`, `environment: "node"`). Framework rendering already works in each: React via `react-dom/server`, Vue via `@vue/server-renderer`, Svelte via `svelte/server` (the package config loads `@sveltejs/vite-plugin-svelte`; SSR output carries `<!--…-->` hydration markers that a parity test must strip), Astro via the Container API (the package config is wrapped in Astro's `getViteConfig`, with `root` pinned to the package because Astro otherwise resolves it from the working directory and the tests silently vanish from a root run). The shared lint requires tests inside a `describe`, `it` (not `test`) within it, and lower-case titles; `vp check --fix` rewrites them.
4. **Publishing.** `scripts/npm-publish.mjs` runs `vp run -t build` (the package plus the workspace packages it depends on) instead of Mirrordown's `vp pack`, because Svelte and Astro packages do not build with `vp pack`. The `publish` job therefore has no build step of its own. No `fledgling` blocks yet (Phase 5).
5. **Dependencies installed up front.** The catalog in `.yarnrc.yml` holds every version shared by more than one workspace (React, Vue, Svelte, Astro and their tooling, TypeScript). `docs` already depends on `@mtgkit/keyrune`, `@mtgkit/mana`, `@mtgkit/astro`, `@mtgkit/beleren` and `minisearch`; both cores already have `@mtgkit/icon-pipeline` (`workspace:*`) and their pinned upstream (`keyrune` 3.19.0, `mana-font` 1.18.0) as devDependencies; the pipeline has `svgo`. Yarn's three-day age gate (`npmMinimalAgeGate` 4320) rejects versions published in the last three days, so a fresh range may need to start a little lower than the newest release.
6. **Lint scope.** The shared `lint` does not include `@saeris/configs`' `react` fragment. The React agents may compose it in with `mergeLint`, scoped by an `overrides` entry to `packages/react/**` so it does not apply to the other frameworks.

### Phase 2

1. **Geometry comes from upstream's font, not its `svg/` folder.** `fonts/keyrune.svg` (an SVG font, 446 glyphs) is what upstream actually renders and is complete; the 434 files in `svg/` are not. 12 glyphs have no file (`scd`, `sis`, `ea1`, `mul`, `fca`, `pza`, `30a` and several border/inner layers), a few files carry stray paths far outside the artboard (`cns`, `ktk`, `cm1`, `x4ea`, `bfz`), some differ from the font (`c16`, `all`, `big`, `spm`, `v10`, `ody`), and about 170 font glyphs sit 0.667/32 em lower than their file, which would misalign multi-layer icons if layers were mixed from both sources. Every SVG file is still accounted for by a test: each maps by name to a glyph an icon uses, three are mapped explicitly (`con_` → `con`, `tle` → `tle-border`'s glyph, `y26` → `Y26-Alchemy-2026`), and two are excluded with a reason (`tla-rarity`, `otc-inner`, neither drawn by upstream's CSS). The plan's "every upstream SVG yields an icon" test is this accounting test instead.
2. **Coordinates.** Glyphs keep the font's 1024-unit em with integer coordinates (2-decimal 32-unit paths made the sprite 40% larger). An icon's `viewBox` is the glyph's advance box, `0 0 {advance} 1024`, so widths and baselines match the font exactly; the few glyphs that overhang it (by at most about 2% of the em) are drawn with `overflow: visible` in the sprite and inline modes and clipped in `<img>`/CSS images. The per-icon files are 32px tall so they have a sensible intrinsic size.
3. **Paint authoring.** Every paint is a presentation attribute `env(--ss-x, var(--ss-x, fallback))`. A `<style>` inside the sprite does not reach `<use>` clones in Firefox (it does in Chromium), so the sprite has no stylesheet. A `url(#id)` paint used across `<use>` resolves against the sprite's document, so the rarity gradients live in the sprite; inline icons carry the one gradient they use in their own `<defs>` with the same id (`ss-grad-{rarity|foil}`), so one `.ss-grad` rule serves both modes.
4. **Sprite structure.** A `<symbol id="{code}">` per icon for `<use>`; a grid of `<use>`s, one cell per icon on a pitch a quarter larger than the largest icon so overhangs never bleed into a neighbour; a `<view id="{code}-view">` per cell for `<img src="sprite.svg#leg-view">` and `mask-image`. 473 KB raw, 169 KB gzipped.
5. **Layers and roles.** Upstream composes duo and border icons from `:before`/`:after`/`::marker` glyphs switched on by the `ss-duo` and `ss-border` classes. The generator replays upstream's cascade for each set in each of the four modes (plain, duo, border, both) and gives each layer a named role whose paint reads the matching custom property (`symbol`, `symbol-flat`, `symbol-unbordered`, `symbol-bordered`, `symbol-unduo(-flat)`, `symbol-duo(-flat)`, `border`, `outline`, `inner`, `highlight`). `ss-duo` and `ss-border` stay classes, as upstream has them, rather than becoming props; components pass them through `class`. Faithful to upstream even where it looks accidental: `otc`'s duo inner layer uses `soc`'s inner glyph (upstream's `duo.less`), and `clb`'s duo inner turns white for uncommon and above. Not reproduced: upstream's three-layer sets (`40k`, `dmc`, `drc`, `dsc`, `ecc`, `tla`, `tle`, `tmt`) become `display: list-item` blocks under `ss-border`, which breaks their layout; here they compose in place.
6. **CSS image mode paints once.** `icons.css` sets `mask-image` to the icon's sprite view over a `background` of `currentColor` or the rarity gradient, so duo and border icons show their base silhouette. The `@supports (link-parameters: …)` branch that would colour every layer is written but unverified (no browser available here implements linked parameters).
7. **Unknown codes** do not throw: they draw upstream's default glyph `pmtg1` (exported as `fallbackSet`), as the font does, without an `ss-{code}` class. `icons.css` does the same for an element with no known icon class.
8. **Aliases.** Codes upstream draws with the same glyph(s) share one icon: 429 codes, 392 icons, 21 alias groups. `resolveSet(code).icon` names the drawing; `./icons` re-exports aliases (`export { ssAfr as ssXdnd }`); the sprite has one symbol per icon.
9. **`family` export removed.** It existed only for the Phase 1 framework placeholders; the rename step replaced those and removed it from both cores.
10. **Package plumbing.** Per-icon files are `svg/{icon}.svg`, except `svg/con_.svg` (Windows reserves `con` as a file name, which is why upstream names its file that way too); anything that builds a file URL from a code must apply the same rule (`svgFile` in `scripts/generate.ts`). Assets are exported straight from `src/generated` (listed in `files`) rather than copied into `dist`. The package `generate` task is `vpx --conditions=@mtgkit/source scripts/generate.ts` so the pipeline is read from source without a build; the root has a `generate` task (`vp run -r generate`). The keyrune `tsconfig.json` has `rootDir: "."` and includes `scripts` (its tests import the generator), and both it and the pipeline's declare `types: ["node"]`. `svgo` is a devDependency of the core because its tests parse the sprite.
11. **Browsers.** Verified in Chromium 157 (Playwright) and Firefox 152 (headless screenshots) against upstream's font, at 1em and 96px: plain, every rarity, gradients, foil, duo, border, duo+border, three-layer sets, each size, fixed width, alias and unknown codes, in sprite, inline and CSS image modes. Box sizes and positions match the font within 0.05px. WebKit/Safari could not be tested (no WebKit build available), nor linked parameters (Firefox Nightly / Safari TP only).
12. **Open issues for Phase 5 or the user.** (a) Licence: Keyrune's glyphs are GPL-3.0 (since 3.6.1) and its fonts SIL OFL 1.1; the generated assets ship `KEYRUNE-LICENSE.md` and a notice in every file, but the package's `license` field says `MIT`, which does not describe the bundled glyphs. Mana-font's terms need the same check. (b) Resolved in the rename step: every package exported a `development` condition pointing at `./src/*.ts`, which Vite turns on in any consumer's dev server and which the tarball does not contain; it is now the private `@mtgkit/source` ("Rename and restructure"). (c) Resolved in the rename step: the `icons` entry ships without source maps; the tarball went from 756 KB to 582 KB.

#### API for framework packages

Everything below is exported from `@mtgkit/keyrune` unless marked `./icons`.

```ts
// Props. `set` (sprite mode) and `icon` (inline mode) are mutually exclusive.
interface CommonProps {
  rarity?: Rarity | RarityAlias | undefined; // "common" … "timeshifted" | "c" | "u" | "r" | "m" | "t"
  size?: Size | undefined; // "2x" | "3x" | "4x" | "5x" | "6x"
  fixed?: boolean | undefined;
  gradient?: boolean | undefined;
  foil?: boolean | undefined; // implies gradient, wins over rarity
  title?: string | undefined;
  class?: string | undefined;
}
interface SpriteProps extends CommonProps { set: SetCode | (string & {}); sprite?: string | undefined; icon?: undefined }
interface InlineProps extends CommonProps { icon: IconData; set?: undefined; sprite?: undefined }
type KeyruneProps = SpriteProps | InlineProps;

interface SvgElement {
  readonly tag: "svg" | "title" | "defs" | "linearGradient" | "stop" | "use" | "path";
  readonly attributes: Readonly<Record<string, string>>; // SVG/DOM names: class, viewBox, stop-color, aria-hidden, aria-label, role, href, d, fill, stroke, …
  readonly children: ReadonlyArray<SvgElement | string>; // strings are text (only inside <title>)
}

function iconElement(props: KeyruneProps): SvgElement; // what to render
function renderToString(props: KeyruneProps): string; // the canonical markup
const defaultSprite: "/keyrune.svg";
function resolveSet(code: string): SetInfo | undefined; // case-insensitive
function resolveRarity(rarity: string | undefined): Rarity | undefined;
const sets: readonly SetInfo[]; // { code, name, category, icon, viewBox, layers: LayerRole[] }
const categories: readonly Category[];
const rarities: readonly ["common", "uncommon", "rare", "mythic", "timeshifted"];
const sizes: readonly ["2x", "3x", "4x", "5x", "6x"];
const rarityColors, gradients, paints, version, fallbackSet;
type SetCode, Category, SetInfo, Rarity, RarityAlias, Size, IconData, IconLayer, LayerRole;

// ./icons — one constant per icon, aliases re-exported
const ssLeg: IconData; // { code: "leg", name: "Legends", viewBox: "0 0 896 1024", layers: [{ role: "symbol", d: "M…" }] }
```

Markup per mode (real `renderToString` output, path data shortened):

```html
<!-- { set: "leg", rarity: "r" } -->
<svg
  class="ss ss-leg ss-rare"
  viewBox="0 0 896 1024"
  height="1em"
  aria-hidden="true"
>
  <use href="/keyrune.svg#leg"></use>
</svg>
<!-- { set: "LEG", rarity: "m", size: "2x", fixed: true, title: "Legends" } -->
<svg
  class="ss ss-leg ss-2x ss-fw ss-mythic"
  viewBox="0 0 896 1024"
  height="1em"
  role="img"
  aria-label="Legends"
>
  <title>Legends</title>
  <use href="/keyrune.svg#leg"></use>
</svg>
<!-- { set: "xdnd", foil: true }: an alias keeps its class and uses the canonical symbol -->
<svg
  class="ss ss-xdnd ss-grad ss-foil"
  viewBox="0 0 760 1024"
  height="1em"
  aria-hidden="true"
>
  <use href="/keyrune.svg#afr"></use>
</svg>
<!-- { set: "zzz" } -->
<svg class="ss" viewBox="0 0 896 1024" height="1em" aria-hidden="true">
  <use href="/keyrune.svg#pmtg1"></use>
</svg>
<!-- { icon: ssLeg, rarity: "uncommon", gradient: true } -->
<svg
  class="ss ss-leg ss-uncommon ss-grad"
  viewBox="0 0 896 1024"
  height="1em"
  aria-hidden="true"
>
  <defs>
    <linearGradient id="ss-grad-uncommon" x1="0" y1="0.5" x2="1" y2="0.5">
      <stop offset="0" stop-color="#5a6572"></stop>
      <stop offset="0.5" stop-color="#9e9e9e"></stop>
      <stop offset="1" stop-color="#5a6572"></stop>
    </linearGradient>
  </defs>
  <path
    fill="env(--ss-fill, var(--ss-fill, currentColor))"
    stroke="env(--ss-stroke, var(--ss-stroke, none))"
    d="M760 321H652…"
  ></path>
</svg>
<!-- { icon: ss40k, rarity: "rare", class: "ss-duo" } -->
<svg
  class="ss ss-40k ss-rare ss-duo"
  viewBox="0 0 1024 1024"
  height="1em"
  aria-hidden="true"
>
  <path fill="env(--ss-outline, var(--ss-outline, none))" d="…"></path>
  <path
    fill="env(--ss-unduo, var(--ss-unduo, env(--ss-fill, var(--ss-fill, currentColor))))"
    d="…"
  ></path>
  <path fill="env(--ss-duo, var(--ss-duo, none))" d="…"></path>
  <path fill="env(--ss-highlight, var(--ss-highlight, none))" d="…"></path>
</svg>
```

CSS image mode has no component: `<i class="ss ss-leg ss-rare"></i>` with `@mtgkit/keyrune/css` and `@mtgkit/keyrune/icons.css` loaded.

Classes: `ss`, `ss-{code}`, `ss-2x`–`ss-6x`, `ss-fw`, `ss-common`, `ss-uncommon`, `ss-rare`, `ss-mythic`, `ss-timeshifted`, `ss-foil`, `ss-grad`, `ss-duo`, `ss-border`. Class order from `iconElement`: `ss ss-{code} ss-{size} ss-fw ss-{rarity} ss-grad ss-foil {class}`. Custom properties a user sets: `--ss-fill` (default `currentColor`), `--ss-stroke`, `--ss-border`, `--ss-outline`, `--ss-inner`, `--ss-highlight` (default `none`). Internal switches: `--ss-unduo`, `--ss-duo`, `--ss-duo-stroke`, `--ss-unbordered`, `--ss-bordered`, and `--ss-w` (CSS image aspect ratio).

Sprite URL: the component resolves `sprite` prop → framework provider/config → `defaultSprite` (`/keyrune.svg`) and passes the result to `iconElement` as `sprite`. `<use>` needs the sprite same-origin.

Rendering rules for components: render `iconElement(props)` recursively, attribute names and values unchanged (React needs its own names: `class` → `className`, `stop-color` → `stopColor`; `viewBox`, `href`, `aria-*`, `role`, `x1`… are the same), text children as text, extra attributes passed through to the root `<svg>`. Do not add ids, keys that reach the DOM, or wrapper elements; nothing in the output is random, so SSR and hydration agree.

Parity test recipe: for each props set above (plus `{ set: "leg", sprite: "/assets/keyrune.svg", class: "card-set" }`), server-render the component and compare with `renderToString(props)` after normalising both: strip Svelte/Vue hydration comments (`<!--…-->`), expand self-closing tags to explicit closing tags (or parse both with an XML parser), and sort each element's attributes. React, Vue, Svelte and Astro should then match byte for byte.

### Boundary work: font, logo, Figma skeleton

1. **`@mtgkit/beleren` layout.** Fontsource's layout at the package root: `index.css`, `700.css`, `small-caps.css`, `small-caps-700.css`, `small-caps-700-italic.css`, `files/{id}-latin-700-{style}.woff2|woff`, `metadata.json`, `unicode.json`, `index.d.css.ts`; exports mirror Fontsource's (`.`, `./*`, `./*.css`, `./files/*`, the JSON files, `./LICENSE.md`). Two CSS families, as the fonts' own name tables group them: `Beleren` (the default import) and `Beleren Small Caps` (upright and italic), with the second family's entry points prefixed `small-caps`; the CSS families drop the `2016` the fonts carry in their names. Every name, weight, style and `unicode-range` is read from the fonts by `packages/beleren/scripts/generate.ts`; one file per face, nothing subset. `metadata.json` and `unicode.json` are keyed by family id because the package holds two families. No `scss/` and no subset-only stylesheets.
2. **Generated output is committed** (as the cores do) but sits at the package root rather than in `src/generated`, because Fontsource users address it by path (CDN, `<link>`, copied `files/`). The root `fmt` ignores `packages/beleren/*.css` and its two JSON files, and `.gitattributes` marks them and `files/**` `linguist-generated`. The package's `build` task runs the same deterministic generator, so `scripts/npm-publish.mjs` (`vp run -t build`) works for it; `vp test` fails while the output is stale. Its `license` is `SEE LICENSE IN LICENSE.md`: the fonts are Wizards of the Coast's (notice carried over from `@saeris/typeface-beleren-bold`), only the CSS, metadata and scripts are MIT. Sources are the three TTFs from `@saeris/typeface-beleren-bold` 1.0.1 (version 1.200), in `packages/beleren/fonts`; the older 1.000 files that sat in `docs/public/fonts` are gone, and `docs` imports `@mtgkit/beleren` instead.
3. **Logo.** `scripts/generate-logo.ts` (root task `vp run logo`) writes `docs/public/logo-light.svg` and `logo-dark.svg`: transparent lockups as Discordkit's are, `ssLeg` from the Keyrune core beside the wordmark `MTGKit` outlined from Beleren Bold, slate `#284558` on light and off-white `#e8ebef` on dark (the original banner's two colours), no drop shadow. `docs/public/header.png` is removed; the root README header is a `<picture>` pointing at `mtgkit/mtgkit` raw URLs. The root `package.json` gained `@mtgkit/keyrune` (`workspace:*`) and `fontkit` as devDependencies for it, and in the rename step `@mtgkit/icon-pipeline`, whose `pathBounds` replaced the script's own bounds helper (the output did not change).
4. **Figma skeleton.** `plugins/*` is a workspace glob and a root test project. `plugins/figma` is the template's sample plugin with only its identity renamed; its `vite.config.ts` drops the template's `lint`/`fmt` blocks and `lint` task (the root runs them), and the root `tsconfig.json` now excludes `plugins` (as it does `docs`) so the plugin's per-thread `tsconfig.json` files, which extend the root one, are what type-check `src/main` and `src/ui`. Already installed: both cores, `minisearch` (now a catalog entry shared with `docs`), `@tanstack/react-virtual`. Bumpy ignores `@mtgkit/figma`; `.github/workflows/figma-release.yml` releases `plugin.zip` on `figma-v*` tags. The template's `figma-plugin-*` skills are in `.claude/skills`, with a note that their paths are relative to `plugins/figma`.

### Phase 3: `@mtgkit/mana`

1. **Sources.** Geometry comes from upstream's SVG font (`fonts/mana.svg`, 1024-unit em, integer coordinates), as for Keyrune; layout and colours come from upstream's compiled stylesheet (`css/mana.css`), names and categories from `docs/icons.html`. All 308 files in `svg/` map by name to a glyph an icon uses (the font has 145 more glyphs without a file); none is excluded. The pipeline needed one change: `readSvgFont` skips glyphs whose `unicode` is more than one character (Mana has 57 IcoMoon ligatures such as `{w}`, another way to reach a glyph the font also maps to a code point) and accepts literal single characters (`unicode="3"`). `identifier` keeps a `_` between two digits so `1-2` (`ms1_2`) and `12` (`ms12`) stay apart. Keyrune's generated output is byte-identical after both (regenerated, no diff); both have pipeline tests.
2. **Layout replay.** `scripts/upstream.ts` reads the stylesheet's rules and resolves the cascade (importance, specificity, order) for any class combination; `scripts/layout.ts` lays out the element and its `::before`/`::after` glyphs as the browser does (line height and half-leading, `text-align: center`, absolute `top`/`left`, margins, padding, `transform: scale()` about the box centre, `font-size` and `!important`). The generator throws on anything it cannot model, so an upstream change cannot silently mis-render. Small `rem` translate nudges on Phyrexian costs (at most half a pixel) are dropped.
3. **Layers and aliases.** Each symbol's plain and `ms-duo` layouts give its layers and roles (`symbol`, `symbol-unduo`, `symbol-duo`, `inner`, `overlay`). Codes share an icon only when drawn the same and styled the same by every rule naming them, so an alias renders exactly like its canonical code in every mode: 560 codes, 484 icons, 76 aliases in 74 groups. This covers `_aliases.scss` except the five school watermarks, which upstream's compiled CSS does not give the duo layers (`watermark-lorehold` is not `school-lorehold` under `ms-duo`).
4. **Composition at render time.** The sprite holds one symbol per plain drawing; costs, halves, fixed widths, shadows and loyalty numbers are composed by `iconElement` from metadata (`symbols[].cost`, `symbols[].loyalty`, `boxes`, `numerals`). A cost is a path for the circle (`cost` paint, or `split-bottom` under a `split-top` half for hybrid costs, the edge at 45° through the box centre as upstream's hard-stop gradient), two `shadow` paths with `ms-shadow`, then the glyph: the whole drawing moved or scaled (`<use x y width height>` in sprite mode, `<g transform>` inline), or, where upstream lays a cost out glyph by glyph (split, split Phyrexian, snow), each glyph on its own with the presentation attributes upstream sets on it (`color`, the snow halo's `stroke`). A half wraps the drawing in a nested `<svg>` that clips to the half box, as upstream's `overflow: hidden`; the margin stays CSS (`.ms-half { margin-left: 0.675em }`).
5. **Loyalty numbers.** Upstream writes them with `::after` text in a `font-family` it quotes as one name (`"MPlantin, Garamond, …"`), so no browser finds MPlantin and Chromium on Windows draws them in Times New Roman. Here they are Mana's own numeral glyphs (`\e605`–`\e60e`, Plantin-style figures; the generator checks their proportions against MPlantin's within 3%) set on MPlantin's advance widths and vertical metrics, with `+` and `-` as plain bars at MPlantin's bar positions, all read at build time from upstream's `fonts/mplantin.svg`; no MPlantin outline is shipped or needed at run time. Against the Times New Roman upstream actually shows, the placement matches by eye in Chromium; the figures are Plantin shapes rather than Times shapes. Upstream's `ms-loyalty-up ms-loyalty-11` content typo (`+10`) is corrected to `+11`.
6. **CSS image mode** keeps upstream's box on the element (circle, split gradient, shadow, half cut, `ms-dfc` ring, `ms-ci` backgrounds are plain CSS) and draws glyphs in `::before`/`::after` as masks of sprite views, so costs, splits, Phyrexian, half and sizes match. Degraded: duo layers, the snow halo and `ms-loyalty-outline` render as one-colour silhouettes (`ms-loyalty-outline` turns the whole symbol `#111`, hiding its number); loyalty numbers are text in MPlantin if the page provides it, otherwise a serif; `ms-100 ms-fw` shrinks to fit instead of overflowing.
7. **Faithful where upstream looks accidental.** `ms-half` on a split cost keeps the split's 1.3em width (its rule is more specific) and moves only `::before`, so the first glyph is cut and the second stays whole. The level symbol's arrow sits where upstream's absolute `::after` puts it. `ms-cost ms-2x` is 1.75em, not 1.75 × 0.95em, because the size rule comes later. A fixed-width cost is a 1em-wide vertical pill.
8. **Known shortfalls.** The snow halo's 2px `-webkit-text-stroke` is converted at the default 16px size (×0.95) and then scales with the icon, so at 4x and above the halo is visibly thicker than upstream's constant 2px. A half box clips to a rectangle; upstream also rounds the right corners of the clip (only visible on glyphs wider than the circle). With `fixed` and a split cost, the glyphs move with the centred box, while upstream's absolute glyphs stay put. `ms-half` together with `ms-fw` uses the half width (upstream lets `ms-fw` win). Not supported: `ms-defense-{n}` and `ms-saga-{n}` numbers (classes pass through, numbers are not drawn), `defense-print`'s list marker, upstream's `ms-split` helper class, `span.ms-half > .ms-cost` nesting.
9. **Browsers.** Chromium (Playwright) against upstream's font at 32px and up to 144px, sprite, inline and CSS image modes: every single-colour cost, generic and special costs (`x`, `15`, `s`, `s-mtga`, `e`, tap, untap, `tap-alt`, `1-2`, infinity, chaos, `100`), eight split costs, Phyrexian and split Phyrexian costs, shadows, half costs, loyalty up/down/zero/start with one- and two-digit numbers, `ms-loyalty-outline`, `ms-dfc`, duo and `ms-duo-color` (multicolour, schools), `ms-grad`, `ms-mechanic`, level, colour indicators, each size, fixed width, aliases and unknown codes. Sprite and inline match the font apart from the shortfalls above. Firefox and WebKit were not run for Mana.
10. **Licence.** Upstream's README: symbol images copyright Wizards of the Coast; the Mana font SIL OFL 1.1; the CSS, Less and Sass MIT. The generated glyph outlines derive from the OFL font, the layout and colours from the MIT stylesheet. `MANA-LICENSE.md` ships with the assets and every file carries a notice. The package `license` field says `MIT`, which describes the code but not the OFL-derived outlines; upstream ships no OFL text or font copyright line beyond the font's metadata, so the OFL notice requirement may need the full OFL text added (Phase 5). MPlantin (also in upstream's `fonts/`) carries no licence at all; only its metrics are read at build time.
11. **Package plumbing** mirrors Keyrune: `generate` task (`vpx --conditions=@mtgkit/source scripts/generate.ts`), assets exported from `src/generated`, `tsconfig.json` with `rootDir: "."`, `svgo` devDependency (the `family` export the Phase 1 placeholders used was removed in the rename step). Sprite 665 KB raw, 230 KB gzipped; `./icons` 620 KB built; `.` 134 KB built (17 KB gzipped, symbol metadata plus loyalty numerals); `mana.css` 20 KB, `icons.css` 61 KB; tarball 1.0 MB (3.4 MB unpacked, 500 files) before the rename step dropped the `icons` entry's source maps, 800 KB (2.7 MB unpacked, 497 files) after.

#### API for framework packages

Everything below is exported from `@mtgkit/mana` unless marked `./icons`.

```ts
// Props. `symbol` (sprite mode) and `icon` (inline mode) are mutually exclusive.
interface CommonProps {
  size?: Size | undefined; // "2x" | "3x" | "4x" | "5x" | "6x"
  fixed?: boolean | undefined;
  cost?: boolean | undefined;
  shadow?: boolean | undefined; // implies cost
  half?: boolean | undefined;
  loyalty?: number | undefined; // integer 0–20; anything else is ignored (no class, no number)
  title?: string | undefined;
  class?: string | undefined;
}
interface SpriteProps extends CommonProps { symbol: SymbolCode | (string & {}); sprite?: string | undefined; icon?: undefined }
interface InlineProps extends CommonProps { icon: IconData; symbol?: undefined; sprite?: undefined }
type ManaProps = SpriteProps | InlineProps;

interface SvgElement {
  readonly tag: "svg" | "title" | "defs" | "linearGradient" | "stop" | "g" | "use" | "path";
  readonly attributes: Readonly<Record<string, string>>; // SVG/DOM names: class, viewBox, width, height, x, y, href, d, fill, stroke, stroke-width, color, transform, stop-color, role, aria-*
  readonly children: ReadonlyArray<SvgElement | string>; // strings are text (only inside <title>)
}

function iconElement(props: ManaProps): SvgElement; // what to render
function renderToString(props: ManaProps): string; // the canonical markup
const defaultSprite: "/mana.svg";
function resolveSymbol(code: string): SymbolInfo | undefined; // case-insensitive
const symbols: readonly SymbolInfo[]; // { code, name, category, icon, viewBox, layers: LayerRole[], width?, cost?: CostLayout, loyalty?: LoyaltyLayout }
const categories: readonly Category[];
const sizes: readonly ["2x", "3x", "4x", "5x", "6x"];
const loyaltyRange: { min: 0; max: 20 };
const boxes, numerals, gradients, paints, version;
type SymbolCode, Category, SymbolInfo, CostLayout, LoyaltyLayout, Part, Size, IconData, IconLayer, LayerRole, Role, ManaProps, SpriteProps, InlineProps, SvgElement;

// ./icons — one constant per icon, aliases re-exported
const msW: IconData; // { code: "w", name: "White", viewBox: "0 0 1024 1024", layers: [{ role: "symbol", d: "M…" }] }
```

Markup per mode and behaviour (real `renderToString` output, path data shortened; these strings are exact, so they are not reformatted):

```text
<!-- { symbol: "w" } -->
<svg class="ms ms-w" viewBox="0 0 1024 1024" height="1em" aria-hidden="true"><use href="/mana.svg#w"></use></svg>
<!-- { symbol: "W", size: "2x", fixed: true, title: "{W}" } -->
<svg class="ms ms-w ms-2x ms-fw" viewBox="0 0 1024 1024" height="1em" role="img" aria-label="{W}"><title>{W}</title><use href="/mana.svg#w"></use></svg>
<!-- { symbol: "r", cost: true } -->
<svg class="ms ms-r ms-cost" viewBox="0 0 1331.2 1331.2" height="1.3em" aria-hidden="true"><path fill="env(--ms-cost, var(--ms-cost, #beb9b2))" d="M665.6 0A6…"></path><use href="/mana.svg#r" x="153.6" y="179.2" width="1024" height="1024"></use></svg>
<!-- { symbol: "wu", cost: true } (split) -->
<svg class="ms ms-wu ms-cost" viewBox="0 0 1331.2 1331.2" height="1.3em" aria-hidden="true"><path fill="env(--ms-split-bottom, var(--ms-split-bottom, #bcdaf7))" d="M665.6 0A6…"></path><path fill="env(--ms-split-top, var(--ms-split-top, #d0c6bb))" d="M194.95 11…"></path><use href="/mana.svg#w" x="157.7" y="195.58" width="563.2" height="563.2"></use><use href="/mana.svg#u" x="563.2" y="691.2" width="563.2" height="563.2"></use></svg>
<!-- { symbol: "wp", cost: true } (Phyrexian) -->
<svg class="ms ms-wp ms-cost" viewBox="0 0 1331.2 1331.2" height="1.3em" aria-hidden="true"><path fill="env(--ms-cost, var(--ms-cost, #beb9b2))" d="M665.6 0A6…"></path><use href="/mana.svg#wp" x="51.2" y="76.8" width="1228.8" height="1228.8"></use></svg>
<!-- { symbol: "s", cost: true } (snow) -->
<svg class="ms ms-s ms-cost" viewBox="0 0 1331.2 1331.2" height="1.3em" aria-hidden="true"><path fill="env(--ms-cost, var(--ms-cost, #beb9b2))" d="M665.6 0A6…"></path><use href="/mana.svg#s" x="230.4" y="279.68" width="870.4" height="870.4" color="#fff" stroke="#fff" stroke-width="158.51"></use><use href="/mana.svg#s" x="87.04" y="128" width="1126.4" height="1126.4" color="#333"></use></svg>
<!-- { symbol: "r", shadow: true } -->
<svg class="ms ms-r ms-cost ms-shadow" viewBox="0 0 1331.2 1331.2" height="1.3em" aria-hidden="true"><path fill="env(--ms-shadow, var(--ms-shadow, #111))" d="M604.16 71…"></path><path fill="env(--ms-shadow, var(--ms-shadow, #111))" d="M665.6 61.…"></path><path fill="env(--ms-cost, var(--ms-cost, #beb9b2))" d="M665.6 0A6…"></path><use href="/mana.svg#r" x="153.6" y="179.2" width="1024" height="1024"></use></svg>
<!-- { symbol: "w", cost: true, half: true } -->
<svg class="ms ms-w ms-cost ms-half" viewBox="0 0 691.2 1331.2" height="1.3em" aria-hidden="true"><path fill="env(--ms-cost, var(--ms-cost, #beb9b2))" d="M0 0L25.6 …"></path><svg width="691.2" height="1331.2"><use href="/mana.svg#w" x="-499.2" y="179.2" width="1024" height="1024"></use></svg></svg>
<!-- { symbol: "w", cost: true, fixed: true } -->
<svg class="ms ms-w ms-cost ms-fw" viewBox="0 0 1024 1331.2" height="1.3em" aria-hidden="true"><path fill="env(--ms-cost, var(--ms-cost, #beb9b2))" d="M512 0A512…"></path><use href="/mana.svg#w" x="0" y="179.2" width="1024" height="1024"></use></svg>
<!-- { symbol: "loyalty-up", loyalty: 12 } -->
<svg class="ms ms-loyalty-up ms-loyalty-12" viewBox="0 0 1024 1024" height="1em" aria-hidden="true"><use href="/mana.svg#loyalty-up"></use><path fill="env(--ms-number, var(--ms-number, #fff))" stroke="none" transform="matrix(0.512 0 0 0.512 58.62 740.1)" d="M67 -355H5…"></path><path fill="env(--ms-number, var(--ms-number, #fff))" stroke="none" transform="matrix(0.512 0 0 0.512 400.13 740.1)" d="M326-664v5…"></path><path fill="env(--ms-number, var(--ms-number, #fff))" stroke="none" transform="matrix(0.512 0 0 0.512 682.75 740.1)" d="M504-164 4…"></path></svg>
<!-- { symbol: "loyalty-zero", loyalty: 0 } -->
<svg class="ms ms-loyalty-zero ms-loyalty-0" viewBox="0 0 1024 1024" height="1em" aria-hidden="true"><use href="/mana.svg#loyalty-zero"></use><path fill="env(--ms-number, var(--ms-number, #fff))" stroke="none" transform="matrix(0.512 0 0 0.512 370.69 701.7)" d="M48-305q0-…"></path></svg>
<!-- { symbol: "dfc-day", class: "ms-dfc" } -->
<svg class="ms ms-dfc-day ms-dfc" viewBox="0 0 1024 1024" height="1em" aria-hidden="true"><use href="/mana.svg#dfc-day"></use></svg>
<!-- { symbol: "school-witherbloom", class: "ms-duo ms-duo-color" } -->
<svg class="ms ms-school-witherbloom ms-duo ms-duo-color" viewBox="0 0 939 1024" height="1em" aria-hidden="true"><use href="/mana.svg#school-witherbloom"></use></svg>
<!-- { symbol: "energy" } (alias) -->
<svg class="ms ms-energy" viewBox="0 0 872 1024" height="1em" aria-hidden="true"><use href="/mana.svg#e"></use></svg>
<!-- { symbol: "zzz" } (unknown) -->
<svg class="ms" viewBox="0 0 0 1024" width="0" height="1em" aria-hidden="true"></svg>
<!-- { symbol: "zzz", cost: true } -->
<svg class="ms ms-cost" viewBox="0 0 1331.2 1331.2" height="1.3em" aria-hidden="true"><path fill="env(--ms-cost, var(--ms-cost, #beb9b2))" d="M665.6 0A6…"></path></svg>
<!-- { icon: msWu, cost: true } -->
<svg class="ms ms-wu ms-cost" viewBox="0 0 1331.2 1331.2" height="1.3em" aria-hidden="true"><path fill="env(--ms-split-bottom, var(--ms-split-bottom, #bcdaf7))" d="M665.6 0A6…"></path><path fill="env(--ms-split-top, var(--ms-split-top, #d0c6bb))" d="M194.95 11…"></path><g transform="matrix(0.55 0 0 0.55 157.7 195.58)"><path fill="env(--ms-fill, var(--ms-fill, currentColor))" d="M1021 609q…"></path></g><g transform="matrix(0.55 0 0 0.55 0 691.2)"><path fill="env(--ms-unduo, var(--ms-unduo, env(--ms-fill, var(--ms-fill, currentColor))))" d="M1764 952q…"></path></g></svg>
<!-- { icon: msMulticolor, class: "ms-duo ms-duo-color ms-grad" } -->
<svg class="ms ms-multicolor ms-duo ms-duo-color ms-grad" viewBox="0 0 880 1024" height="1em" aria-hidden="true"><defs><linearGradient id="ms-grad-multicolor" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#cca54f"></stop><stop offset="0.5" stop-color="#e0d3bb"></stop><stop offset="1" stop-color="#cca54f"></stop></linearGradient></defs><path fill="env(--ms-fill, var(--ms-fill, currentColor))" d="M439 195c1…"></path><path fill="env(--ms-inner, var(--ms-inner, none))" d="M440 93c24…"></path></svg>
<!-- { icon: msLoyaltyUp, loyalty: 3 } -->
<svg class="ms ms-loyalty-up ms-loyalty-3" viewBox="0 0 1024 1024" height="1em" aria-hidden="true"><path fill="env(--ms-fill, var(--ms-fill, currentColor))" d="M1024 842C…"></path><path fill="env(--ms-number, var(--ms-number, #fff))" stroke="none" transform="matrix(0.512 0 0 0.512 199.94 740.1)" d="M67 -355H5…"></path><path fill="env(--ms-number, var(--ms-number, #fff))" stroke="none" transform="matrix(0.512 0 0 0.512 541.44 740.1)" d="M177 -304l…"></path></svg>
```

CSS image mode has no component: `<i class="ms ms-w ms-cost"></i>` with `@mtgkit/mana/css` and `@mtgkit/mana/icons.css` loaded.

Classes: `ms`, `ms-{code}`, `ms-2x`–`ms-6x`, `ms-fw`, `ms-cost`, `ms-shadow`, `ms-half`, `ms-loyalty-0`–`ms-loyalty-20`, and through `class`: `ms-loyalty-outline`, `ms-duo`, `ms-duo-color`, `ms-grad`, `ms-mechanic`, `ms-dfc`, `ms-ci` with `ms-ci-{colours}` (`ms-ci-wu`, `ms-ci-esper`, …; also the `ms-ci-1`…`ms-ci-5` symbols). Class order from `iconElement`: `ms ms-{code} ms-{size} ms-cost ms-shadow ms-half ms-fw ms-loyalty-{n} {class}`. Custom properties a user sets: `--ms-fill` (default `currentColor`), `--ms-inner` (`none`; `#000` under `ms-duo`), `--ms-overlay` (`rgba(0, 0, 0, 0.25)`), `--ms-cost` (`#beb9b2`; `mana.css` sets it per symbol), `--ms-split-top` (`#d0c6bb`), `--ms-split-bottom` (`#bcdaf7`), `--ms-shadow` (`#111`), `--ms-number` (`#fff`), and upstream's palette `--ms-mana-w`, `-u`, `-b`, `-r`, `-g`, `-c` that `mana.css` feeds into the split properties. Internal switches: `--ms-unduo`, `--ms-duo`, and in CSS image mode `--ms-w` (aspect ratio) and `--ms-image` (sprite view).

Differences from Keyrune's API, all of them:

- Props: `symbol` replaces `set`; `cost`, `shadow`, `half` (booleans) and `loyalty` (a number) replace `rarity`, `gradient` and `foil`. `size`, `fixed`, `title`, `class`, `sprite`, `icon` are the same. There is no `resolveRarity`, `rarities`, `rarityColors` or `fallbackSet`; there are `resolveSymbol` (for `resolveSet`), `symbols` (for `sets`), `boxes`, `numerals`, `loyaltyRange`. Props type `ManaProps` (for `KeyruneProps`); default sprite `/mana.svg`.
- `SvgElement.tag` adds `"g"`, and an `svg` can be a child of the root `svg` (the half clip). Attributes now include `width`, `height`, `x`, `y` (on `use` and the nested `svg`), `transform`, `color`, `stroke`, `stroke-width`.
- The root `height` is not always `1em`: `1.3em` for costs. The viewBox is the symbol's box, often not the icon's (`0 0 1331.2 1331.2` for a cost), and coordinates are decimals.
- Unknown codes draw nothing: no `<use>`, root `viewBox="0 0 0 1024"` with `width="0"` (a zero-width viewBox has no aspect ratio). With `cost` the circle is still drawn. Keyrune draws a fallback glyph instead.
- Inline mode looks the symbol's layout up by `icon.code`, so an imported icon gets its cost, loyalty and box behaviour; `<defs>` appear only when `class` contains `ms-mechanic` or `ms-grad`.

What framework components must do differently from their Keyrune component: take the Mana props above (pass `loyalty` as a number, not a string, and keep it out of the root attributes); render the extra tags and attributes (React: `stroke-width` → `strokeWidth`, `stop-color` → `stopColor`; `transform`, `color`, `x`, `y`, `width`, `height` keep their names) and a nested `svg` child as an ordinary element; resolve `sprite` prop → provider/config → `defaultSprite` (`/mana.svg`) as for Keyrune. Everything else (recursive render, no ids or wrappers, extra attributes on the root, `aria-*` from `title`) is as Keyrune's rules.

Parity test recipe: as Keyrune's, for every props set in the markup listing above plus `{ symbol: "w", sprite: "/assets/mana.svg", class: "card-cost", cost: true, size: "3x" }`.

### Rename and restructure

Done between Phase 3's Mana core and the parallel framework, docs and Figma work, so those agents start from a settled tree.

1. **Workspaces.** Everything is named for mtgkit; repository fields point at `git+https://github.com/mtgkit/mtgkit.git` with a `directory`, homepages at `https://github.com/mtgkit/mtgkit/tree/main/<dir>#readme`, workflow guards at `mtgkit/mtgkit`, and the Astro `site` is `https://mtgkit.dev` (`wrangler.jsonc` name `mtgkit`).

   | Folder                | Package                 | Version | Published |
   | --------------------- | ----------------------- | ------- | --------- |
   | `.`                   | `mtgkit`                | none    | private   |
   | `packages/keyrune`    | `@mtgkit/keyrune`       | 0.0.0   | yes       |
   | `packages/mana`       | `@mtgkit/mana`          | 0.0.0   | yes       |
   | `packages/react`      | `@mtgkit/react`         | 0.0.0   | yes       |
   | `packages/vue`        | `@mtgkit/vue`           | 0.0.0   | yes       |
   | `packages/svelte`     | `@mtgkit/svelte`        | 0.0.0   | yes       |
   | `packages/astro`      | `@mtgkit/astro`         | 0.0.0   | yes       |
   | `packages/beleren`    | `@mtgkit/beleren`       | 0.0.0   | yes       |
   | `tools/icon-pipeline` | `@mtgkit/icon-pipeline` | 0.0.0   | private   |
   | `docs`                | `@mtgkit/docs`          | 0.0.0   | private   |
   | `plugins/figma`       | `@mtgkit/figma`         | 0.0.0   | private   |

   The cores' `version` exports (Keyrune 3.19.0, Mana 1.18.0) are the upstream versions they were generated from, not their package versions. Bumpy ignores `@mtgkit/docs`, `@mtgkit/icon-pipeline` and `@mtgkit/figma`. `packages/lexicons` holds only a proposal and no `package.json`; the root `test.projects` matches `*/vite.config.ts` files rather than folders and the root `fmt` ignores `packages/lexicons/**`, so it stays outside the workspace, the tests and the formatter until it becomes a package.

2. **The eight framework placeholders became four.** `packages/{react,vue,svelte,astro}` (`git mv` from the `-keyrune` folder, the `-mana` folder removed). Each keeps its build, test and packaging setup and its framework peer range (React `>=18`, Vue `^3.4`, Svelte `^5`, Astro `>=5`), depends on both cores as `workspace:^`, and contains one `Placeholder` component that renders `renderToString({ set: "leg" })` from the Keyrune core followed by `renderToString({ symbol: "w" })` from the Mana core inside a `<span>` as raw HTML, plus one SSR test asserting that markup. The placeholders exist only to prove the packages build, resolve both cores and render on the server; the framework agents replace them. The cores' `family` export, used only by the old placeholders, is gone.

3. **`@mtgkit/source` replaces `development`.** Every workspace package's exports start with `"@mtgkit/source": "./src/index.ts"` (key order matters: a condition is chosen by its position in the exports object, not in the resolver's list). Vite switches `development` on in every consumer's dev server, and the tarballs carry none of the `.ts` files it points at (the cores ship only the svg, css, metadata and licence under `src/generated`), so a consumer's dev server failed to resolve the packages; a scoped name no tool enables by itself fixes that, and the condition is published unchanged because nothing outside this repository asks for it. Opting in, everywhere the repository needs source:
   - TypeScript: `customConditions: ["@mtgkit/source"]` in the root `tsconfig.json` (inherited by the packages and the Figma plugin's thread configs) and in `docs/tsconfig.json`.
   - Vite, Vitest and Astro: `plugins: [resolveSource()]` from `scripts/source-condition.ts`. It adds the condition to every environment through `configEnvironment` (client, SSR, and Astro's `prerender`), keeping Vite's default conditions where the environment sets none. Wired into every package's `vite.config.ts`, `tools/icon-pipeline`, both Figma build modes, Svelte's (after `svelte()`), the Astro package's `getViteConfig` and `docs/astro.config.ts`.
   - Scripts run by Node: `vpx --conditions=@mtgkit/source …` (both cores' `generate` and the root `logo` task).
   - Astro sites in dev: `vite.ssr.noExternal: [/^@mtgkit\//]` in `docs/astro.config.ts`, because Astro hands the dependencies of component packages to Node, which loads them from `dist`.
     With every `dist` deleted, `vp test`, the docs build and the docs dev server all run from source. A throwaway Vite app with the packed `@mtgkit/keyrune`, `@mtgkit/mana` and `@mtgkit/react` tarballs runs its dev server and builds; the old `development` tarball fails the same dev server.

4. **Sizes.** The cores' `icons` entry is a second `pack` config with no source maps (Rolldown takes `sourceMap` from the tsconfig whatever `sourcemap` says, so that build reads no tsconfig). Keyrune's tarball went from 756 KB to 582 KB, Mana's from 1.0 MB to 800 KB.

5. **Lint.** `vp check` reports no warnings (92 before), fixed in code rather than with overrides or disable comments: named capture groups, explicit return types, type guards in place of assertions (`isMode`, `isManifest`, `isPseudo`), `Object.entries` in place of keyed casts. SVGO's `makeArcs` is turned off with a negative threshold and tolerance (its types do not allow `null`). Generated output is unchanged byte for byte.

Notes for the framework, docs and Figma agents:

- Any new `vite.config.ts` in the workspace needs `plugins: [resolveSource()]`, or its tests and builds read the cores' `dist`. Keep `resolveSource()` in the Figma UI mode's plugin list when adding plugins there.
- Exports for new subpaths take the same first key, `"@mtgkit/source"`.
- The React lint override, if added, is scoped to `packages/react/**`.
- The framework packages depend on the cores as `workspace:^`, which packs as a caret range on the core's version at pack time. Today that is `^0.0.0`, which matches only `0.0.0`, so the cores' first release and the framework packages' must go out together; check how Bumpy handles that before the first release.
- `family` is gone from both cores; nothing should import it.
- CI builds every package before `vp check`: the type-aware linter resolves workspace packages through their built `types` export, not the `@mtgkit/source` condition, and an unbuilt package's types silently become `any`. Do the same locally before trusting a clean `vp check`.

### `@mtgkit/vue`

1. **API.** `Keyrune`, `Mana` (components), `mtgkit` (plugin: `app.use(mtgkit, { sprites?: { keyrune?, mana? } })` registers both globally and provides the URLs), `provideSprites(sprites)` (a subtree; merges over what is provided above), `spritesKey` (`InjectionKey<Sprites>`), and the types `KeyruneProps`, `ManaProps`, `Sprites`, `MtgkitOptions`. Each component is also a plugin that registers only itself (`app.use(Keyrune)`, v1's style), through an `install` added with `Object.assign`. Sprite URL: `sprite` prop, then the nearest `provideSprites`, then the plugin's `sprites`, then the core's default.
2. **Components.** `defineComponent((props, { attrs }) => …, { props, inheritAttrs: false })`, rendering `iconElement(…)` with `h()`, no `innerHTML`. `inheritAttrs` is off because Mana's core reads `class` (`ms-grad`, `ms-mechanic` add inline `<defs>`), so the fallthrough `class` (any of Vue's forms, through `normalizeClass`) goes to the core, and the other attributes are spread onto the root after the core's, so they override it as fallthrough would. Booleans are declared `Boolean` so bare attributes mean `true`; `loyalty` is `Number` (Vue's dev warning for `loyalty="3"`); `set`/`symbol`/`icon`/`sprite`/`rarity`/`size` are declared `null` (no run-time check) because the props type is the core's union and Vue's `ComponentObjectPropsOptions` distributes over it, so `String` for `set` fails the inline member. SSR output is byte-identical to the core's except Vue writes `'` as `&#39;`; the parity tests normalise as the recipe says.
3. **Types.** The props type is each member of the core's union without `class`, intersected with Vue's `SVGAttributes` (minus the core's keys, `innerHTML` and `textContent`), so sprite and inline modes exclude each other and TSX and strict templates accept `id`, `style`, `aria-*`, listeners. A `GlobalComponents` augmentation types the globally registered components. Template typing is tested with `.vue` fixtures checked by `vue-tsc` (strict templates, `@vue-expect-error`), which is why the package now has `vue-tsc` and `typescript` as devDependencies and its `build` task is `vue-tsc --noEmit && vp pack` (as Svelte's runs `svelte-check`). Under strict templates Vue's tools read `data-*` on a component as a prop; consumers allow it with `vueCompilerOptions.dataAttributes: ["data-*"]` (README). The package `tsconfig.json` sets `jsx: "react-jsx"`, `jsxImportSource: "vue"` for the TSX test; Vue's own TSX setup is `preserve` plus `@vitejs/plugin-vue-jsx`, because with `react-jsx` an intrinsic element with children does not type-check.
4. **Tree-shaking.** `vp pack` emits one module, so an unused component is dropped only statement by statement: both `Object.assign(…)` and `defineComponent(…)` carry `/* @__PURE__ */`, because a bundler with Vue external cannot see Vue's own `#__NO_SIDE_EFFECTS__`. Without the inner annotation a Keyrune-only bundle of the built package contained all of Mana. The test packs the package (`vite-plus/pack`, the `pack` block without declarations) into a temporary folder and bundles from that.
5. **Not done.** No UMD/global build (v1 had one; the README says so). No client-side mount, hydration or reactivity test (SSR, types and bundles only, as briefed). Nuxt is documented but not run.

### `@mtgkit/astro`

1. **Rendering.** `Keyrune.astro` and `Mana.astro` render the root `<svg>` as an Astro element with the core's attributes (`iconElement(props).attributes`) merged with the caller's (`{ ...core, ...caller }`, one spread, so a passed `height` or `aria-hidden` replaces the core's instead of being written twice), `class:list={[coreClass, callerClassList]}`, and `set:html` set to the children of `renderToString(props)` (everything between the root tag and `</svg>`; the cores escape `>` in attribute values, so the first `>` ends the root tag). Chosen over a recursive element render because the children are then the core's markup byte for byte, and over emitting `renderToString` whole because only an Astro element takes extra attributes and `class:list`. `class` goes to the core as its `class` prop, so the class order is the core's with `class:list` appended. Astro passes `class:list` on a component through as a prop named `class:list`, which the component merges itself.
2. **Types.** `KeyruneProps` / `ManaProps` = the core's props `&` `Omit<HTMLAttributes<"svg">, keys of every member of the core's union>`; the core's meaning wins where a name is both (`class`, `title`). `src/__tests__/fixtures/Types.astro` exercises every prop and carries `@ts-expect-error` cases (code and icon together, a bad rarity, `loyalty` as a string, an unknown prop) that `astro check` would fail on if they stopped erroring (checked by removing them).
3. **Sprite URLs and the integration.** `@mtgkit/astro/integration`, a default export (Astro's convention; the house lint's `no-default-export` is disabled on that one line with the reason), `mtgkit({ sprites?: { keyrune?, mana? } })`. Resolution: `sprite` prop, then `sprites`, then the core default. The defaults are joined to Astro's `base` (`/docs/keyrune.svg` under `base: "/docs"`); a configured URL is used as written. The components import `sprites` from `src/sprites.ts` (an empty object, so they work without the integration); the integration's Vite plugin replaces that module's source in `load` with the configured URLs. Each URL that is a path under `base` is also served: in dev by a middleware added in `astro:server:setup` (Astro strips `base` from request URLs before any other middleware, so it matches the path relative to the site root), in build by copying the core's `sprite.svg` into `dir` in `astro:build:done`. URLs elsewhere (another origin, outside `base`) are left to the user.
4. **The integration is plain JavaScript** (`src/integration.js` typed by a hand-written `src/integration.d.ts`): Astro loads `astro.config.*` through a Vite server with `ssr.external: true`, so the integration is imported by Node, and Node refuses to strip types from `.ts` under `node_modules`. Its export is `{ "types": "./src/integration.d.ts", "default": "./src/integration.js" }`, without the `@mtgkit/source` key (there is no other build to point at). The components stay `.ts`/`.astro` source as Phase 1 §2 has them.
5. **Tests** (82): parity for 32 Keyrune and 43 Mana prop sets through the Container API against `renderToString`, normalised by `src/__tests__/normalize.ts` (attributes sorted, entities decoded and re-encoded one way since Astro writes `&#38;` and leaves `<` unescaped in attribute values, self-closing tags expanded, comments dropped); `class` + `class:list` + extra attributes through fixture components; caller attributes overriding the core's; and `integration.spec.ts`, which runs Astro's CLI on the fixture site `src/__tests__/fixtures/site` (`astro build` into a temp folder: `keyrune.svg` at the default path and `assets/mana.svg` at a configured one, byte-equal to the cores' sprites, pages pointing at them, `sprite` prop winning; `astro dev --base /kit`: the sprite served with `image/svg+xml` under the base, the page pointing at it, a URL outside the base not served). The CLI rather than Astro's `build`/`dev` functions, because inside Vitest Astro's Vite config hides them (`import { build } from "astro"` is empty), and the child's environment drops `VITEST`, which makes Astro skip its dev server middleware.
6. **Verified outside the repo**: the packed tarballs of `@mtgkit/astro` and both cores, unpacked into a scratch project's `node_modules` with Astro 7.4.14 and no `ssr.noExternal`: `astro build` writes both sprites (and a configured `/icons/k.svg`) and renders the components; `astro dev` serves both sprites and renders. Only Astro 7.4.14 was tested; the peer range `>=5` is unverified below 7.
7. **For the docs site**: add `integrations: [mtgkit()]` (`import mtgkit from "@mtgkit/astro/integration"`) to `docs/astro.config.ts` and delete `src/pages/keyrune.svg.ts` and `src/pages/mana.svg.ts`, which the integration replaces (keeping both is harmless: same bytes at the same path). `vite.ssr.noExternal` stays for the `@mtgkit/source` resolution. The stylesheets are already imported in `src/styles/global.css`.

### `@mtgkit/svelte`

1. **Rendering.** `Keyrune.svelte` and `Mana.svelte` compute the core's `iconElement(props)` in `$derived` and hand it to an internal `Svg.svelte`, which renders the tree with one recursive snippet around `<svelte:element this={tag}>`, the root's extra attributes spread after the core's (so a caller's `height` or `aria-*` wins). `Svg.svelte` has `<svelte:options namespace="svg" />`: Svelte resets the namespace of elements inside a snippet to the component's, so without it the client would create `<path>`, `<use>` and `<title>` as HTML elements (SSR output looks right either way). No `{@html}`, no ids, no wrapper elements. `class` takes Svelte's class values (string, array, object), flattened with `clsx` (a new dependency, the one Svelte itself depends on) before it reaches the core, so Mana still sees `ms-grad`/`ms-mechanic` given as an object.
2. **Sprite URLs.** `setSprites(sprites: Sprites)` / `getSprites(): Sprites` over Svelte's context (a private symbol key; no module state, so SSR requests never share URLs). Resolution: `sprite` prop, then the nearest `setSprites`, then the core default. A nested `setSprites` replaces the families it names and keeps the others from above, as `@mtgkit/vue`'s `provideSprites` does; the merged object is built from getters, so a `$state` object or getters over props stay reactive (tested in happy-dom).
3. **Types.** `KeyruneProps = (Omit<SpriteProps, "class"> | Omit<InlineProps, "class">) & SvgAttributes` (same for `ManaProps`), where `SvgAttributes` is `SVGAttributes<SVGSVGElement>` from `svelte/elements` minus `children`, with `class?: ClassValue` from `clsx` (not Svelte's `ClassValue`, which only exists from 5.16; the peer range stays `^5`). svelte-package emits `Component<KeyruneProps>` declarations; checked from a scratch consumer against the built `dist` with svelte-check (codes autocomplete, `rarity="legendary"`, `icon` + `sprite` and `loyalty="3"` are errors). `vp check` cannot read `.svelte` files, so anything typed through the components themselves is checked only by svelte-check; the type tests in `props.spec.ts` therefore assert on the prop types from `types.ts`.
4. **Packaging.** `sideEffects: false` (load-bearing: compiled components import `svelte/internal/disclose-version`, so with `sideEffects: true` a Keyrune-only bundle carries all of Mana, which the bundle test catches); `files` excludes `dist/__tests__` (svelte-package copies the test folder, fixtures included) and `dist/**/*.map` (the declaration maps point at `src`, which is not published). Tarball: 14 files, 7.4 KB packed, 22 KB unpacked.
5. **Tests** (88): parity of `svelte/server` output with `renderToString` for 31 Keyrune and 36 Mana prop sets after the PLAN normalisation (`src/__tests__/markup.ts`; entities are decoded and re-encoded one way, since Svelte leaves `>` unescaped); class forms, pass-through, override and context resolution through fixture layouts; in happy-dom (`client.spec.ts`), SVG namespaces, in-place updates and sprite-URL changes on the client, and hydration of the markup a Vite SSR server renders from the same package (same nodes before and after, no warnings); bundle tests that build with Vite and `@sveltejs/vite-plugin-svelte` and assert that Keyrune-only and Mana-only bundles exclude the other family and an inline icon brings only its own path data. Vitest serves happy-dom files from the client environment but with server resolve conditions outside browser mode, so `vite.config.ts` gives the client environment `defaultClientConditions`; otherwise `svelte` resolves to its server runtime there.
6. **Bundle sizes** (Vite, minified, Svelte runtime external, resolved through the built `dist`): `Keyrune` alone 53.7 KB (9.6 KB gzipped), `Mana` alone 96.7 KB (14.6 KB), both 149 KB (23.6 KB), `Keyrune` + `ssLeg` 54.1 KB, `Mana` + `msG` 97.6 KB. Nearly all of it is the cores' metadata, which sprite mode needs.

### `@mtgkit/react`

1. **API.** `Keyrune` and `Mana` (`ForwardRefExoticComponent<KeyruneProps & RefAttributes<SVGSVGElement>>`, same for `ManaProps`), `SpriteProvider` (`{ sprites: { keyrune?, mana? }, children? }`; nested providers merge, an inner one overriding only the families it names), and the types `KeyruneProps`, `ManaProps`, `Sprites`, `SpriteProviderProps`. Resolution: `sprite` prop, then the nearest `SpriteProvider`, then the core default. Extra attributes go on the root `<svg>` after the core's, so a passed `height` wins; `className` is passed to the core as `class`. The element tree is rendered with `createElement`, renaming only `class`, `stop-color` and `stroke-width` (the hyphenated names the cores emit; a test walks every code and icon of both cores and fails on any other hyphenated name, and React's own `console.error` warnings are made to throw so a misspelt name cannot hide behind parity).
2. **React Server Components.** React's server build has no `createContext`/`useContext`, and server components cannot read context, so the package has two entries: `.` resolves `react-server` → `dist/server.mjs` (the same components without the context read: `sprite` prop or default) and `default` → `dist/index.mjs`. `SpriteProvider` lives in a `"use client"` module (`sprites.tsx`), so a server layout can render it and it reaches icons that client components render. Rolldown drops module directives when it merges modules into a chunk, so the build is `unbundle: true` (one output file per source module, directive kept) with `checks.moduleLevelDirective: false` to silence the warning; a test asserts the directive is on `sprites.mjs` and on no other file, and that the server graph imports only names React's `react.react-server.js` exports. Verified outside the repo with the packed tarballs and React 19.3.1's `react-server-dom-webpack` Flight server (`node --conditions=react-server` with its node loader): `Keyrune`/`Mana` render as server components to plain `<svg>` rows and `SpriteProvider` becomes a client reference.
3. **Refs and React 18.** `forwardRef`, which both 18 and 19 support. Verified with the packed tarballs under React 18.3.1 (scratch project): SSR byte-identical to `renderToString`, object and callback refs reach the `SVGSVGElement`, hydration clean. In the repo the DOM tests run on React 19 with happy-dom (added as a devDependency).
4. **Tree-shaking.** Both component definitions are `/* @__PURE__ */ Object.assign(/* @__PURE__ */ forwardRef(…), { displayName })`; `sideEffects: false`. The test packs the package with its own `pack` config into `node_modules/.cache` and bundles from that `dist` (React external, cores from source): `Keyrune` alone has no Mana code or data and no path data, `Mana` alone no Keyrune, one inline icon carries only its own paths. Removing the annotations fails the first two. Minified: `Keyrune` alone 66.5 KB (9.8 KB gzipped), `Mana` alone 118.7 KB (15.1 KB), `Keyrune` + `ssLeg` inline 67.0 KB (10.2 KB); nearly all of it is the cores' metadata.
5. **Tests** (128): parity for 45 Keyrune and 46 Mana prop sets plus every set code and every icon export of both cores in several modes (about 5,000 renders), pass-through attributes, the provider's resolution order and nesting, the server entry, refs, hydration, accessibility attributes, type tests (`@ts-expect-error` for both modes at once, neither, `sprite` with `icon`, a bad rarity or size, `class`, an icon of the other family, children, `loyalty` as a string, a `div` ref), the bundles and the RSC graph.
6. **Lint.** The root `lint` re-scopes `@saeris/configs`' `react` fragment to `packages/react/**/*.{ts,tsx}`, each override carrying the fragment's plugins and browser env (an override enables plugins for its own files); verified that the React rules fire there and not in another package.
7. **For the orchestrator.** Inline Keyrune still bundles the whole set list (66 KB), because `iconElement` lives in the module that imports the metadata, though inline mode needs only `paints` and `gradients`; splitting the core's inline path from its metadata would let an inline-only bundle drop it (Mana's inline mode looks layouts up by code, so it needs its metadata).

### Figma plugin

1. **Name and editors.** `mtgkit Icons`, descriptive the way Community icon plugins are named ("Phosphor Icons", "Material Symbols") so the menu and search say what it does, with the project name first. `editorType` is Figma, FigJam and Slides as planned; `networkAccess` none; `documentAccess: "dynamic-page"`; the id is still the placeholder.
2. **Colours come from the cores' stylesheets.** The per-symbol cost colours (and the rarity, split and shadow colours) exist only in `mana.css` and `keyrune.css`; `iconElement` emits `env(--x, var(--x, fallback))` paints. Figma needs concrete colours, so the UI imports both stylesheets with `?raw` and replays the cascade against each icon's root classes (`src/ui/icons/cascade.ts`: compound class, attribute, `:is`/`:where`/`:not` selectors, specificity and source order; anything else throws, so a new selector form in a core fails the tests instead of rendering black). Nothing is copied from the cores. Vitest stubs CSS by default, so the plugin's test config sets `css.include` for `.css?raw`.
3. **Insertion.** The UI walks `iconElement`'s tree into layers (role names come from a reverse lookup in the core's `paints`; invisible layers are dropped) and sends one SVG with hex fills plus a fill spec per layer. The sandbox runs `createNodeFromSvg`, names the frame `Keyrune / LEG / Legends`, names each vector by role and replaces its fill with a real `SOLID` or `GRADIENT_LINEAR` paint (the transform is derived from the SVG's objectBoundingBox `x1,y1,x2,y2`), clears the frame's fill and clipping, and locks the aspect ratio. If the importer returns a different number of children than layers, the SVG's own fills are kept. Placement: next to the last selected node, inside its parent, or centred in the focused slide, or at the viewport centre; drops use the `drop` event with the request in `dropMetadata`. Node names follow this plan (`Keyrune / LEG / Legends`), not the brief's `keyrune/leg`.
4. **Search.** MiniSearch (already the docs site's choice and installed, small, no dependencies, prefix and fuzzy built in, index built in about 13 ms at open): fields code, name, aliases, category boosted 4/2/2/0.5, prefix on, fuzzy 0.2 only for terms longer than three characters, AND combination; results re-sorted so an exact code, then an exact alias, comes first. `{W}`-style braces are stripped.
5. **Beyond the plan.** Colour, foil and duo controls, and the window size persists. Cut: set symbol borders (`ss-border` relies on `paint-order`, which Figma lacks), Mana's half and loyalty forms and its `ms-grad`/duo classes, insert as component (needs a home page for main components and one per option combination). UI component tests were not added (the template has no DOM test setup); the UI was exercised in a browser against a stub host instead.
6. **Sizes.** `dist/code.js` 4.5 KB; `dist/index.html` 1.46 MB (527 KB gzipped), nearly all of it both cores' path data and metadata, inlined because Figma loads one HTML file.
7. **Core bug.** Mana's metadata carries an HTML entity in a category name (`Dungeons &amp; Dragons`); the plugin decodes entities when it builds its catalogue.
8. **Untested in Figma.** No headless Figma exists; the sandbox is tested against a fake `figma` global. How the real importer splits paths, imports gradients and sizes the frame, the gradient transform convention, `focusedSlide` and FigJam/Slides behaviour need the manual checks in `plugins/figma/README.md`.

### Docs site

1. **Site map.**
   - `/` is the home page: logo, install tabs, showcase sheets, features.
   - `/icons/` shows both families; `/icons/keyrune/` and `/icons/mana/` show one each.
   - Each icon has its own page, `/icons/<family>/<slug>/` (989 in all; a code with characters a URL cannot carry gets a slug, such as `con_`).
   - `/guides/` and 12 guides, from the `guides` content collection.
   - `/404`, `/sitemap.xml` (hand-written; no sitemap integration for one file), `/robots.txt`, `/search-index.json`.
   - The build makes 1007 pages. `@mtgkit/astro` renders every icon on the site, and its integration serves and copies the sprites; the old sprite endpoints are gone.
2. **Icon browser.**
   - **The sheet.** It is one server-rendered sticker sheet. The toolbar is a `<form>` of radios and checkboxes (family, rarity, size S/M/L/XL, foil, border, Mana cost/shadow/half, custom colour). CSS reads them with `:has()` and custom properties, so the sheet restyles without script.
   - **What the script does.** `src/scripts/browser.ts` adds:
     - the toolbar ↔ URL sync
     - one roving tabindex with arrow keys that follow the visual grid
     - the details panel, cloned from a `<template>` into the grid row after the chosen icon, with a view transition that is skipped under reduced motion
     - `?icon=` deep links, plus back and forward
   - **The details panel.** It gives copy formats for:
     - the component in React, Vue, Svelte and Astro
     - the inline-mode import
     - the sprite `<use>`
     - the CSS class
     - the card notation (`{W/U}`)
     - SVG markup
     - a data URI

     It also offers SVG and PNG download and drag-out, all handled by `src/scripts/details.ts`. A standalone SVG expands each `<use>` into the symbol's children, turns computed paints into hex through a 1×1 canvas (this handles `oklch`), and grows the viewBox to `getBBox()` so the cost shadow is not clipped.

   - **Mapping to the brief.** The brief's "HTML+CSS" and "CSS image" formats are the sprite `<use>` and CSS class formats.
3. **Search** (based on the Evil Martians article).
   - **The index.** `/search-index.json` is built from both cores' metadata plus the guides' headings and text: 1001 documents, 250 KB raw, 35.6 KB gzipped.
   - **Loading.** MiniSearch is a lazy 17.5 KB chunk. The script fetches it and the index together on the first focus, or at once when the URL has `?q=`.
   - **Options** (`src/lib/search.ts`):
     - field boosts: code and notation 6, name 3, aliases 2, category 1, headings 1.5, text 0.5
     - prefix matching
     - fuzzy 0.25 only for terms over three characters
     - AND, with an OR fallback when AND finds nothing
     - an exact code is boosted 4×; guides get 0.8
     - a tokenizer that joins what a slash or braces split, so `2/w`, `{2/W}` and `2w` are one term
   - **Two modes.** On the browser pages the results filter and reorder the sheet in place: ArrowDown moves into the sheet and Enter opens the first result. Elsewhere the field is an ARIA combobox with a listbox. Ctrl/Cmd+K and `/` focus it, and `?q=` follows the field.
   - **Deviation from the article.** On browser pages ArrowDown leaves the input for the sheet, because the sheet is the result list.
   - **Test rankings.**

     | Query                 | Results                           |
     | --------------------- | --------------------------------- |
     | `ravnica`             | rav, rna, rvr, rtr, grn, clu      |
     | `leg`                 | `leg` first                       |
     | `tap`                 | tap, tap-alt, tap-3ed, tap-4ed    |
     | `2/w`                 | only `mana:2w`                    |
     | `snow`                | s, s-mtga                         |
     | `ravnca`, `phyrexain` | the same as the correct spellings |
     | `zzzzqq`              | the empty state                   |
4. **Styling.**
   - `@layer reset, tokens, icons, base, components, utilities`.
   - Astro loads module CSS before `global.css`, and the first `@layer` statement fixes the order, so every `*.module.css` repeats the statement. Without it, component styles lost to the reset layer.
   - Light and dark themes come from `light-dark()`, with a toggle that is stored and falls back to the system setting. Shiki uses dual themes with `defaultColor: false`.
   - Beleren loads through Astro's Fonts API.
   - The details panel is a size container. Its layout lives on an inner `.layout`, because a container query cannot style the container itself.
5. **JavaScript.** No UI framework. The site ships four scripts (search, browser, details and copy) plus small inline theme scripts in `Base.astro` and `ThemeToggle.astro`.
6. **Measurements** (`dist`; raw / gzip -9).

   | HTML page         | Raw     | Gzipped |
   | ----------------- | ------- | ------- |
   | home              | 27.0 KB | 6.8 KB  |
   | `/icons/`         | 606 KB  | 42.6 KB |
   | `/icons/keyrune/` | 210 KB  | 21.6 KB |
   | `/icons/mana/`    | 417 KB  | 28.3 KB |
   | an icon page      | 16.8 KB | 6.0 KB  |
   | a guide           | 30.5 KB | 7.8 KB  |
   | 404               | 11.1 KB | 4.8 KB  |

   | JS file           | Raw     | Gzipped |
   | ----------------- | ------- | ------- |
   | IconBrowser       | 11.9 KB | 4.7 KB  |
   | Search            | 7.4 KB  | 3.1 KB  |
   | details           | 6.5 KB  | 2.8 KB  |
   | MiniSearch (lazy) | 17.5 KB | 5.7 KB  |

   | CSS file    | Raw     | Gzipped |
   | ----------- | ------- | ------- |
   | Base        | 31.0 KB | 7.5 KB  |
   | IconBrowser | 9.9 KB  | 2.8 KB  |
   | Details     | 5.6 KB  | 1.6 KB  |

   The `/icons/` weight is Mana's cost, shadow and half variants rendered in the markup so that CSS can switch between them.

7. **Accessibility** (checked in Playwright).
   - Landmarks: a skip link, a labelled nav, `main`, and a footer.
   - Every control has a name and `lang` is set.
   - The lowest text contrast measured is 5.54:1 in light mode and 6.1:1 in dark.
   - The focus ring is a 2 px solid outline.
   - Focus moves to the panel heading on open and returns to the icon on Escape.
   - Under reduced motion no animation runs.
8. **Deployment.**
   - `wrangler.jsonc` serves static assets with `not_found_handling: "404-page"`.
   - `public/_headers` sets the cache rules: `/_astro/*` is immutable, and the sprites and index use a short max-age with stale-while-revalidate.
   - Nothing has been deployed.
9. **Upstream data to check.**
   - Keyrune's upstream comments name some sets wrongly, and the browser shows those names: `xln` "Amonkhet", `rix` "Hour of Devastation", `plc` "Planeshift", `sir` "Shadows Over Innistrad". This should be fixed in the icon pipeline's name source, not in the docs.
   - There are no release dates in the metadata, so the sheet cannot sort by date.
   - The Mana `Dungeons &amp; Dragons` entity noted under the Figma plugin is fixed in the core now; the docs show `Dungeons & Dragons`.
10. **Not done or uncertain.**
    - `public/og.png` is a screenshot of the home page, not designed artwork.
    - The linked-parameters section of the rendering-modes guide is written from the cores' code and has not been tested in a browser.
    - Chromium requests `/favicon.ico` once (404), because the site ships only `favicon.svg`.

### Set names and release dates

Resolves Docs site 9 and Figma plugin 7.

1. **Source.** `@mtgkit/keyrune` takes each set's name and release date from Scryfall's set list wherever Keyrune's code is a Scryfall set, and keeps upstream's `icons.less` comment otherwise. Of 429 codes, 157 names changed and 387 carry a date. `packages/keyrune/scripts/scryfall-sets.json` is a committed snapshot of every Scryfall set's `name` and `released_at` by code (1070 sets, sorted). `vp run sync-sets` refreshes it from `https://api.scryfall.com/sets` with a generic `User-Agent` (`mtgkit-keyrune-sync`); it is the only task that touches the network. `vp run generate` reads only the snapshot.
2. **Corrections.** `scripts/sets.ts` holds a table of codes that do not simply take the Scryfall set with the same code. Each entry has `set` (the Scryfall set the code stands for, which supplies the name and date), `name` (replaces the name), or both. `generate` throws on an entry whose code or Scryfall set no longer exists. Aliases are listed one by one, not derived from shared drawings, because sharing a drawing does not make two codes one set: `htr`, `htr17`, `sld` and `psld` all draw `pmei`'s glyph. Scryfall's `evg` is the 2014 anthology, while Keyrune's `evg` is the 2007 Duel Deck (Scryfall's `dd1`). That is the only code join found to point at a different product.
3. **`SetInfo.released`.** An optional `YYYY-MM-DD` string, in `metadata.ts` and `metadata.json`. Symbols that are not a dated set have none: the Magic symbols, the guild symbols, Alchemy's yearly symbols, promo marks Scryfall does not file as sets, and `mb1` (Scryfall has no Mystery Booster 1 set any more).
4. **Docs site.** The details panel shows "Released" when a date exists. The toolbar has an Order control (Category / Newest), stored as `?sort=newest`. Script reveals it and moves the set symbols into one list by date, newest first, with undated ones last. This is the same mechanism search uses, so reading, tab and visual order agree. Search results keep their rank order. Without script the control stays hidden.
5. **Search.** With the longer names, `ravnica` returns the same six sets, but `rav` ("Ravnica: City of Guilds") now ranks last instead of first, because field-length normalisation favours shorter names. The test-rankings table under Docs site 3 is stale on that row. Boosts were left unchanged.
6. **Figma plugin.** The entity decoding in `catalog.ts` was dead code and is removed; a catalogue test guards that names arrive as plain text.

### Release readiness

Phase 5's first pass. Nothing was published, claimed, tagged or deployed.

1. **Prose.** New root `README.md` (Mirrordown/Valimock format: the `<picture>` header, CI and code-licence badges, npm badges in the package tables, a quick start per framework, the fan content notice), `CONTRIBUTING.md` (prerequisites, tasks, the icon pipeline, syncing upstream, tests, bump files, releases) and root `LICENSE.md` (what the MIT License covers and what it does not, with pointers to the shipped upstream notices). Each publishable package now has a `LICENSE.md` (Beleren's is unchanged); Yarn packs it without a `files` entry. The package READMEs got a consistency pass rather than a rewrite: the Astro README now installs both cores like the others (it said "the cores come with it", but users import the cores' CSS and icons, which pnpm only allows for direct dependencies); every framework README states its peer range and what was tested in a `[!NOTE]` instead of "supports"; untested claims were reworded (Vue "Nuxt included", Svelte "SvelteKit included", React "Next.js App Router"); one licence paragraph across the four framework packages (they differed in what they called GPL and in calling mana symbols trademarks where upstream says copyright); relative `../keyrune` links, which break on npm, became GitHub URLs; each README links its guide on `mtgkit.dev`; React's `size` row says "font size" like the rest; Astro gained a "Colours" heading like React, Vue and Svelte. `packages/keyrune/README.md` got only a cross-link sentence and a licence pointer.
2. **Metadata.** Every publishable package has `bugs` (`https://github.com/mtgkit/mtgkit/issues`) and a `homepage` on its guide (`https://mtgkit.dev/guides/<package>/`, a built route). `@mtgkit/astro` gained `sideEffects: false` (it has no `<style>`, `<script>` or side-effect import) and `@mtgkit/beleren` `type: "module"` (publint's only finding). `license` fields are unchanged.
3. **publint and attw** (publint 0.3.25, attw 0.18.5 with `--profile esm-only`, on `yarn pack` tarballs). publint: all good after the Beleren fix. attw, dismissed: the asset exports (`./sprite.svg`, `./LICENSE.md`) have no types, which is expected (Vite's `vite/client` types `?url` imports); `@mtgkit/svelte` and `@mtgkit/astro` report "internal resolution error" because plain TypeScript cannot resolve `./Keyrune.svelte` / `./Keyrune.astro` from their `index` files, which svelte-check and Astro's tools do (the Svelte agent checked a consumer with svelte-check; the docs site consumes the Astro package). Nothing outstanding.
4. **Versioning.** `.bumpy/first-release.md` gives all seven packages a `minor` bump, so `0.0.0` → `0.1.0`. Proven in a scratch copy with Bumpy 1.19.0's `version`: it writes `0.1.0` to the seven packages and leaves `"@mtgkit/keyrune": "workspace:^"` as it is (Bumpy's `updateRange` keeps a bare `workspace:^`), and `yarn pack` of the versioned packages writes `"@mtgkit/keyrune": "^0.1.0"` and `"@mtgkit/mana": "^0.1.0"` into React, Vue, Svelte and Astro. A later `minor` of a core alone (`0.1.0` → `0.2.0`) gives the four framework packages a patch "dependency bump", so they republish with `^0.2.0`; a core `patch` does not. No configuration change needed.
5. **Trusted publishing.** fledgling 1.3.1 (read from its source) reads the `fledgling` block only from the workspace root `package.json` and ignores blocks in the packages, so the block went into the root (`provider: github`, `workflow: release.yml`, `environment: publish`, `publish: true`), as Mirrordown does. It takes the repository from git `origin` (`repo` in the block is not read), which is still `Saeris/react-keyrune`; AGENTS.md now says to move the repository first or pass `--repo mtgkit/mtgkit`.
6. **Workflows.** actionlint (the `actionlint` npm package's WebAssembly build, without shellcheck) passes all four. Every `vp run` task they call exists. `ci.yml` now builds every workspace (`vp run -r build`), so the build-time checks (svelte-check, vue-tsc, the Astro package's `astro check`), the docs build and the Figma build run in CI, and runs `astro check` on the docs site, whose `build` task (`vp exec astro build`) does not. `figma-release.yml` builds every package before its repository-wide `vp check`, as `ci.yml` does. Not verifiable without GitHub: the `setup-vp` and `softprops/action-gh-release@v3` versions, whether the runner's npm is new enough for trusted publishing (11.5.1+), `registry-url` alongside OIDC, Bumpy's PR and tag creation, the `figma-v*` release, and the `mtgkit/mtgkit` guards (nothing runs until the repository is moved).
7. **Peer ranges wider than tested.** React `>=18` (tested 18.3 and 19.3; includes any future major), Vue `^3.4` (tested 3.5 only), Svelte `^5` (tested 5.60 only), Astro `>=5` (tested 7.4 only; 5, 6 and any future major untried). Left as they are and stated in each README; narrowing them (for example `^18 || ^19`, `^7`) is the owner's call.
8. **Licence options.** Not legal advice; points marked uncertain are.
   - **What is bundled.** `@mtgkit/keyrune`: glyph outlines taken from Keyrune's SVG font, in `sprite.svg`, `svg/*.svg` and `dist/icons.mjs`; stylesheet colours, gradients and layer rules from Keyrune's Less; names partly from Keyrune's comments, partly from Scryfall. Keyrune's LICENSE.md: icons (glyphs and SVG sources) GPL-3.0, other code GPL-3.0, fonts SIL OFL 1.1; its own npm `license` is `(OFL-1.1 AND GPL-3.0-only)`. `@mtgkit/mana`: outlines (and the loyalty numerals) from Mana's font (OFL 1.1), layout and colours from its stylesheet (MIT); upstream's npm `license` is `MIT`. Neither upstream package ships the GPL-3.0 or OFL-1.1 text, and Mana ships no MIT notice with a copyright line. The framework packages contain no artwork. `@mtgkit/beleren`'s fonts are Wizards of the Coast's, with no licence from them.
   - **What the upstream licences ask of a redistributor.** GPL-3.0: give recipients the licence text (§4), keep notices, and license a modified version as a whole under the GPL (§5c); separate works merely stored together are an "aggregate" (§5) and keep their own terms. Whether generated SVG paths in their own files, and path data inside a JS module, are aggregate or combined with the MIT code is uncertain. OFL-1.1: each copy of the Font Software or a modified version carries the copyright notice and the licence text (condition 2), and modified versions stay under the OFL (condition 5), but documents made with the font are free of it; whether outlines extracted from a font are a modified font or such a document is uncertain. MIT (Mana's stylesheets): keep the copyright and permission notice. Wizards of the Coast's symbols: no licence; upstream relies on fan content and marketing material policies, and so would mtgkit.
   - **Choices for each core's `license`.** (a) Keep `MIT`: accurate for the code only; licence scanners report the whole package as MIT, which understates the GPL artwork in Keyrune's case. (b) An SPDX expression that names everything shipped, `(MIT AND GPL-3.0-only AND OFL-1.1)` for Keyrune (matching upstream's own field plus the MIT code) and `(MIT AND OFL-1.1)` for Mana, with the full GPL and OFL texts added to the tarballs: accurate and machine-readable; scanners flag Keyrune as GPL, which some users cannot accept (they already cannot use upstream Keyrune). (c) `SEE LICENSE IN LICENSE.md`, as Beleren has: accurate, but tools report "unknown" and every adopter has to read the file. Under (a) the full GPL and OFL texts arguably still have to ship. The framework packages can stay `MIT` under any choice; a scanner finds the cores' terms through the dependency tree either way.
   - **The decision.** Which of (a), (b) or (c) for `@mtgkit/keyrune` and for `@mtgkit/mana`; whether to add the full GPL-3.0 and OFL-1.1 texts (and a Mana MIT notice) to the cores; and whether to publish `@mtgkit/beleren` at all.
9. **AGENTS.md.** "What Only a Human Can Do" now covers the seven names fledgling must claim and the `origin` problem, the licence decision, the Figma plugin's manual test, publish and id, and deploying `mtgkit.dev` before the first npm release.
10. **Housekeeping.** `.playwright-mcp/` is ignored; an empty stray root `.astro/` was removed. Found and left, outside this pass's paths: `plugins/figma/src/ui/components/Button.tsx` and `Button.css` are imported by nothing; the React and core tarballs ship `.d.mts.map` declaration maps that point at `src/`, which is not published (Svelte excludes its maps; harmless, but inconsistent); the docs `build` task does not run `astro check` (CI now does).
11. **Verification.** `vp run -r build` (14/14), `vp check` (0 warnings, 0 errors) and `vp test` (585 passed) on the tree as it stood, with the other agent's set-name work in it. The first full `vp test` after a build failed once: `@mtgkit/svelte`'s `client.spec.ts` hydration `beforeAll`, which starts a Vite SSR server, hit its 10 s hook timeout; it passed alone (3.9 s) and in a second full run. The README samples for the cores and React were run against the packed tarballs in a scratch project and produce the markup the READMEs show.

### Figma plugin review fixes

Fixes for an independent review of the plugin. Nothing was run in Figma; the README's manual checks list what still needs a human there.

1. **Grid overflow.** `.grid__cell` had `padding` without `box-sizing: border-box`, so cells measured 48 px against the 44 px the column count assumes and the last column was clipped (client 325, scroll 344 at 340 px with a classic scrollbar). Fixed in CSS; the browser harness checks `scrollWidth <= clientWidth` at 280, 300, 340, 401 and 523 px and after a resize through the corner handle, with classic scrollbars.
2. **Search.** The plugin now uses `@mtgkit/icon-search` (a `workspace:^` devDependency, read from source): its tokenizer, notation documents, options and AND-then-OR search. Plugin-specific code is only the exact code, then exact alias, re-sort (so Enter inserts the code typed) and a filter passed into the search, so the OR fallback applies to the family and category the grid shows (`ravnica guild` under Mana found nothing when filtered afterwards). `w/u` and `{W/U}` find `wu` first, `{2/W}` `2w`, `{T}` Tap, `{∞}` Infinity.
3. **Undo.** `figma.commitUndo()` after each completed insert and drop. The typings document that plugin changes are otherwise not committed separately; the fake records what was selected at each commit, and a test requires one commit per insert, after placement.
4. **Plugin API assumptions.** `selection.at(-1)` became index access, and it was the only post-ES2020 built-in in the sandbox. `scripts/check-sandbox.mjs`, run by `build:main`, fails the build if `dist/code.js` contains `.at(`, `replaceAll`, `Object.hasOwn`, `structuredClone`, `findLast`, `toSorted`/`toReversed`/`toSpliced`, `groupBy`, `Promise.any`, `Promise.withResolvers` or `WeakRef`; it failed on the old bundle. If a drop target or the selection's parent refuses the icon (a frame inside an instance throws on `appendChild`), the icon goes on the page at the same spot or at the view's centre, with a notification that says why. The focused-slide path is wrapped as a whole: a missing `focusedSlide` (other editors), a refusing slide and an accepting slide are each tested. A layer-count mismatch from `createNodeFromSvg` keeps the importer's fills as before and now logs one `console.warn` with both counts; a test checks the fallback frame is still named, sized, unclipped and aspect-locked.
5. **Drag-out.** Inside or outside is decided by whether the plugin's own window received the `drop` (window-level `dragover`/`drop` handlers for the plugin's private type), not by `dragend` coordinates. Probing Chrome showed the old check was wrong beyond Firefox's `(0, 0)`: a drag that ends over the parent reports the parent window's coordinates, so a canvas drop left of the plugin read as "inside". Figma's `icon-drag-and-drop` sample and Phosphor both test `event.view.length === 0`, which works only because Chrome sets `view` to the window under the pointer (seen in the probe); not relied on. A drag that leaves at `(0, 0)` is inserted as a click would be. `dragstart` sets only `application/x-mtgkit-icon` (Firefox needs some data to start a drag; Figma's sample sets none, Phosphor sets `text/plain` SVG markup, which the canvas or the search field could take as text). Known gap: a drag cancelled with Escape counts as outside.
6. **Keyboard and roles.** Exactly one rendered option is tabbable: the active one while its row is rendered, else the first visible one, so Tab no longer lands on the scroller after End and a mouse scroll. The grid is now a listbox of labelled groups (one per section) of options with `aria-posinset`/`aria-setsize`, since Home/End and sections match a listbox rather than an ARIA grid; the buttons keep native activation with `role="option"`. Checked with an accessibility-tree snapshot.
7. **Smaller things.** The corner handle resizes live and saves the size once, when the pointer capture ends (`resize` gained `save`). `cascade.ts` throws on any at-rule other than Keyrune's `@supports (link-parameters: …)` block. Bundle: Vite's modulepreload polyfill is off (one inlined file has nothing to preload). Not trimmed: the stylesheets are 25.7 KB of 1.48 MB, and dropping their CSS image rules would duplicate the replayer's matching at build time; the 387 release dates are about 8.5 KB and live in the core's metadata. `dist/index.html` 1,474,358 → 1,480,611 bytes (gzip -9 522,217 → 526,429): the shared search module and the listbox markup outweigh the polyfill. `dist/code.js` 4,498 → 5,093 bytes.

### Release and CI review fixes

Fixes from an independent review of the release and CI configuration. Nothing was published, deployed, tagged or logged in to; the workflows still have not run on GitHub.

1. **Locked Bumpy.** Every workflow ran `vp dlx @varlock/bumpy`, which resolves outside the lockfile, in jobs holding `id-token: write` and `contents: write`. They now run `vp exec bumpy …` after setup-vp's `vp install`, which is the 1.19.0 in `yarn.lock` (`vp exec bumpy --help` and `status` checked). The contributor docs already used `yarn bumpy`, which also runs the locked binary, and were left alone.
2. **Permissions.** Every workflow has a top-level `permissions: contents: read`; more is granted per job: `pull-requests: write` for the Bumpy check's comment; `contents` and `pull-requests` write for the version PR (the fallback when `BUMPY_GH_TOKEN` is missing); `contents: write` and `id-token: write` for publish, which no longer receives `BUMPY_GH_TOKEN` (Bumpy 1.19.0 uses it there only to push tags, and nothing triggers on those). Checkouts keep no credentials (Bumpy puts the token into the remote URL itself for each push). The jobs that hold write tokens or build a release artifact restore no dependency cache. CI and the Bumpy check cancel superseded pull-request runs; release runs are never cancelled. Actions are pinned to commit SHAs with the version in a comment (zizmor 1.33.1's only high finding); this departs from Mirrordown, which uses tags. The artifact actions are the current majors (upload v7.0.2, download v8.0.2).
3. **Figma release.** A read-only build job (the same `vp run -r build`, `vp check`, `vp test` as `ci.yml`) uploads `plugin.zip`; a release job with `contents: write` and no checkout attaches it with `gh release create`. A manual run takes a required `tag` input (an existing `figma-v*` tag, checked out and used as the release tag); a re-run replaces the asset. The notes point at the plugin's README and link a compare with the previous `figma-v*` tag, not with the latest release. The old sequence was reproduced failing on a clean tree: it never built `docs`, so `docs/.astro` did not exist and `vp check` failed with 8 errors (`astro:content` unresolved, implicit `any`).
4. **Fork pull requests.** The Bumpy check's guard is true for fork PRs too; its comment now says so: they run with a read-only token, still fail on a missing bump file, and only lose the comment (a `workflow_run` split with `ci check --emit-comment` and `ci comment` would add it; not done).
5. **Correction to "Release readiness" items 6 and 10.** They say the docs `build` task does not run `astro check` and that CI runs it separately. Since then the task became `vp exec astro check && vp exec astro build` and CI has no separate step; `CONTRIBUTING.md` now says so.
6. **`scripts/npm-publish.mjs`.** Retries were idempotent (verified in Bumpy's source: packages with a `publishCommand` count as released when their git tag exists, draft-release metadata skips the ones already published, and the script skips any version already on npm; npm 11 exits non-zero with E404 for a missing version, so the skip cannot be a false positive). It now says per package PUBLISHED, SKIPPED or FAILED (with the step), and a registry lookup that fails for any reason but E404 fails instead of building. A failed core still lets its dependants publish in the same run (Bumpy continues past a failure), so a dependant can point at a core version that is not on npm until the re-run.
7. **Cloudflare.** `docs/wrangler.jsonc`'s settings were right; its comments now match Cloudflare's documentation (the `previews` block is required for Worker Previews; preview builds run only when enabled). `_headers` keeps only `/_astro/*` immutable (every file there is content-hashed, Astro's local fonts included); every other file, the sprites and search index included, falls back to Cloudflare's default `public, max-age=0, must-revalidate` with an ETag (checked with `wrangler dev`: 304 on a matching `If-None-Match`). No root `.node-version`: Vite+ reads it before `engines.node`, so it would pin every contributor's Node; the dashboard's `NODE_VERSION` is the lever. AGENTS.md lists the dashboard settings and orders the owner's steps by their prerequisites, with a ruleset on `main` requiring the CI checks.
8. **Verification.** On the staged tree exported with git's line endings (`checkout-index`, no `node_modules`, `dist` or `.astro`): `vp install`, `vp run -r build` (15/15), `vp check` (no warnings or errors in 163 files), `vp test` (585 passed). From `docs` in a second fresh export: `yarn install --immutable && yarn build:site` (7/7) and `yarn wrangler deploy --dry-run` (Wrangler 4.171.0, 2,035 files). actionlint 1.7.12 with shellcheck: no findings.

### Framework review fixes

An independent review of `@mtgkit/react`, `@mtgkit/vue`, `@mtgkit/svelte` and `@mtgkit/astro`. Each finding was reproduced with a failing test before it was fixed.

1. **Astro `class:list` reaches the core.** `Keyrune.astro` and `Mana.astro` flatten `class` and `class:list` with `clsx` (now a dependency, as in Svelte; Astro itself uses it for `class:list`) into the core's `class`, and no longer put `class:list` on the `<svg>`, so `class:list={["ms-grad"]}` gives an inline Mana icon its gradient. Astro 7's `class:list` takes strings, arrays and objects but silently drops a `Set` (clsx ignores it), on any element; the components behave the same.
2. **Vue `provideSprites`** provides getters (`sprites.x ?? above.x`, read when icons render), so a family passed as `undefined` keeps the URL from above and a `reactive()` object stays reactive, as Svelte's `setSprites` already did.
3. **Client tests.** Vue has `client.spec.ts` in happy-dom (now a devDependency; its tsconfig gained the DOM library): mount in the SVG namespace, prop changes on the same `<svg>`, sprite to inline mode and back, a reactive `provideSprites`, and hydration of `@vue/server-renderer` output with no warnings and no new nodes. React's `dom.spec.tsx` gained prop changes and the mode switch.
4. **Astro integration and a user's own sprite.** `astro:config:setup` leaves a family to a file already at its path under `config.publicDir`, in dev and build, with one `logger.info` line. The dev middleware answers only `GET`/`HEAD` and hands a read error to `next`. Tests: a second fixture site (`fixtures/own-sprite`, built and served), HEAD and POST in the dev test, and `middleware.spec.ts` with a failing `createReadStream`.
5. **Svelte `ref`**: a bindable prop (`SVGSVGElement | undefined`, not rendered) bound to the root `<svg>`, which `Svg.svelte` now writes out itself (the recursive snippet draws the children). svelte-package emits `Component<KeyruneProps, {}, "ref">`.
6. **`Sprites`** is `{ readonly keyrune?: string | undefined; readonly mana?: string | undefined }` in all four packages (Astro's in `integration.d.ts`), with the same type test in each. Vue's `MtgkitOptions.sprites` also takes `undefined`.
7. **React Server Components.** The JSDoc of `Keyrune` and `Mana`, which editors show from `dist/index.d.mts` in server components too, says the provider is not read there; so do the README's resolution list and `sprite` rows.
8. **Astro README "In islands"** gives the one-liner per framework for a site with `base`.
9. **No source maps in the React and Vue tarballs**: `dts: { sourcemap: false }`, which also drops the JavaScript maps (the output is unminified). Svelte already excluded its declaration maps.
10. **Vue `GlobalComponents`** is no longer augmented by the main entry. `@mtgkit/vue/global` (`global.d.ts`, a types-only export, as Element Plus and Ant Design Vue ship) adds it for `app.use(mtgkit)`; without it a bare `<Keyrune>` is an unknown component under `strictTemplates`. Checked by `templates/Unregistered.vue` in the package's vue-tsc program and `global/Global.vue` in a second one (`src/__tests__/global/tsconfig.json`, part of the build task), since an augmentation applies to a whole program; resolution through `exports` checked as a consumer would with `tsc`.
11. **React `class` from JavaScript** is merged with `className` into the core's `class`, so the `<svg>` gets one class attribute.
12. **Gradient ids.** The three READMEs that said duplicate ids "do not matter" now state the fact only (each inline gradient icon carries a `<defs>` with the same id). The cores' verdict (Chromium paints nothing when the first copy is in `display: none`; `sharedDefs()`) was not yet in this file when this pass ended, so the READMEs still need it, and none of the four packages offers `sharedDefs` as a component yet.
13. **Card-shaped data** type-checks in all four (`rarity` as a plain string, `set={card?.set}`), with neither and both modes still rejected; the old "not a rarity" expect-errors were removed now that the core accepts any rarity string.
14. **Adopted from the cores.** `propNames` separates core props from pass-through attributes in React (`renderIcon` in `svg.ts`), Svelte (`partition.ts`) and Astro (`markup.ts`); Vue's literal `props` options carry `satisfies Record<Exclude<(typeof propNames)[number], "class">, unknown>`, so a prop added to or dropped from a core is a compile error (checked by renaming one). Astro renders the root from `iconElement` once and its children with the core's `serialize` (the root without attributes, minus `<svg>` and `</svg>`), not by slicing `renderToString`. `SvgElement` comes from the cores in React and Vue; Svelte's `?? defaultSprite` is gone. Tests that hard-coded sprite symbol ids now compare only the sprite URL; the bundle tests' "Legends"/"Snow Mana" markers became `ss-grad`/`ms-cost`, since sprite mode no longer bundles names.
15. **Verification.** `vp run -r build` (18/18), `vp check` on the four packages (no warnings or errors; repo-wide formatting and lint findings were all in the cores' and icon pipeline's in-progress files), `vp test` three times (686 passed each). Svelte's hydration `beforeAll` failed once in a scoped run under load and passed alone and in all three full runs.

### Docs review fixes

Fixes for an independent review of the docs site, each reproduced in a browser against the built site first; before and after screenshots are in the session's `docs-fix-shots` folder, not in the repository.

1. **Shared search: `tools/icon-search`** (`@mtgkit/icon-search`, private, Bumpy-ignored, `@mtgkit/source` condition like `tools/icon-pipeline`; `minisearch` from the catalog, the cores as dev dependencies for its tests). It is DOM-free and imports only MiniSearch's types, so each consumer decides when MiniSearch loads. Exports, stable for the Figma plugin:
   - `tokenize(text)`: the tokenizer. A slash or braces between a letter and a letter or digit join (`2/w`, `{2/W}`, `2w`; `W/U`, `wu`); a slash between digits is a fraction kept in the term as U+2044, so `1/2`, `{1/2}` and `½` are one term and no longer `12`; `∞` is a term of its own.
   - `searchOptions` and `indexOptions` (fields, stored fields, boosts code 6, notation 6, name 3, aliases 2, category 1, headings 1.5, text 0.5; prefix; fuzzy 0.25 over three letters; AND; an exact code ×4, guides ×0.8). Use as `new MiniSearch(indexOptions)`.
   - `runSearch(index, query, filter?)`: AND, then OR when AND finds nothing, with `filter` applied to both passes so the fallback is decided on what the caller shows. `isIcon` and `isGuide` are the two filters.
   - `iconDocuments(family, list, urlFor?)`: the search documents for a core's `sets` or `symbols` (ids `keyrune:leg`, `mana:w`), with aliases and notation. Also `notationFor(code, category)`, `aliasesByIcon(list)`, `costCategory`, and the types `SearchDoc`, `SearchHit`, `IconRecord`, `IconFamily`.
   - Tests: `src/__tests__/rankings.spec.ts` against both cores' real metadata: the Docs site 3 table (with `ravnica` compared as a set of six, since `rav` now ranks last), the typo pairs compared on their top three, plus `{∞}`, `∞`, `1/2`, `{1/2}`, `½`, `w/u`, `{W/U}`, `{2/W}`, `{T}`, and the guide-only fallback case.
   - The site uses it in `search-index.json.ts` (icon documents), `src/lib/icons.ts` (notation and aliases), and `src/scripts/search.ts` (options and `runSearch`); `src/lib/search.ts` is gone. Mana's `resolveSymbol` now reads notation (`{2/W}` → `2w`), the opposite direction, so `notationFor` stays.
2. **Search behaviour.** Pages without a sheet fill the field from `?q=` but search, and open the listbox, only when the field has focus; Escape, Tab and a click elsewhere close it. The combobox role, `aria-controls`, `aria-keyshortcuts` and the `/` hint are added by the script, and only where a listbox is used, so sheet pages and no-JS pages no longer announce one. On sheet pages the icon search decides its fallback on icons: "mana drain" now shows the mana icons, and a query that matches only guides says "No icon matches" with links to up to three guides. A failed index load shows "Search could not load" with a retry: above the sheet (the icons stay), or under the field elsewhere. Typing a search that hides the open icon replaces the history entry instead of pushing one.
3. **Without JavaScript.** A `<noscript>` note under the focused field and above the sheet says search needs script. The theme toggle and the `/` hint are hidden until their scripts run, the pattern the copy buttons already used. The dead snippet "Copy" button is gone: the format rule now targets `.snippet[data-format]` only.
4. **Exports.** The base colour nobody chose is written as `currentColor` in Copy SVG, the SVG download and the drag data URI (detected by giving the export's host a marker colour); a chosen ink, rarity colour or gradient is exported as chosen. The PNG is drawn in the light theme's ink unless a colour was chosen. A line under the actions says which applies. The PNG comment now says what the code does: 512 px to the icon's em, so a shadowed cost is 696 × 701.
5. **Weight.** The home page's showcase, each icon page's preview and the 404 icon render in inline mode (`keyruneIcon`/`manaIcon` in `src/lib/icons.ts` look the drawing up at build time), so those pages load no sprite; exports there read the inline paths. Measured on a local static server (all responses, uncompressed): home 8 requests / 1216 KB → 6 / 123 KB; an icon page 10 / 1026 KB (the sprite fetched twice) → 8 / 104 KB; `/icons/` 11 / 1822 KB → 11 / 1841 KB (sprite mode kept; the cores' sprites changed meanwhile). HTML gzipped: home 6.8 → 12.5 KB (inline paths), icon page 6.1 → 6.2 KB. Below 40rem the sheet has smaller cells, no inner gutter and the names out of sight (still the links' accessible names; the panel shows them), so at 375 px it is four columns, not two, and 29,700 px tall instead of 68,700 (both fully laid out).
6. **Structure and copy.** `Details.astro` takes `level`: `h1` on the icon page; in the browser the template uses `h4`, and `browser.ts` re-levels it as the panel moves (4 under a category, 3 in the newest-first list, 2 in search results). Category headings are opaque (`var(--bg)`, which follows the paper control). On narrow screens the toolbar's end fade is a sticky gradient painted over the controls instead of a mask, which had made the toolbar's own background transparent there. The family headings read "Set symbols" and "Mana and card symbols". The 404 icon is decorative. `Base.astro` lost its unused `canonical` prop; the canonical URL is the path without the query, and the comment says so (a static page cannot point `?icon=` views at the icon page). The home page's four features sit in one, two or four columns.
7. **`/icons/keyrune/con/`.** `public/_redirects` sends it (with and without the slash) to `/con_/` with a 301. `con` is the only code of either family that is a reserved Windows name. Checked with a local server that reads `_redirects`; Cloudflare itself is untested.
8. **Guides.** React, Vue, Svelte and Astro now state what was tested as their READMEs do; Next.js, React Router, Nuxt and SvelteKit are described as expected to work and not run. Also brought in line: Vue's reactive `provideSprites`, Svelte's `bind:ref`, the Astro integration leaving a user's own `public/` sprite alone, the prefixed sprite ids (`#ss-leg`, `#ss-leg-view`) in the Keyrune, rendering-modes and serving-the-sprites guides, `upstreamVersion`, and `resolveSymbol` reading notation. The core READMEs still showed unprefixed ids and `version` when this was written; the guides follow the code.

### Core review fixes

Fixes from an independent review of `@mtgkit/keyrune`, `@mtgkit/mana` and `tools/icon-pipeline`. Contract changes here supersede the API lists, sprite structure (Phase 2 item 4: ids are now family-prefixed) and the Mana sample markup above.

1. **Public API, both cores.**
   - `version` → `upstreamVersion` (and in `metadata.json`).
   - New: `serialize(element: SvgElement): string`, `propNames` (a readonly tuple of every prop key `iconElement` reads; a compile error when it drifts from the props type), `sharedDefs(): SvgElement` (every gradient once, in a zero-size `<svg class="ss-defs">` / `<svg class="ms-defs">`, for pages whose first inline gradient icon can be in `display: none`).
   - Sprite ids are prefixed with the family: `<symbol id="ss-leg">`, `<view id="ss-leg-view">`, `<symbol id="ms-w">`, `<view id="ms-w-view">`; `iconElement` writes `href="{sprite}#ss-leg"` and `#ms-w`, `icons.css` `url(sprite.svg#ss-leg-view)`. Gradient ids were already prefixed and are unchanged.
   - `title`: a finite number is used as its digits; an empty string, `null` or any other non-string is no title (decorative). Before, a number threw in Mana and `0` was dropped.
   - `metadata.json` no longer has `svgFiles` (build-time bookkeeping).
   - `svg/*.svg`: each layer's paint is a plain fallback attribute (`fill="currentColor"`, `fill="none"`) plus `data-role`, and the `env()`/`var()` paints move into a `<style>` (`[data-role="inner"]{fill:env(--ms-inner, var(--ms-inner, none))}`). Sprite and inline markup are unchanged.
   - `files` excludes `dist/**/*.map`, as Svelte does (the maps point at unpublished `src/`).
2. **Keyrune.**
   - `rarity`: `Rarity | RarityAlias | (string & {}) | undefined`, case-insensitive (`"M"`, `"Mythic"`); `special`, `bonus` and anything else is no rarity (upstream has no colour for them). `resolveRarity(rarity: string | undefined)`.
   - `set`: `SetCode | (string & {}) | undefined` (the key stays required); `resolveSet(code: string | undefined)`; a number is read as its digits.
   - `keyrune.css` no longer sets `height`/`width` that beat a caller's own on the `<svg>`.
   - `sets` is no longer pulled into a bundle that only renders: sprite mode reads a generated `drawings` table (code → viewBox width, alias → icon), and `resolveSet` builds its map on first use.
3. **Mana.**
   - No longer exported: `boxes`, `numerals`, `Part`, `CostLayout`, `LoyaltyLayout`. `SymbolInfo` is `{ code, name, category, icon, viewBox, layers }`: `width`, `cost` and `loyalty` moved to an internal generated `layouts.ts`, so `iconElement` bundles no symbol names. `metadata.json` likewise drops `boxes` and each symbol's `width`, `cost` and `loyalty`.
   - `symbol`: `SymbolCode | (string & {}) | undefined` (key required); `resolveSymbol(code: string | undefined)`; a number is its digits.
   - Card notation in `resolveSymbol` and `symbol`, any case: braces stripped (one symbol only), a slash between digits becomes `-` (`1/2` → `1-2`, not `12`), other slashes dropped (`{W/U}` → `wu`, `{2/W}` → `2w`, `{G/W/P}` → `gwp`), and braced names that are not codes map to theirs: `{T}` → `tap`, `{Q}` → `untap`, `{A}` → `acorn`, `{PW}` → `planeswalker`, `{∞}` → `infinity`, `{½}` → `1-2`. No symbol: `{HW}`, `{HR}` (half mana is the `half` prop), multi-symbol strings (`{W}{U}`).
   - With `ms-duo`, a split cost's second glyph is left out in sprite mode as inline mode's paint hides it, matching upstream (`.ms-duo::after { content: "" }`, checked in Chromium). The generator also maps a cost's glyphs to layers by occurrence, so a split Phyrexian cost's second glyph is its second layer.
   - `ability-the-ring-tempts-you` is named "The Ring Tempts You" (upstream's page says "Your"); like the `+10` loyalty fix, `generate` throws once upstream no longer has the typo.
4. **Pipeline.** `param` and `renderPaths` are no longer exported; `viewId(prefix, code)` stays exported (Mana's `icons.css` uses it). `pathBounds` reads compact arc flags (`a5 5 0 0110 0`) and throws on unreadable data; `assertBounds` throws when a bound is not finite. `writeFiles` writes everything before deleting stale files. The generators throw on an upstream selector naming their prefix that they do not read (Mana's allowlist: `span.ms-half`, `span.ms-half > .ms-cost`, `.ms-level > span`, `.ms-defense-print::marker`) and on layout properties they ignore taking a value that is not the known no-op. The `import.meta.main` gates became `resolve(process.argv[1] ?? "") === import.meta.filename`, which works on Node 24.0 (`import.meta.main` needs 24.2); `packages/beleren/scripts/generate.ts` still uses `import.meta.main` and was out of scope.
5. **New selector forms** (for the Figma plugin's `cascade.ts`, which throws on unknown forms): `svg.ss:not([width])`, `:where(.ss:not(svg))` (now carrying `height` and `width`), `.ss.ss-fw:not([width])`, `svg.ss-defs`, `svg.ms-defs`. In `svg/*.svg` only (not the stylesheets): `[data-role="…"]`.
6. **Not changed.** Mana's unknown symbol with `half` keeps its 691.2-wide empty box: upstream's `.ms-half` gives the element its width whatever the symbol, and the CSS image mode does the same. Mana's `.ms-ci` sets `width` and `height` on the `<svg>` too, deliberately: a colour indicator has no glyph, so its size can only come from CSS.

### Shared gradient defs

Finishes "Framework review fixes" item 12 and "Core review fixes" item 1's `sharedDefs()`: each framework package renders it.

1. **API, the same in all four.** `KeyruneDefs` and `ManaDefs`, exported from `@mtgkit/react` (both entries: `react-server` resolves `dist/server.mjs`, which re-exports the same two components, since they read no context), `@mtgkit/vue`, `@mtgkit/svelte` and `@mtgkit/astro`, with a `DefsProps` type (the package's `<svg>` attributes). No props of their own: attributes go on the root `<svg>`, the caller's class is appended to the core's `ss-defs`/`ms-defs` (which keeps it out of the layout), other attributes win over the core's. No ref. Two components rather than one so a page that uses one family bundles only that core. Rendered through each package's own path: React `toReact` (`renderDefs` in `svg.ts`), Vue `render` with Vue's own attribute fallthrough (no runtime props), Svelte `Svg.svelte`, Astro `children()` from `markup.ts`. Vue's `mtgkit` plugin does not register them (and `@mtgkit/vue/global` does not type them); the READMEs say to import them.
2. **Tests.** SSR output equals `serialize(sharedDefs())` after each package's normalisation, and the class is appended; React checks the server entry exports the same functions; React, Vue and Svelte mount them in happy-dom (every element in the SVG namespace) and hydrate them in their existing hydration tests with no warnings or new nodes; React, Vue and Svelte bundle `KeyruneDefs` alone and `ManaDefs` alone and find neither the other family's `*-defs`/`*-grad` ids nor either sprite URL (React measured 2.8 KB / 0.9 KB gzipped and 1.4 KB / 0.7 KB). Astro has no bundle test (its components ship no client JavaScript). Vue's `templates/Local.vue` and Astro's `fixtures/Types.astro` type-check their use and reject an icon prop on them.
3. **Real browsers**, once, by script (`playwright-core` from the npx cache; not a repository test): pages rendered with the built `@mtgkit/react`, white text, counting non-white pixels of one visible icon after a copy inside `display: none`. Chromium / Firefox: Keyrune inline mythic gradient 0 / 0 without `KeyruneDefs`, 3146 / 3184 with (the same as with no hidden copy); Mana `ms-mechanic` 0 / 0 without, 3991 / 4082 with; Mana `ms-duo ms-duo-color ms-grad` 1764 / 1817 without (the inner layer missing), 5862 / 5913 with (the same as the baseline). A sprite-mode gradient icon after a hidden inline copy paints 3146 / 3184 either way, so sprite mode is unaffected. WebKit was not tested.
4. **Docs.** The four READMEs and the four framework guides have a "Gradients in hidden content" section; the rendering-modes guide's "it does not matter which one the page uses" is corrected. The site itself is not affected: its only inline gradient icons are the home page's showcase, all visible at 1280 and 375 px wide; the icon browser is in sprite mode, and an icon's own page has no gradient controls. `Base.astro` is unchanged. The Keyrune and Mana guides' export tables still omit `serialize` and `sharedDefs` (out of scope here).
5. **Beleren's gate** is now `resolve(process.argv[1] ?? "") === import.meta.filename`, as the cores'; `vp run --filter @mtgkit/beleren generate` ran and rewrote its 13 files byte-identical.

### CSS layers and theme tokens

The cores' stylesheets now sit in a cascade layer and read theme tokens, so a consumer can override any rule with a plain one and re-theme the colours from any ancestor. Nothing was published before this, so it changes the stylesheet contract freely; it supersedes the docs site's `icons` layer (see "Docs site" above).

1. **One layer.** `keyrune.css`, Keyrune's `icons.css`, `mana.css` and Mana's `icons.css` are each the licence notice, then every rule, in its old order and specificity, inside one `@layer mtgkit { … }` (the `@supports (link-parameters: …)` branch included). The packages' internal cascade is unchanged, and the `:where()` wrappers stay. Any unlayered author rule beats the package, however unspecific and wherever it loads; so does an unlayered reset (`svg { display: block; }` makes icons block boxes, `* { margin: 0; }` removes `ms-half`'s margin). Consumers whose CSS is layered (Tailwind 4) name the layer in their order statement, `@layer theme, base, mtgkit, components, utilities;`, or it lands wherever it is first declared; `@import "@mtgkit/keyrune/css" layer(vendor);` nests it as `vendor.mtgkit`. Each generator has a `layered(notice, rules)` helper; Keyrune's `icons.css` comes from the pipeline's `renderIconsCss`, whose notice line `generate.ts` strips (asserting it is there) before wrapping.
2. **Theme tokens.** Read as `var(--token, <upstream colour>)` at the use site and never declared, so `:root`, any ancestor or the icon can set them. Keyrune: `--ss-rarity-common`, `-uncommon`, `-rare`, `-mythic`, `-timeshifted`, `-foil`, read by `.ss-<rarity> { color }` and the linked-parameters branch's `--ss-color`. Mana: `--ms-cost-w` … `-g` for the five colours' cost circles (`.ms-cost.ms-w, .ms-cost.ms-wp { --ms-cost: var(--ms-cost-w, #f0f2c0); }`), mapped by matching each symbol's upstream circle colour to the five colours' own (untap keeps `#111`), and upstream's split palette `--ms-mana-w` … `-c`, no longer declared on `.ms` (where no ancestor could set it) but given upstream's colour as the fallback wherever upstream's split rules read it. Generic costs already read `--ms-cost` with upstream's grey, so an ancestor's `--ms-cost` themes them, and a coloured cost keeps its own. Rarity gradients, duo and border colours, shadow, loyalty and colour indicators have no tokens: a plain rule overrides them. `paints.ts` is unchanged.
3. **Gradients.** Pointing `--ss-fill` at a page's own paint server with a rule on the icon replaces a rarity gradient in inline mode (Chromium, Firefox, WebKit). In sprite mode Chromium and Firefox resolve `url(#id)` against the sprite file and draw nothing; WebKit used the page's. CSS image mode's gradient is the icon's `background`.
4. **Figma plugin.** `cascade.ts` reads `@layer mtgkit { … }` as unlayered rules, which is exact while the whole stylesheet is inside it, and throws on a stylesheet that mixes layered and unlayered rules; other `@layer` blocks still throw. Its resolver already followed `var()` fallbacks, so the concrete colours are unchanged.
5. **Docs site.** `global.css` imports both stylesheets plainly, and every order statement reads `@layer reset, tokens, mtgkit, base, components, utilities;` (nothing else was in `icons`). Full-page screenshots of the home page, both icon indexes, `/icons/keyrune/leg/` and `/icons/mana/w/`, light and dark, were identical before and after in Chromium, Firefox and Playwright's WebKit build on Windows.
6. **Tests.** Each core checks that its two stylesheets are the notice plus exactly one top-level `@layer mtgkit` block, and that every token is mentioned only as a `var()` read whose fallback is upstream's colour (Mana reads the expected colours from upstream's CSS by regex; Keyrune through `readRarities`). The replayer's tests cover the layer and the mixed-sheet refusal. 707 → 716 tests.
7. **Real browsers**, by script (Playwright 1.65 from a scratch install; not a repository test): one page with Keyrune rare and rare-gradient, Mana W, WU, 2 and W-half icons in sprite, inline and CSS image mode, measured by computed style and element-screenshot pixel counts, in Chromium, Firefox 159 and WebKit 27.2 (not Safari). Unlayered `.ss-rare { color: red }` and `svg { vertical-align: baseline }` loaded before the package won in every mode (and lost against the old unlayered stylesheet); the resets above applied; tokens set on an ancestor, on `:root` under a class and on the icon coloured every mode; with none set, the colours were upstream's; the Tailwind-style order statement and the `layer(vendor)` import behaved as described. The linked-parameters branch is still untested (no browser implements it), and no real Tailwind 4 build was tried.
8. **Docs.** Both core READMEs and the Keyrune and Mana guides have "Cascade layer" and "Theme tokens" sections; getting started says where the stylesheets are first imported that they live in `mtgkit`; the migration guide lists the layer as a breaking change.
9. **Not done.** There is no unlayered copy of the stylesheets for sites whose reset cannot be layered; the layer is the only form shipped.

### Owner decisions and the new repository

The owner's answers of 2026-12-09 to the questions the earlier amendments left open, and what changed because of them.

1. **Repository.** The work goes to a new repository, `Saeris/mtgkit`, under the owner's account and not a GitHub organisation; `Saeris/react-keyrune` and the other absorbed repositories stay as they are and are archived. Every `repository` and `bugs` field, README and guide link, badge and workflow guard names `Saeris/mtgkit` (35 files), and "What Only a Human Can Do" in `AGENTS.md` is rewritten for it: no move and no branch rename, `--repo Saeris/mtgkit` for fledgling, and `BUMPY_GH_TOKEN` stated as a repository secret, because the `version-pr` job that reads it does not run in the `publish` environment. The new repository starts from one commit on `main` rather than this repository's 2018 history.
2. **Licences.** Option (a) of "Release readiness": the `license` fields stay `MIT`, and each package's `LICENSE.md` goes on saying which parts the MIT License does not cover. `@mtgkit/beleren` is published as it is, with no further statement. The full GPL-3.0 and OFL-1.1 texts are still not in the tarballs.
3. **Versions, data and Node.** First release `0.1.0`; Scryfall stays the source of set names and dates; the Node floor is the current LTS line, so `engines.node` stays `>=24.0.0` and Node 22 is not supported.
4. **Lexicons.** Nothing is registered until the owner is confident in the design; before that the lexicons are tried in a sandbox inside Terrarium. `packages/lexicons` (the proposal and its research reports) is not in the public repository: both describe the internals of a private repository of the owner's, so the folder stays on disk only, listed in `.git/info/exclude`, until the owner has decided what to publish. Its row left `CONTRIBUTING.md` with it.
5. **Figma plugin.** The owner ran it in the Figma desktop app and it works. Two things stood out and are changed: the grid's scrollbar is a thin translucent thumb in `--figma-color-icon-tertiary` on no track (`scrollbar-width`, `scrollbar-color`), and the size field has no stepper buttons (`appearance: textfield`; the arrow keys still step). Figma has no scrollbar or number-field primitive to copy, so both are approximations. Publishing stays manual: there is still no official publish API, and the community tool that drove Figma's private one (`parrot-figcd`) was archived in January 2026.
6. **Local paths.** The reference table at the top of this file named folders on the machine the plan was written on; they now read `<scratchpad>/…`.

### Release notes and announcements

The owner's direction of 2026-12-10: publish each release's changelog on the docs site as a [standard.site](https://standard.site) publication, announce it from the mtgkit.dev Bluesky account in CI, and use this repository to prototype a Bumpy integration with [release.software](https://release.software), to be rolled out to the owner's other projects once stable.

1. **One page per release run, keyed by date.** The packages version independently, so a release is everything Bumpy stamped with one date: `mtgkit.dev/releases/YYYY-MM-DD/`. Two runs on one day share a page and one post.
2. **Everything derives from the changelogs.** `tools/releases` (`@mtgkit/releases`) parses the `CHANGELOG.md` files Bumpy writes, groups them by date, merges an entry that several packages share into one change, and builds the page's Markdown, the standard.site records and the post. The docs site loads it as a content collection; `scripts/announce.ts` runs the same module. Nothing is handed over from the release run, so the two cannot disagree, and the module's tests generate their changelogs with Bumpy's own formatter so a format change fails them.
3. **Record keys are derived, not minted.** The document's key is the TID of the release date's first microsecond and the publication's is a constant, so the page carries its record's address (`<link rel="site.standard.document">`, `/.well-known/site.standard.publication`) before the record exists, and a re-run writes to the same records.
4. **The `announce` job** runs after a successful publish, or by hand with a date. It checks every version is on npm, writes the publication and document records, waits for the deployed page to show the release, posts once (it looks for an earlier post linking to the page first), stores the post on the document, and then writes the release.software records of item 6. It is the only job with `BSKY_APP_PASSWORD`, installs nothing and runs the script with plain Node, so no dependency's code runs beside a credential that can post as the account. An app password cannot be scoped to collections.
5. **Highlights** are authored with the change: a `<!-- highlight: … -->` comment in the bump file's body, which survives into the changelog unseen. The page lists them first and the post is made of them, trimmed by code to Bluesky's 300 graphemes with a count of what was left out; with no highlights the post lists the versions. No model runs at publish time. The comment is a stopgap for Bumpy 1.19, which rejects any reserved frontmatter key but `$changelog` and deletes bump files at version time: the integration to propose upstream is a highlight field that Bumpy carries into the changelog.
6. **release.software records** (`tools/releases/src/software.ts`), written after the post so that they can delay only themselves. Project record keys cannot hold `@` or `/`, so a package's project is its unscoped name (`keyrune`) under a parent project `mtgkit`, which has no versions of its own. Per version: a manifest (created once, never rewritten) whose artifacts are a `gitRevision` and an `httpArtifact`, as the specification's author advised on 2026-12-10; a version keyed `keyrune:0.1.0` whose changelog is the release page's document; and the channel `keyrune:latest`, moved only to a package's newest version. The tarball is downloaded and checked against npm's integrity hash before its CID is recorded, and the commit comes from npm's provenance statement for those same bytes (its signature is not verified; the tag in `ref` is the one Bumpy pushes and is not checked). Keys follow the published lexicons (colon separators, a channel's `name`); stream.place's live records still use an earlier draft (dot separators, `channel`). Not done: there is no shared artifact fragment for npm packages yet (the author is open to a proposal), so nothing in a manifest names the npm package beyond the tarball's address; bulletins, where the announcement post would be listed as a document, were unmerged on 2026-12-10.
7. **Artwork is generated in the repository.** The Figma Community listing images, the Bluesky banner and the site's social card come from `scripts/images` (`vp run figma-listing`, `vp run bluesky-banner`, `vp run social-card`): React elements drawn by [takumi](https://takumi.kane.tw), no browser, with Beleren from the workspace and Inter from Fontsource so they render the same everywhere. takumi does not apply the cores' stylesheets inside an SVG, so each icon's paints are resolved first with the Figma plugin's stylesheet replay (`cascade.ts`), and each icon is drawn in a viewBox enlarged by a tenth so cost shadows are not clipped. The plugin-window screenshots in the listing slides are committed inputs (`plugins/figma/listing/ui`), still the UI in a browser stub and not Figma itself. The site has one social card, `docs/public/og.png`; the script takes a list, so a page that needs its own is one entry and the layout's existing `image` prop.
8. **Not verified:** the job against the real account, which first runs on the next release or a manual run for `2026-12-10`; that includes how the account's server takes the release.software records, whose keys contain a colon. The extensionless `/.well-known/site.standard.publication` file is served as text by a local `wrangler dev` (the `_headers` rule), and the artifacts of the 0.1.0 packages were read from npm with the job's own code.
