# @mtgkit/react

React components for Magic: The Gathering icons, rendered as SVG: `Keyrune` for set symbols from [Keyrune](https://github.com/andrewgioia/keyrune) and `Mana` for mana and card symbols from [Mana](https://github.com/andrewgioia/mana). They render on the server and in React Server Components, tree-shake, and are typed. Built on the framework-neutral cores [`@mtgkit/keyrune`](https://github.com/Saeris/mtgkit/tree/main/packages/keyrune) and [`@mtgkit/mana`](https://github.com/Saeris/mtgkit/tree/main/packages/mana), and renders exactly the markup they do. Replaces `@saeris/react-keyrune` and `@saeris/react-mana`.

```sh
npm install @mtgkit/react @mtgkit/keyrune @mtgkit/mana
```

`@mtgkit/react` depends on both cores, but you import their stylesheets, icon data and sprite sheets yourself, so list them as dependencies of your own (strict package managers such as pnpm only let you import direct dependencies).

> [!NOTE]
>
> The peer range is `react >=18`. Tested on React 19.3 (the package's own tests) and React 18.3 (the packed package in a separate project: server rendering, refs, hydration). React 20 and later have not been tried.

The guide at [mtgkit.dev/guides/react](https://mtgkit.dev/guides/react/) covers the same ground with live examples, and [mtgkit.dev/icons](https://mtgkit.dev/icons/) lists every code.

## Quick start

Load the stylesheets once, in your entry file or root layout; the components rely on them for sizes, colours, costs and every other modifier:

```ts
import "@mtgkit/keyrune/css";
import "@mtgkit/mana/css";
```

Serve the sprite sheets at `/keyrune.svg` and `/mana.svg` (see [Serving the sprites](#serving-the-sprites)), or use inline icons, which need no sprite at all.

```tsx
import { Keyrune, Mana } from "@mtgkit/react";

export const CardLine = ({ card }) => (
  <p>
    {card.name}{" "}
    <Keyrune set={card.set} rarity={card.rarity} title={card.setName} />{" "}
    <Mana symbol="2" cost /> <Mana symbol="g" cost /> <Mana symbol="g" cost />
  </p>
);
```

Icons size and colour like text: they are `1em` tall (`1.3em` for a cost) and paint in `currentColor` unless a rarity or cost colours them.

## Two ways to render

Every icon is an `<svg>`. What goes inside depends on what you pass.

### Sprite

Pass a code (`set` or `symbol`) and the icon is a `<use>` of the sprite sheet. Nothing about the icon ships in JavaScript, so this suits codes that arrive at run time, such as a card's set or the symbols in its cost. One cached file serves every icon; it has to be same-origin.

```tsx
<Keyrune set="leg" rarity="mythic" />
<Mana symbol="wu" cost />
```

```html
<svg
  class="ss ss-leg ss-mythic"
  viewBox="0 0 896 1024"
  height="1em"
  aria-hidden="true"
>
  <use href="/keyrune.svg#ss-leg"></use>
</svg>
```

Codes are case-insensitive (`LEG` works). An unknown set code draws Keyrune's default glyph, as the font does; an unknown mana symbol draws nothing (with `cost`, an empty circle).

### Inline

Pass an icon's data (`icon`), imported from the core's `icons` entry, and its paths are drawn in place. No sprite to serve and no extra request; your bundler keeps only the icons you import. This suits a fixed set of icons known when you write the code.

```tsx
import { ssLeg } from "@mtgkit/keyrune/icons";
import { msG } from "@mtgkit/mana/icons";

<Keyrune icon={ssLeg} rarity="mythic" />
<Mana icon={msG} cost />
```

Export names are the code with a prefix, camel-cased: `ssLeg`, `ss10e`, `msG`, `ms1_2`, `msAbilityFlying`. Both modes take the same props (apart from `set`/`symbol`/`sprite`) and look the same with the same stylesheet.

## Gradients in hidden content

Inline icons with a gradient each carry a `<defs>` with that gradient under a fixed id (`ss-grad-uncommon`, `ms-grad-multicolor`), so several of them on one page repeat the same id, and every copy paints with the first one in the page. If that first copy is inside `display: none` (a closed menu, a hidden tab), Chromium and Firefox paint the later icons with nothing; Chromium does the same when it is in a closed `<details>` or under `content-visibility: hidden`. WebKit was not tested.

It matters only for inline icons with a gradient (`gradient` or `foil` on `Keyrune`, the `ms-grad` or `ms-mechanic` class on `Mana`), and only when an earlier copy can be hidden. Sprite mode is unaffected: its gradients live in the sprite.

The fix is to render `KeyruneDefs` and `ManaDefs` once in your root layout, before any icon and outside anything that can be hidden. Each holds every gradient of its family in a zero-size `<svg>` (the cores' stylesheets take it out of the layout), which then is the first copy on the page. Render only the family you use: each bundles its own core and nothing else.

```tsx
import { KeyruneDefs, ManaDefs } from "@mtgkit/react";

export const RootLayout = ({ children }) => (
  <html lang="en">
    <body>
      <KeyruneDefs />
      <ManaDefs />
      {children}
    </body>
  </html>
);
```

They read no context, so they work in server components as well.

## Serving the sprites

Sprite mode points at `/keyrune.svg` and `/mana.svg` unless told otherwise. `<use>` only loads same-origin files, so serve them from your own origin (not a CDN on another host). Either copy them into your public folder:

```sh
cp node_modules/@mtgkit/keyrune/src/generated/sprite.svg public/keyrune.svg
cp node_modules/@mtgkit/mana/src/generated/sprite.svg public/mana.svg
```

That is all Next.js, Remix and most other setups need: `public/` is served at the root, so the default URLs work with no configuration.

Or, with Vite, let the bundler emit them with a hashed name and pass the URLs to a `SpriteProvider`:

```tsx
import keyrune from "@mtgkit/keyrune/sprite.svg?url";
import mana from "@mtgkit/mana/sprite.svg?url";
import { SpriteProvider } from "@mtgkit/react";

const sprites = { keyrune, mana };

export const App = () => (
  <SpriteProvider sprites={sprites}>
    <Routes />
  </SpriteProvider>
);
```

The URL resolves, first match wins:

1. the `sprite` prop on the icon,
2. the nearest `SpriteProvider` above it, except in a server component, which cannot read it,
3. the core's default, `/keyrune.svg` or `/mana.svg`.

A `SpriteProvider` may set one family or both; a family it leaves out keeps the URL from an outer provider, or the default. Nest one to use another sprite in part of the page:

```tsx
<SpriteProvider sprites={{ mana: "/themes/classic/mana.svg" }}>
  …
</SpriteProvider>
```

In React Server Components the provider only reaches icons rendered by client components: an icon a server component renders takes its URL from `sprite` or the default. See [React Server Components](#react-server-components).

## Props

Both components accept `className`, `style`, `ref` and any other `<svg>` attribute or event handler, which go on the root `<svg>`. `className` is appended after the classes the props produce (a `class` passed from plain JavaScript, which the types reject, is merged into it rather than written as a second attribute). Other attributes are applied after the component's own, so one you pass (`height`, say) wins. `ref` receives the `<svg>` element (`SVGSVGElement`).

### `Keyrune`

| Prop       | Type                                                                          | Effect                                                                                                                            |
| ---------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `set`      | `SetCode` or any string                                                       | Sprite mode: the set code. Case-insensitive.                                                                                      |
| `icon`     | `IconData` from `@mtgkit/keyrune/icons`                                       | Inline mode. Use instead of `set`.                                                                                                |
| `sprite`   | `string`                                                                      | Sprite URL for this icon (sprite mode only). Without it: a `SpriteProvider`'s, except in a server component, then `/keyrune.svg`. |
| `rarity`   | `common`, `uncommon`, `rare`, `mythic`, `timeshifted`, or `c`/`u`/`r`/`m`/`t` | Rarity colour.                                                                                                                    |
| `gradient` | `boolean`                                                                     | The rarity's gradient (common's without a rarity).                                                                                |
| `foil`     | `boolean`                                                                     | The foil gradient; implies `gradient` and wins over `rarity`.                                                                     |
| `size`     | `2x`, `3x`, `4x`, `5x`, `6x`                                                  | Multiplies the font size.                                                                                                         |
| `fixed`    | `boolean`                                                                     | Fixed width (`ss-fw`), centred.                                                                                                   |
| `title`    | `string`                                                                      | Accessible name: `role="img"`, `aria-label` and a `<title>`. Without it the icon is `aria-hidden`.                                |

Duo and border styles are classes, as upstream has them: `className="ss-duo"`, `className="ss-border"`.

### `Mana`

| Prop      | Type                                 | Effect                                                                                                                         |
| --------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `symbol`  | `SymbolCode` or any string           | Sprite mode: the symbol code (`w`, `2`, `wu`, `wp`, `tap`, `loyalty-up`, …). Case-insensitive.                                 |
| `icon`    | `IconData` from `@mtgkit/mana/icons` | Inline mode. Use instead of `symbol`.                                                                                          |
| `sprite`  | `string`                             | Sprite URL for this icon (sprite mode only). Without it: a `SpriteProvider`'s, except in a server component, then `/mana.svg`. |
| `cost`    | `boolean`                            | Draws the symbol as a mana cost: in a circle coloured by the symbol, hybrid costs split in two.                                |
| `shadow`  | `boolean`                            | Adds the cost's drop shadow; implies `cost`.                                                                                   |
| `half`    | `boolean`                            | Only the right half, for half mana costs.                                                                                      |
| `loyalty` | `number`, 0 to 20                    | The number on a loyalty symbol (`loyalty-up`, `loyalty-down`, `loyalty-zero`, `loyalty-start`). Other values are ignored.      |
| `size`    | `2x`, `3x`, `4x`, `5x`, `6x`         | Multiplies the font size.                                                                                                      |
| `fixed`   | `boolean`                            | Fixed width (`ms-fw`), centred; a fixed-width cost is a 1em pill.                                                              |
| `title`   | `string`                             | Accessible name: `role="img"`, `aria-label` and a `<title>`. Without it the icon is `aria-hidden`.                             |

Upstream's other modifiers are classes: `ms-duo`, `ms-duo-color`, `ms-grad`, `ms-mechanic`, `ms-dfc`, `ms-loyalty-outline`, `ms-ci ms-ci-wu` and so on, through `className`.

### `KeyruneDefs` and `ManaDefs`

The shared gradients of each family (see [Gradients in hidden content](#gradients-in-hidden-content)). No props of their own: any `<svg>` attribute goes on the root `<svg>`, with `className` appended to the core's class (`ss-defs`, `ms-defs`), which keeps it out of the layout.

### Colours

Every layer reads a custom property, so icons can be recoloured from CSS: `--ss-fill`, `--ss-border`, `--ss-inner` and friends for Keyrune, `--ms-fill`, `--ms-cost`, `--ms-shadow`, `--ms-number` and friends for Mana. Set them on the icon (`style={{ "--ss-fill": "gold" }}` needs a cast in TypeScript, a class is simpler) or any ancestor. The full lists are in the cores' READMEs: [Keyrune](https://github.com/Saeris/mtgkit/tree/main/packages/keyrune#custom-properties), [Mana](https://github.com/Saeris/mtgkit/tree/main/packages/mana#custom-properties).

## Accessibility

Without `title` an icon is decorative: `aria-hidden="true"`, ignored by screen readers. That is right beside text that already says the same thing ("Legends", "{G}").

With `title` the icon is an image with that name: `role="img"`, `aria-label` and a `<title>` child, which browsers also show as a tooltip.

```tsx
<Mana symbol="g" cost title="Green mana" />
```

Give an icon a name with `title` rather than an `aria-label` attribute, which would sit beside `aria-hidden="true"`.

## Server rendering

The components use no browser API, no effects and nothing random, so `react-dom/server` renders the same markup the client hydrates. The markup equals the cores' `renderToString` for the same props (the package's tests compare the two across every prop, in both modes, and for every icon both cores have).

### React Server Components

`Keyrune`, `Mana`, `KeyruneDefs` and `ManaDefs` are not client components. Use them directly in server components: they render to plain SVG on the server and send no component code to the browser. This was tested with React 19.3's own Flight server (`react-server-dom-webpack`), not inside Next.js or another framework.

Server components cannot read React context, so in a server component the sprite URL comes from the `sprite` prop or the default (`/keyrune.svg`, `/mana.svg`), never from a `SpriteProvider`. In practice:

- Serve the sprites at the default URLs (copy them into `public/`) and nothing needs configuring anywhere.
- Otherwise pass `sprite`, or wrap the component once in your own code:

  ```tsx
  import { Keyrune } from "@mtgkit/react";

  export const SetSymbol = ({
    set,
    title
  }: {
    set: string;
    title?: string;
  }) => <Keyrune set={set} title={title} sprite="/assets/keyrune.svg" />;
  ```

`SpriteProvider` is a client component (its module is marked `"use client"`), so a server layout can render it; it applies to the icons that client components below it render.

Under the hood the package has a separate entry for the `react-server` export condition, which bundlers for React Server Components resolve on the server: the same components without the context read. You import from `@mtgkit/react` either way.

## TypeScript

The package ships its types. `KeyruneProps` and `ManaProps` are unions: sprite mode (`set` or `symbol`, optional `sprite`) or inline mode (`icon`), so passing neither or both is an error, as is `sprite` with `icon`. `set` and `symbol` offer every known code in autocompletion and accept any string, since codes often come from card data. A Keyrune icon passed to `Mana`, or the reverse, is an error. `loyalty` is a `number`. The `ref` is typed `SVGSVGElement`.

`Sprites` (`{ readonly keyrune?: string | undefined; readonly mana?: string | undefined }`) and `SpriteProviderProps` type the provider, and `DefsProps` the attributes of `KeyruneDefs` and `ManaDefs`. The cores export the code unions and metadata types, for example `import type { SetCode } from "@mtgkit/keyrune"` to accept only known sets in your own props.

## Migrating from `@saeris/react-keyrune` and `@saeris/react-mana`

One package replaces both: `import { Keyrune, Mana } from "@mtgkit/react"`. Every v1 prop works as before: `set`, `rarity` (full names and single letters), `size`, `gradient`, `foil`, `fixed` and `className` on `Keyrune`; `symbol`, `size`, `cost`, `shadow`, `half`, `fixed` and `loyalty` on `Mana`. Breaking changes:

- **SVG instead of the icon font.** The components render an `<svg>`, not an `<i class="ss …">`. Styles that target `i.ss`, `i.ms` or their `::before`/`::after` need updating; `color`, `font-size` and the `ss-`/`ms-` classes work as before. Extra props go on the `<svg>`.
- **No `keyrune` or `mana-font` peer dependency, and no Sass.** v1 imported Keyrune's Sass itself, so your bundler needed a Sass loader. Uninstall `keyrune` and `mana-font`, remove their stylesheets, import `@mtgkit/keyrune/css` and `@mtgkit/mana/css` instead, and serve the sprites (or use inline icons): see [Serving the sprites](#serving-the-sprites).
- **React 18 or later, ESM only.** v1 targeted React 16 and shipped CommonJS.
- **Decorative by default, and no automatic tooltip.** v1 set `title` and `alt` to the set's name; now an icon has no name or tooltip unless you pass the new `title`, and is `aria-hidden` without one.
- **`sets`, `rarities` and `sizes` are no longer exported here.** Import them from `@mtgkit/keyrune`. `sets` is now an array of `{ code, name, category, … }` objects rather than an object mapping codes to names; `Object.fromEntries(sets.map(({ code, name }) => [code, name]))` gives the old shape.
- **Unknown set codes draw Keyrune's default glyph** (as the font does) instead of an empty `<i>`; unknown mana symbols draw nothing.
- **`loyalty` is a number** from 0 to 20 (`loyalty={3}`); strings and other numbers are ignored. The number is drawn in the SVG, not with a font.

New: inline icons (`icon`), `title`, the `sprite` prop, `SpriteProvider`, `KeyruneDefs` and `ManaDefs`, refs, React Server Components support, TypeScript types.

## Licence

The components are MIT (see [`LICENSE.md`](./LICENSE.md)) and contain no artwork. The icons they draw come from the cores, which generate them from Andrew Gioia's Keyrune (icons GPL-3.0, font SIL OFL 1.1) and Mana (font SIL OFL 1.1, stylesheets MIT); see the licence sections of [`@mtgkit/keyrune`](https://github.com/Saeris/mtgkit/tree/main/packages/keyrune#licence) and [`@mtgkit/mana`](https://github.com/Saeris/mtgkit/tree/main/packages/mana#licence). mtgkit is unofficial fan content, not affiliated with or endorsed by Wizards of the Coast; set symbols and mana, tap and card type symbols are Wizards of the Coast's trademarks and copyright.
