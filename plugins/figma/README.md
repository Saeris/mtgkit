# mtgkit Icons for Figma

A Figma plugin for placing Magic: The Gathering set symbols ([Keyrune](https://github.com/andrewgioia/keyrune)) and mana and card symbols ([Mana](https://github.com/andrewgioia/mana)) as named, recolourable vectors. It works in Figma Design, FigJam and Figma Slides. This workspace (`@mtgkit/figma`) is private: it ships as a Figma plugin, not an npm package.

**Unofficial fan content.** mtgkit Icons is not affiliated with, endorsed, sponsored or approved by Wizards of the Coast. Magic: The Gathering, its set symbols, and its mana, tap and card type symbols are trademarks and copyright of Wizards of the Coast LLC. The symbol artwork is Andrew Gioia's Keyrune and Mana; this plugin only packages it for Figma.

## Using it

- **Search** by set or symbol name, code (`leg`, `wu`), card notation (`{W/U}`, `{2/W}`, `{T}`), alias or category. Exact codes rank first, prefixes match as you type and longer words tolerate a typo. Enter in the search field inserts the top result.
- **Filter** to Sets or Mana and to one category. With no query the grid shows recently used icons first, then every category.
- **Insert** by clicking an icon, or Enter on a focused one: it lands next to the selection (inside the same frame) or at the centre of the view, selected and in view. **Drag** an icon onto the canvas or into a frame to place it there.
- **Options**: size in pixels, the base colour, and for set symbols the rarity (solid, or the rarity gradient), foil and the duo-tone style; for mana symbols the cost circle and its shadow. Options, filters and recently used icons are remembered between sessions, as is the window size (drag the corner to resize).
- **Keyboard**: the search field has focus when the plugin opens; ↓ moves into the grid; the arrow keys, Page Up/Down, Home and End move between icons; Enter or Space inserts; Escape returns to the search field.

Each insertion is a frame named like `Keyrune / LEG / Legends` or `Mana / R / Red`, with one vector per layer of the symbol (`symbol`, `cost`, `shadow` and so on), each painted with a real Figma fill (gradients included), and with its aspect ratio locked.

Not included: set symbol borders (Figma has no stroke paint order, so they cannot be drawn faithfully), Mana's half symbols and loyalty badges, and inserting as a component.

## How it works

All 989 icons are bundled into the UI, so the plugin makes no network requests (`networkAccess` is `none`). The UI renders each icon from the cores' `iconElement` trees and resolves its colours by replaying the cores' own stylesheets against it, so rarity, cost and split colours come from the same source as the web components rather than a copy. The result is an SVG with concrete colours that the sandbox imports with `figma.createNodeFromSvg`, then names and paints layer by layer. Search is the docs site's own (`@mtgkit/icon-search`: [MiniSearch](https://lucaong.github.io/minisearch/) with its tokenizer, card notation and boosts), built when the plugin opens, so a query finds the same icons in both places. Each insert is committed as its own undo step.

## Development

```sh
vp run build   # in this folder: sandbox and UI passes, then the manifest → dist/{code.js,index.html,manifest.json}
vp run dev     # rebuilds dist/code.js on change and serves the UI with Vite
vp test --project @mtgkit/figma   # from the repository root
```

In the Figma desktop app, import the plugin once with **Plugins → Development → Import plugin from manifest** → `plugins/figma/dist/manifest.json`, then run it from **Plugins → Development**. Figma loads `dist/index.html`, so UI changes need `vp run build`; `vp run dev` only rebuilds the sandbox on its own. The UI served by `vp run dev` has no Figma host behind it, so bridge calls (loading settings, inserting) never get an answer there: it is for layout and styling only.

`vp run build` (not bare `vp build`, which runs one raw Vite pass) is the orchestrated build and this workspace's `build` task. Format, lint and type checks come from the root `vp check`.

```
src/
  main/        sandbox (figma global, no DOM) → dist/code.js
    code.ts      showUI, the bridge handlers, the drop handler
    insert.ts    creating, painting and placing the icon
  ui/          React UI → dist/index.html, everything inlined
    icons/       catalog (both cores' metadata), search, render (SVG and fills), cascade (the stylesheet replayer)
    components/  IconGrid (virtualised), OptionsBar, ResizeHandle
  ipc/         the typed bridge; contract.ts is the API between the two threads
figma.manifest.ts   the manifest source → scripts/manifest.mjs → dist/manifest.json
```

The tests cover search ranking, the stylesheet replayer, SVG and fill generation for every icon under each option set, the settings reader, the bridge, and the sandbox handlers against a fake `figma` global. Nothing here runs the plugin inside Figma, which has no headless runtime: try changes there by hand.

## Release

Pushing a `figma-v*` tag (for example `figma-v1.0.0`) runs `.github/workflows/figma-release.yml`, which builds every workspace, runs the repository's checks and tests (the same steps as CI), and attaches `plugin.zip` (`manifest.json`, `code.js`, `index.html`) to a GitHub Release. Figma has no publish API, so publishing to the Community is done by hand in the desktop app.

### Publishing checklist (owner)

1. Run the manual checks below in the desktop app against a fresh `vp run build`.
2. In the desktop app, signed in to the account that owns the plugin (publishing requires two-factor authentication), open **Plugins → Manage plugins** and choose **Publish** (for a later version, **Publish new version**) from the menu beside mtgkit Icons. The `id` in `figma.manifest.ts` is the one Figma generated at the first publish and ties the build to [the listing](https://www.figma.com/community/plugin/1712809112734233566): leave it as it is.
3. Fill in or update the listing from [`listing/`](./listing/README.md), which has the name, tagline, description, category, tags and support contact as text, the 128 × 128 icon, the 1920 × 1080 thumbnail and three carousel images. If the plugin's features or icon counts changed, update the images' copy and run `vp run figma-listing` first.
4. Choose the editors (Design, FigJam, Slides) to match `editorType`, and leave network access as none.
5. Submit, then push a `figma-v*` tag from the commit that was published, so the release zip on GitHub is the same build. The first version waits for Figma's review (the plugin shows "In review" under Manage plugins, and Figma emails the decision).

### Manual checks (about ten minutes)

These cover what the tests cannot: they run the sandbox against a fake `figma` global and the UI in a browser against a stub host, so each item below is an assumption about real Figma.

- Open the plugin in a design file in the light and the dark theme: the search field has focus, the grid scrolls smoothly and shows no horizontal scrollbar, at the default width and after dragging the window to its narrowest.
- With nothing selected, click an icon: it appears at the centre of the view, selected. Select it and insert another: the second lands to its right. Repeat inside an auto layout frame.
- **Undo.** Insert three icons, then press Cmd/Ctrl+Z once: only the last one disappears (each insert calls `figma.commitUndo()`; the Plugin API documents that without it one undo reverts every change the plugin made). Same after two drops.
- **Layers from the SVG importer.** Check the layers and fills of a mythic set symbol with Gradient on, one with Foil, a Duo symbol (`afr`), a mana symbol with Shadow, the `wu` hybrid and `s` (snow): one named vector per layer (`symbol`, `cost`, `shadow`…), real fills, nothing black that should be coloured. Keep the plugin console open (**Plugins → Development → Show/Hide console**): a warning `… the SVG importer made N layers for M paths …` means Figma split or merged paths, so that icon kept the importer's unnamed fills; note which icon and options.
- **Drag, in the desktop app.** Drag an icon onto empty canvas and into a frame: it lands under the pointer, and no text layer with the icon's name appears beside it. Drag one and drop it back on the plugin window (on the grid and on the search field): nothing is inserted and no text is pasted. Drop one onto a frame inside a component instance: it lands on the page at the pointer with a notification saying why.
- **Drag, in Figma in Firefox.** The same drags in the browser app in Firefox, where drag events that leave an iframe have reported `(0, 0)`: if it does, the icon is inserted as a click would (next to the selection or at the centre of the view) rather than nowhere. Also cancel a drag with Escape over the canvas and over the plugin: note whether an icon is inserted (the plugin decides "inside" by whether its own window received the drop, so a cancelled drag counts as outside).
- Select a layer inside a component instance and click an icon: it lands at the centre of the view with a notification, instead of failing.
- Resize the window, close and reopen the plugin: the size, options and recently used icons are back.
- **FigJam.** Insert by click and by drag on a board: the icon is placed and coloured.
- **Slides.** In single slide view, insert by click with nothing selected: the icon lands at the centre of the focused slide (or, if Figma refuses the slide, at the centre of the view). Insert by drag onto a slide.
- With a screen reader (VoiceOver), arrow through the grid: each icon is announced as an option with its position in its section, and the section names are announced as groups.

## Licence

The plugin's code is MIT. The bundled symbol artwork keeps its upstream licences: Keyrune's icons and code are GPL-3.0 and its font SIL OFL 1.1; Mana's font is SIL OFL 1.1 and its stylesheets MIT. See the Keyrune and Mana core packages for the licence files.
