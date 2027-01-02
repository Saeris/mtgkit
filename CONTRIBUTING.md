# Contributing to mtgkit

Thank you for helping. This guide covers how the repository is laid out, how to build, check and test it, how the icon assets are generated and kept in step with upstream, and how changes get released. If you work with a coding agent, point it at [`AGENTS.md`](./AGENTS.md) as well: it holds the house rules both of you follow.

## Prerequisites

- [Node.js](https://nodejs.org) 24 or later.
- [Vite+](https://viteplus.dev/guide/) (`vp`), installed globally. It wraps the package manager, Vite, Vitest, Oxlint, Oxfmt and tsdown in one CLI, and picks up the Yarn release pinned in `package.json` and `.yarn/releases` by itself, so you do not install Yarn separately.
- Recommended editor extensions are listed in [`.vscode/extensions.json`](./.vscode/extensions.json): Vite+, Astro and Svelte.

Run everything through `vp` (`vp install`, `vp check`, `vp test`, `vp run <task>`), not through `yarn` or `npm` directly. The exception is `yarn bumpy`, below.

## Getting started

```sh
vp install        # install dependencies (again after every pull that changes yarn.lock)
vp run build      # build every workspace, in dependency order
vp check          # format, lint and type-check
vp test           # run every workspace's tests
```

Build before you trust `vp check`. The type-aware linter reads other workspace packages through their built `types`, and an unbuilt package does not fail the check: its types quietly become `any`. CI builds everything first for the same reason.

`vp check --fix` applies the formatter's and linter's fixes; run a plain `vp check` afterwards. The bar is zero errors and zero warnings, fixed in code rather than silenced.

## Layout

| Folder                   | Workspace               | Published | What it is                                                                                                           |
| ------------------------ | ----------------------- | --------- | -------------------------------------------------------------------------------------------------------------------- |
| `packages/keyrune`       | `@mtgkit/keyrune`       | yes       | Set symbols core. Its assets are generated into `src/generated`.                                                     |
| `packages/mana`          | `@mtgkit/mana`          | yes       | Mana and card symbols core, the same way.                                                                            |
| `packages/react`         | `@mtgkit/react`         | yes       | React components.                                                                                                    |
| `packages/vue`           | `@mtgkit/vue`           | yes       | Vue components.                                                                                                      |
| `packages/svelte`        | `@mtgkit/svelte`        | yes       | Svelte components.                                                                                                   |
| `packages/astro`         | `@mtgkit/astro`         | yes       | Astro components and integration.                                                                                    |
| `packages/beleren`       | `@mtgkit/beleren`       | yes       | The Beleren font, generated from the TTFs in `fonts/`.                                                               |
| `packages/lexicons`      | `@mtgkit/lexicons`      | yes       | The deck record's lexicon, as Valibot schemas. Its Lexicon JSON is generated into `src/generated`.                   |
| `packages/arena`         | `@mtgkit/arena`         | yes       | MTG Arena's decklist text, and its translation to and from deck records.                                             |
| `packages/formats`       | `@mtgkit/formats`       | yes       | Format legality of a decklist.                                                                                       |
| `packages/decklist-tile` | `@mtgkit/decklist-tile` | yes       | Decks on a PDS, a view of one, and a Web Tile that shares it.                                                        |
| `packages/scrykit`       | `@mtgkit/scrykit`       | yes       | A client for Scryfall's API, and the dataset: a private card index in R2, rebuilt daily by `cards.yml`.              |
| `apps/upkeep`            | `@mtgkit/upkeep`        | no        | Upkeep, the deck app (Void), deployed to Cloudflare Workers by hand.                                                 |
| `tools/icon-pipeline`    | `@mtgkit/icon-pipeline` | no        | Build-time tooling the cores' generators share.                                                                      |
| `tools/releases`         | `@mtgkit/releases`      | no        | Release notes from the changelogs, for the site's release pages and the announce job.                                |
| `docs`                   | `@mtgkit/docs`          | no        | The [mtgkit.dev](https://mtgkit.dev) site (Astro), deployed to Cloudflare Workers.                                   |
| `plugins/figma`          | `@mtgkit/figma`         | no        | The Figma plugin. Released as a zip on GitHub, published to the Figma Community by hand.                             |
| `scripts`                | none                    | no        | Repository scripts: the publish and announce commands, the logo and image generators, the `@mtgkit/source` resolver. |
| `lean`                   | none                    | no        | The rules of deck construction, stated and proved in Lean 4, outside the Yarn workspace. See its README.             |

Each workspace has its own `vite.config.ts` with its tasks and its `test` block; formatting and lint rules come from the root `vite.config.ts` only. Workspace packages depend on each other with `workspace:` ranges, and inside the repository they resolve to each other's TypeScript source through a private `@mtgkit/source` export condition, so tests and the docs site never need a `dist`.

## Tasks

Tasks live in the `run.tasks` of each `vite.config.ts` (or a workspace's `package.json` scripts). From the repository root:

| Command                                     | What it does                                                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `vp run build`                              | Builds every workspace in dependency order (`vp run -r build`).                                                                |
| `vp run generate`                           | Regenerates both cores' `src/generated` from their pinned upstream packages, and Beleren's output. No network.                 |
| `vp run logo`                               | Rewrites `docs/public/logo-light.svg` and `logo-dark.svg` from the Keyrune core and the Beleren font.                          |
| `vp run figma-listing`                      | Rewrites the Figma Community listing images in `plugins/figma/listing` (`scripts/images/figma-listing.tsx`).                   |
| `vp run bluesky-banner`                     | Rewrites the Bluesky profile banner, `.github/assets/bluesky-banner.png` (`scripts/images/bluesky-banner.tsx`).                |
| `vp run social-card`                        | Rewrites the site's social card, `docs/public/og.png` (`scripts/images/social-card.tsx`).                                      |
| `vp run discord-emoji`                      | Rewrites the mana-cost emoji for the Discord application, `.github/assets/discord-emoji` (`scripts/images/discord-emoji.tsx`). |
| `vp run dev`                                | Every workspace's watch mode at once. Usually you want one: `vp run --filter @mtgkit/docs dev`.                                |
| `vp test --project @mtgkit/react`           | One workspace's tests.                                                                                                         |
| `vp run --filter @mtgkit/keyrune sync-sets` | Refreshes Keyrune's set names and release dates from Scryfall's API. The only task that needs the network.                     |

What each workspace's `build` runs:

- The cores, React, Vue and the icon pipeline: `vp pack` (tsdown). Vue type-checks first with `vue-tsc --noEmit`, which also checks its `.vue` template tests.
- Svelte: `svelte-check --fail-on-warnings`, then `svelte-package`.
- Astro: `astro check`. The package ships its `.astro` and `.ts` source, so there is nothing to compile.
- Beleren: its generator, which rewrites the committed CSS and font files from `fonts/`.
- Docs: `astro check`, then `astro build`.
- Figma: the sandbox and UI builds, then the manifest, into `plugins/figma/dist`.

`vp check` cannot read `.svelte`, `.vue` or `.astro` files, so those type checks only run in the builds above.

## The icon pipeline

Nothing in a core's `src/generated` is written by hand. Each core's `scripts/generate.ts` reads its upstream package from `node_modules` (the pinned `keyrune` and `mana-font` devDependencies) and writes, through `tools/icon-pipeline`:

- the icon data modules behind the `./icons` entry, one named export per icon;
- the sprite sheet, `sprite.svg`, and one file per icon in `svg/`;
- the stylesheet (`keyrune.css` or `mana.css`) and the class-per-icon `icons.css`;
- `metadata.json` and `metadata.ts`;
- the upstream licence statement (`KEYRUNE-LICENSE.md`, `MANA-LICENSE.md`).

Geometry comes from upstream's SVG font, which is complete where its `svg/` folder is not; layers, colours and layout are replayed from upstream's stylesheets. The generators throw on anything they cannot model, so a new upstream construct fails loudly instead of rendering wrong. `PLAN.md` records why each choice was made.

Generated files are committed, so a change to a generator or an upstream release shows up as a reviewable diff, and someone who only uses the packages never runs a generator. The root formatter and linter skip `packages/*/src/generated`.

To change a generator, edit it (or `tools/icon-pipeline`), run `vp run generate`, and commit the generator and its output together. The tests fail if the committed output is stale.

## Syncing with an upstream release

When Keyrune or Mana publishes a new version:

1. Raise the pinned version of `keyrune` in `packages/keyrune/package.json` (or `mana-font` in `packages/mana/package.json`) and run `vp install`. If your Yarn configuration has an age gate (`npmMinimalAgeGate`), a version newer than the gate is refused until it is old enough.
2. For Keyrune, run `vp run --filter @mtgkit/keyrune sync-sets` so new sets get their Scryfall names and release dates.
3. Run `vp run generate`. If a generator throws, upstream has added something it does not model yet: extend the generator rather than editing the output.
4. Read the diff of `src/generated`: new icons, changed paths, new classes or colours. Update the counts and version the core's README quotes.
5. Run `vp run build`, `vp check` and `vp test`, look at a few new icons on the docs site (`vp run --filter @mtgkit/docs dev`), and add a bump file for the core (a minor bump for new icons).

## Tests

Tests are Vitest, one project per workspace, configured by the `test` block of the workspace's `vite.config.ts`, with test files under `src/**/__tests__` or beside the code as `*.spec.ts`. The shared lint wants each test inside a `describe`, written with `it` (not `test`), with a lower-case title.

What a test is for matters more than how many there are: test the reason the behaviour exists, so the test fails when that reason is broken. The component packages' main tests are parity tests: each component's server-rendered markup must equal the core's `renderToString` for the same props, across every prop and both rendering modes. Add a props combination there when you add a prop or fix a rendering bug.

If you use [Wallaby](https://wallabyjs.com), it gives the same results as `vp test` and much faster; `AGENTS.md` describes its workflow.

## Versioning and releases

Releases are made with [Bumpy](https://bumpy.varlock.dev). A change that should reach npm comes with a bump file: a markdown file in `.bumpy/` that names the packages it changes, the bump level for each, and the changelog entry.

```sh
yarn bumpy add                       # interactive
yarn bumpy add --packages "@mtgkit/react:patch" --message "Fixed …" --name "fix-react-ref"
yarn bumpy add --empty --name "docs-only"   # a change that releases nothing
```

Or write one by hand:

```markdown
---
"@mtgkit/keyrune": minor
"@mtgkit/react": patch
---

<!-- highlight: ✨ The set symbols of Keyrune 3.20 -->

Added the symbols of Keyrune 3.20.0.
```

- `major` for a breaking change, `minor` for new features, `patch` for fixes; `none` records a change without a release. While the packages are on `0.x`, a minor release can contain breaking changes; say so in the entry.
- List only the packages you changed. Bumpy works out the rest: when a core's new version falls outside the range a framework package depends on (any `0.x` minor does), it bumps that package too.
- The body goes into every listed package's changelog. Write it for the people who use the package.
- Keep the bump file up to date as the pull request changes, and use one bump file per logical change.
- A change worth announcing gets a highlight: a `<!-- highlight: … -->` comment in the body with one short line, emoji welcome, written the way you would tell someone about it. The release page lists the highlights first and the Bluesky post is made of them; changes without one are counted ("3 more changes"). The comment is invisible in the changelog. Leave it out for fixes and housekeeping.

When bump files reach `main`, the release workflow opens (or updates) a "Versioned release" pull request with the new versions and changelogs. Merging it publishes every package whose version changed, through npm trusted publishing, and creates the git tags and GitHub releases. `scripts/npm-publish.mjs` builds each package with the workspace packages it depends on, packs it (which turns `workspace:^` into a caret range on the dependency's new version) and publishes it, unless that version is already on npm.

Each day's releases get a page on the site, [mtgkit.dev/releases](https://mtgkit.dev/releases/), built from the packages' changelogs by `tools/releases`. After a publish, the workflow's `announce` job (`scripts/announce.ts`) writes the page to the mtgkit.dev AT Protocol account as a [standard.site](https://standard.site) document and posts it to Bluesky, once the site has deployed the page. It then records each published version as [release.software](https://release.software) records on the same account: a project per package (its name without the scope, under the parent project `mtgkit`), a manifest holding the npm tarball's content hash and the commit npm's provenance names, a version pointing at that manifest and at the release page's document, and the package's `latest` channel. `node scripts/announce.ts --dry-run` prints the records and the post for the newest release without writing anything (the manifests excepted, which need the tarballs). The job can be run again, or by hand for an older release (the Release workflow's `announce` input takes its date): it overwrites the records in place, does not post a release twice, leaves a version that is already recorded alone, and does not move `latest` back to an older version. Two releases on one day share a page and one post.

The docs site deploys through Cloudflare Workers Builds from `docs`. The Figma plugin is released separately: pushing a tag such as `figma-v1.0.0` attaches `plugin.zip` to a GitHub release (see [`plugins/figma/README.md`](./plugins/figma/README.md)).

## Pull requests

- Branch from `main` and keep the change to what it is about.
- Run `vp run build`, `vp check` and `vp test` before you push; CI runs the same on Node 24, the current LTS and the latest release.
- Include a bump file, or an empty one if nothing is released.
- Update the README and the docs guide of any package whose behaviour you change.
- Write prose (Markdown, comments, commit messages) as one line per paragraph and let the editor wrap it.
