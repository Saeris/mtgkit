# Building the Figma plugin

This workspace began as the user's [figma-plugin-template](https://github.com/Saeris/figma-plugin-template), ported into the monorepo: the repository's root `AGENTS.md` and `PLAN.md` still apply, and paths here are relative to `plugins/figma`. The hard wiring is done; your job is to build the plugin on top of it. Read this before writing code — it captures the patterns we landed on and the toolchain subtleties that are easy to trip over. For task-specific depth, the `.claude/skills/figma-plugin-*` skills load on demand; the template repository's `SPEC.md` captures the full decision log; this folder's README is the human-facing intro.

## The two-thread mental model (get this wrong and nothing works)

A plugin is **two isolated contexts that share no runtime** — only a message channel:

- **`src/main/` (sandbox)** has `figma` + `__html__`, **no DOM/`window`/`fetch`**. Runs in QuickJS (ES2020). Builds to `dist/code.js`. Put document reads/writes here.
- **`src/ui/` (iframe)** has the DOM + React, **no `figma`**. Builds to the single inlined `dist/index.html`. Put rendering here.

`figma is not defined` means UI code touched `figma`; `document is not defined` means sandbox code touched the DOM. Move it to the right thread and talk over the bridge.

## How to extend the plugin

**Never hand-roll `postMessage` or a `msg.type` switch.** Everything goes through the typed bridge in `src/ipc/`:

1. Declare the API in **`src/ipc/contract.ts`** — `Procedures` (request→reply the UI `call`s) and `Events` (push the main thread `emit`s). This is the single source of truth; the bridge/transport/signals are all generic over it.
2. Handle procedures / emit events in **`src/main/code.ts`** via `bridge.handle(...)` / `bridge.emit(...)`.
3. Consume in **`src/ui/`** via `bridge.call(...)` and `bridge.on(...)`; wrap pushed state with `eventSignal` + `useSignal`, and async reads with `asyncSignal`.

Types flow end-to-end from the contract — a wrong name/payload is a compile error. **Do not edit `transport.ts`/`bridge.ts`/`channel.*` to add a feature** — only `contract.ts` + the two thread entries. Touch the bridge internals only to change the transport mechanism itself.

### Conventions that are load-bearing

- **Only structured-clonable data crosses the bridge.** No functions, class instances, or Figma node objects — pass ids/plain data, re-resolve nodes in the sandbox.
- **`documentAccess: "dynamic-page"`** is set, so use the **async** `figma.*` API (`getNodeByIdAsync`, `loadAllPagesAsync`) for anything off the current page.
- **The two type-erasure casts in `bridge.ts`/`transport`** (each marked with a documented `oxlint-disable`) are the intentional `unknown`→contract seam. If you find yourself adding `as` casts elsewhere in `src/ipc`, you're probably working around the contract instead of extending it — stop and reconsider.
- **`using` is safe in the UI; in the sandbox** `code.ts` calls `installDisposeShim()` first, but prefer plain `const off = …; off()` there if unsure.
- **Theme with `--figma-color-*` variables only** (no hard-coded colors); the vendored `src/ui/components/` are the seed set. Before adding a component library, read the `figma-plugin-ui-theming` skill: parts of the leading option are not MIT licensed.

## Toolchain subtleties (Vite+ `vp`)

- **Build/dev are `run.tasks` in `vite.config.ts`, NOT `package.json` scripts.** Bare `vp build` runs a single raw Vite pass; the orchestrated two-pass build is **`vp run build`** (`build:main` → `build:ui` → `manifest`). Same for `vp run dev`. A task name can't exist in both `package.json` and `vite.config.ts`.
- **One mode-branched config, not two files.** `vite.config.ts` is `defineConfig(({ mode }) => …)`: `--mode main` → `dist/code.js` (lib/IIFE), `--mode ui` → `dist/index.html` (`viteSingleFile`, everything inlined). **`vp test` runs with `mode === "test"`** — keep the test/base branch free of the UI `root`, or Vitest won't find `src/__tests__`.
- **Lint, format and type checks come from the root.** `vp check` runs from the repository root with the root `vite.config.ts`; this workspace's config carries only tasks, build modes and its test project. The template's `lint` task (which `build` depended on) is gone for that reason. The root `tsconfig.json` excludes `plugins`, so `src/main` and `src/ui` are type-checked under their own `tsconfig.json`, which extend the root one.
- **A `command` array runs in sequence, like `&&`.** A watcher in that array never lets the next command start, which is why `dev` uses `vp run --parallel`.
- **A task's `input` and `output` go under `cache`.** Vite Task won't load the graph otherwise.
- **Dependencies may be age gated by global package manager settings.** When bumping, pick the highest **non-quarantined** version (`vp add` fails loudly on a quarantined one — step down a patch).
- **`@vitejs/plugin-react` needs a `vite` specifier** even though Vite+ vends Vite internally — hence `"vite": "catalog:"` in `package.json`. Don't remove it.
- **`@saeris/configs` has a rule conflict** (`promise-function-async` vs. `require-await`) for thin promise-returning wrappers. The template relaxed `require-await`; the root lint config does not, and the ported IPC layer passes without it. If a new thin async wrapper trips it, add a `require-await` override scoped to `plugins/figma/**` in the root `vite.config.ts` rather than fighting it per function.
- **Run `vp check --fix` then a plain `vp check`** to confirm; the success bar is **0 errors and 0 warnings** (we resolved warnings rather than suppress them — match that).

## Dependencies already installed

So the plugin can be built without touching the lockfile: both cores (`workspace:*`, bundled into the plugin, so the manifest needs no network access), `minisearch` (the catalog version the docs site uses) for search, and `@tanstack/react-virtual` for the virtualised icon grid (headless, so the grid's markup, keyboard navigation and `--figma-color-*` styling stay ours; row virtualisation with one row per line of icons covers ~800 icons).

## Testing

Figma has no headless runtime, no test API, and no way to start a plugin automatically, so CI can't run a plugin against real Figma. Tests cover what can run without it:

- **`src/__tests__/contract.spec.ts`** proves the bridge's guarantees over a fake `Channel` pair.
- **`src/main/__tests__/code.spec.ts`** runs the real `code.ts` against a small fake `figma` global, stubbed with `vi.stubGlobal`, and talks to it through the real bridge. Grow the fake only as far as your handlers need, and assert what the document ends up looking like rather than which API was called.

A passing fake only proves your logic against your idea of the Plugin API, so still try changes in Figma. If the Figma MCP server is connected, `use_figma` runs Plugin API code in a real file, which is a quick way to check how the API behaves before encoding it in the fake. It doesn't load this plugin's bundle and isn't a CI path.

## Manifest & shipping

- Edit **`figma.manifest.ts`** (typed source), never `dist/manifest.json` (generated by `scripts/manifest.mjs`). Replace the placeholder `id` with the real one Figma assigns on first publish.
- There's no Figma publish API: CI builds + attaches `plugin.zip`; publishing is manual in the desktop app (see the `figma-plugin-publishing` skill).

## Verify before claiming done

From the root: `vp check` (0/0) · `vp test --project @mtgkit/figma` (all green) · `vp run --filter @mtgkit/figma build` (emits `dist/{code.js,index.html,manifest.json}`). Keep both specs meaningful as the contract and its handlers grow.
