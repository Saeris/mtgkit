# @mtgkit/svelte

Svelte 5 components for Magic: The Gathering icons, rendered as SVG: `Keyrune` for set symbols from [Keyrune](https://github.com/andrewgioia/keyrune) and `Mana` for mana and card symbols from [Mana](https://github.com/andrewgioia/mana). Written with runes; they render on the server with `svelte/server`, hydrate, tree-shake, and are typed. Built on the framework-neutral cores [`@mtgkit/keyrune`](https://github.com/Saeris/mtgkit/tree/main/packages/keyrune) and [`@mtgkit/mana`](https://github.com/Saeris/mtgkit/tree/main/packages/mana), and renders exactly the markup they do.

```sh
npm install @mtgkit/svelte @mtgkit/keyrune @mtgkit/mana
```

`@mtgkit/svelte` depends on both cores, but you import their stylesheets, icon data and sprite sheets yourself, so list them as dependencies of your own (strict package managers such as pnpm only let you import direct dependencies).

> [!NOTE]
>
> The peer range is `svelte ^5`. Tested on Svelte 5.60: server rendering, client updates and hydration (in happy-dom), types (svelte-check against the built package) and bundles. Earlier Svelte 5 releases and a full SvelteKit app have not been tried.

The guide at [mtgkit.dev/guides/svelte](https://mtgkit.dev/guides/svelte/) covers the same ground with live examples, and [mtgkit.dev/icons](https://mtgkit.dev/icons/) lists every code.

## Quick start

Load the stylesheets once; the components rely on them for sizes, colours, costs and every other modifier. In SvelteKit, the root layout is the place:

```svelte
<!-- src/routes/+layout.svelte -->
<script lang="ts">
  import "@mtgkit/keyrune/css";
  import "@mtgkit/mana/css";

  let { children } = $props();
</script>

{@render children()}
```

Serve the sprite sheets at `/keyrune.svg` and `/mana.svg` (see [Serving the sprites](#serving-the-sprites)), or use inline icons, which need no sprite at all. Then:

```svelte
<script lang="ts">
  import { Keyrune, Mana } from "@mtgkit/svelte";

  let { card }: { card: { set: string; rarity: string; cost: string[] } } =
    $props();
</script>

<Keyrune set="leg" rarity="mythic" gradient fixed size="2x" />
<Keyrune set={card.set} rarity="rare" title="Legends" />

{#each card.cost as symbol}
  <Mana {symbol} cost shadow />
{/each}
<Mana symbol="loyalty-up" loyalty={3} />
```

## Two ways to render

Each component takes either a code or an icon's data, never both.

### Sprite

A code string (`set="leg"`, `symbol="g"`) renders a `<use>` of the sprite sheet. No icon data ships in your JavaScript, so this suits codes that arrive at run time, such as a card's set and cost from an API. Codes are case-insensitive (`LEG`, `{W}` written as `W`), and any string is accepted: an unknown set draws Keyrune's default symbol, an unknown mana symbol draws nothing.

```svelte
<Keyrune set={card.set} rarity="r" />
```

```html
<svg
  class="ss ss-leg ss-rare"
  viewBox="0 0 896 1024"
  height="1em"
  aria-hidden="true"
>
  <use href="/keyrune.svg#ss-leg"></use>
</svg>
```

### Inline

Icon data imported from `@mtgkit/keyrune/icons` or `@mtgkit/mana/icons` renders the paths in place. Nothing to serve and no extra request; only the icons you import are bundled. Use it for icons you know at build time.

```svelte
<script lang="ts">
  import { Keyrune, Mana } from "@mtgkit/svelte";
  import { ssLeg } from "@mtgkit/keyrune/icons";
  import { msG } from "@mtgkit/mana/icons";
</script>

<Keyrune icon={ssLeg} rarity="uncommon" gradient />
<Mana icon={msG} cost />
```

Export names are the code with the family prefix in camel case: `ssLeg`, `ss10e`, `msW`, `ms1_2`, `msAbilityFlying`.

An app that imports only `Keyrune` bundles none of `Mana` (and the other way round), and an inline icon adds only its own path data. Measured with Vite, minified, Svelte's runtime aside: `Keyrune` alone 54 KB (9.6 KB gzipped), most of it the set metadata sprite mode needs; `Mana` alone 97 KB (15 KB gzipped); an inline icon adds only its own path data (0.4 KB for `ssLeg`, 1 KB for `msG`).

## Gradients in hidden content

Inline icons with a gradient each carry a `<defs>` with that gradient under a fixed id (`ss-grad-uncommon`, `ms-grad-multicolor`), so several of them on one page repeat the same id, and every copy paints with the first one in the page. If that first copy is inside `display: none` (a closed menu, a hidden tab), Chromium and Firefox paint the later icons with nothing; Chromium does the same when it is in a closed `<details>` or under `content-visibility: hidden`. WebKit was not tested.

It matters only for inline icons with a gradient (`gradient` or `foil` on `Keyrune`, the `ms-grad` or `ms-mechanic` class on `Mana`), and only when an earlier copy can be hidden. Sprite mode is unaffected: its gradients live in the sprite.

The fix is to render `KeyruneDefs` and `ManaDefs` once in your root layout, before any icon and outside anything that can be hidden. Each holds every gradient of its family in a zero-size `<svg>` (the cores' stylesheets take it out of the layout), which then is the first copy on the page. Render only the family you use: each bundles its own core and nothing else.

```svelte
<!-- src/routes/+layout.svelte -->
<script lang="ts">
  import { KeyruneDefs, ManaDefs } from "@mtgkit/svelte";

  let { children } = $props();
</script>

<KeyruneDefs />
<ManaDefs />
{@render children()}
```

## Serving the sprites

Sprite mode points at `/keyrune.svg` and `/mana.svg` unless told otherwise. `<use>` only loads same-origin files, so serve them from your own origin. Either copy them into SvelteKit's `static` folder:

```sh
cp node_modules/@mtgkit/keyrune/src/generated/sprite.svg static/keyrune.svg
cp node_modules/@mtgkit/mana/src/generated/sprite.svg static/mana.svg
```

or let Vite emit them with a hashed name (and your base path) and hand the URLs to `setSprites` in the root layout:

```svelte
<!-- src/routes/+layout.svelte -->
<script lang="ts">
  import "@mtgkit/keyrune/css";
  import "@mtgkit/mana/css";
  import keyrune from "@mtgkit/keyrune/sprite.svg?url";
  import mana from "@mtgkit/mana/sprite.svg?url";
  import { setSprites } from "@mtgkit/svelte";

  let { children } = $props();

  setSprites({ keyrune, mana });
</script>

{@render children()}
```

The URL resolves, first match wins:

1. the `sprite` prop on the icon,
2. the nearest `setSprites` above it,
3. the core's default, `/keyrune.svg` or `/mana.svg`.

`setSprites` puts the URLs in Svelte's context, so like `setContext` it must be called while a component initialises, and it applies to that component's children only. A nested call replaces the families it names and keeps the others from above:

```svelte
<script lang="ts">
  import { setSprites } from "@mtgkit/svelte";

  setSprites({ mana: "/themes/classic/mana.svg" });
</script>
```

The icons read the URLs when they render, so passing a `$state` object (or an object with getters over your props) lets you change them later. `getSprites()` returns the URLs in effect for the calling component (`{}` if none were set).

## Props

Both components accept `class`, `style` and any other `<svg>` attribute or event handler (`id`, `data-*`, `aria-*`, `onclick`), which go on the root `<svg>`; an attribute you pass wins over the one the props produce. `class` takes anything Svelte's `class` attribute does (a string, an array, an object) and is appended after the classes the props produce.

`bind:this` on a component gives the component, not its element, so to get the `<svg>` element bind `ref` instead:

```svelte
<script lang="ts">
  import { Keyrune } from "@mtgkit/svelte";

  let svg: SVGSVGElement | undefined = $state();
</script>

<Keyrune set="leg" bind:ref={svg} />
```

`ref` is `undefined` until the component mounts, and on the server.

### `Keyrune`

| Prop       | Type                                                                          | Effect                                                                                        |
| ---------- | ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `set`      | `SetCode` or any string                                                       | Sprite mode: the set code. Required unless `icon` is given.                                   |
| `icon`     | `IconData` from `@mtgkit/keyrune/icons`                                       | Inline mode. Use instead of `set`.                                                            |
| `sprite`   | `string`                                                                      | Sprite URL for this icon (sprite mode only). See [Serving the sprites](#serving-the-sprites). |
| `rarity`   | `common`, `uncommon`, `rare`, `mythic`, `timeshifted`, or `c`/`u`/`r`/`m`/`t` | Rarity colour.                                                                                |
| `gradient` | `boolean`                                                                     | The rarity's gradient (common's without a rarity).                                            |
| `foil`     | `boolean`                                                                     | The foil gradient; implies `gradient` and wins over `rarity`.                                 |
| `size`     | `2x`, `3x`, `4x`, `5x`, `6x`                                                  | Multiplies the font size.                                                                     |
| `fixed`    | `boolean`                                                                     | Fixed width (`ss-fw`), centred.                                                               |
| `title`    | `string`                                                                      | Accessible name. See [Accessibility](#accessibility).                                         |

Duo and border styles are upstream's classes: `<Keyrune set="40k" class="ss-duo ss-border" />`. Their extra layers show in both modes.

### `Mana`

| Prop      | Type                                 | Effect                                                                                                  |
| --------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `symbol`  | `SymbolCode` or any string           | Sprite mode: the symbol code. Required unless `icon` is given.                                          |
| `icon`    | `IconData` from `@mtgkit/mana/icons` | Inline mode. Use instead of `symbol`.                                                                   |
| `sprite`  | `string`                             | Sprite URL for this icon (sprite mode only).                                                            |
| `cost`    | `boolean`                            | Draws the symbol as a mana cost, in its coloured circle; hybrid costs split in two.                     |
| `shadow`  | `boolean`                            | Adds the cost's drop shadow; implies `cost`.                                                            |
| `half`    | `boolean`                            | Only the right half, for Unhinged's half costs.                                                         |
| `loyalty` | `number`                             | The number on a loyalty symbol (`loyalty-up`, `-down`, `-zero`, `-start`), a whole number from 0 to 20. |
| `size`    | `2x`, `3x`, `4x`, `5x`, `6x`         | Multiplies the font size.                                                                               |
| `fixed`   | `boolean`                            | Fixed width (`ms-fw`), centred; a fixed cost becomes a pill.                                            |
| `title`   | `string`                             | Accessible name. See [Accessibility](#accessibility).                                                   |

Pass `loyalty` as a number, `loyalty={3}`; numbers outside 0–20 are ignored. Other upstream modifiers are classes: `ms-duo`, `ms-duo-color`, `ms-grad`, `ms-mechanic`, `ms-dfc`, `ms-loyalty-outline`, `ms-ci ms-ci-wu`, in any form `class` takes (`class={{ "ms-duo": duo }}`).

Booleans work as bare attributes: `<Mana symbol="g" shadow />`.

### `KeyruneDefs` and `ManaDefs`

The shared gradients of each family (see [Gradients in hidden content](#gradients-in-hidden-content)). No props of their own: any `<svg>` attribute goes on the root `<svg>`, with `class` appended to the core's class (`ss-defs`, `ms-defs`), which keeps it out of the layout.

### Colours

Icons take the text colour, so `color` and the rarity classes colour them. Every layer also reads a custom property you can set from CSS or `style`, which inherits into the sprite's `<use>`: `--ss-fill`, `--ss-stroke`, `--ss-border`, `--ss-outline`, `--ss-inner`, `--ss-highlight` for Keyrune, `--ms-fill`, `--ms-cost`, `--ms-split-top`, `--ms-split-bottom`, `--ms-shadow`, `--ms-number`, `--ms-inner` and the rest for Mana. The cores' READMEs list them all.

```svelte
<Keyrune set="40k" class="ss-duo" style="--ss-inner: gold" />
<Mana symbol="w" cost style="--ms-cost: gold" />
```

## Accessibility

Without `title` an icon is decorative: `aria-hidden="true"`, ignored by screen readers. That is right beside text that already says the same thing ("Legends", "{G}").

With `title` the icon is an image with that name: `role="img"`, `aria-label` and a `<title>` child, which browsers also show as a tooltip.

```svelte
<Mana symbol="g" cost title="Green mana" />
```

Give an icon a name with `title` rather than an `aria-label` attribute, which would sit beside `aria-hidden="true"`.

## Server rendering

The components use only `$props`, `$derived` and context, with no browser API, no effects and nothing random, so `svelte/server` renders the same markup the client hydrates, and hydration adopts it without re-creating nodes (tested in happy-dom against markup from a Vite SSR server). The markup equals the cores' `renderToString` for the same props once Svelte's hydration comments are removed (the package's tests compare the two across every prop, in both modes).

`setSprites` keeps nothing at module level: each request's component tree has its own context, so concurrent requests never see each other's URLs.

The package ships `.svelte` files (with TypeScript left in place, which Svelte 5 compiles natively) under the `svelte` export condition, as `@sveltejs/package` lays libraries out. `@sveltejs/vite-plugin-svelte`, which SvelteKit uses, compiles them with your app; no extra configuration is needed.

## TypeScript

The package ships its types, generated beside each component. `KeyruneProps` and `ManaProps` are unions: sprite mode (`set` or `symbol`, optional `sprite`) or inline mode (`icon`), so passing neither or both is an error, as is a `sprite` with an `icon`. `set` and `symbol` offer every known code in autocompletion and accept any string, since codes often come from card data. Both include `SvgAttributes`, Svelte's `SVGAttributes<SVGSVGElement>` with `class` widened to Svelte's class values. `ref` is typed `SVGSVGElement | undefined`. `Sprites` (`{ readonly keyrune?: string | undefined; readonly mana?: string | undefined }`) types `setSprites`, and `DefsProps` (`SvgAttributes`) the attributes of `KeyruneDefs` and `ManaDefs`.

```ts
import type { ComponentProps } from "svelte";
import type { Keyrune, KeyruneProps } from "@mtgkit/svelte";

const props: KeyruneProps = { set: "leg", rarity: "m" };
type Same = ComponentProps<typeof Keyrune>; // KeyruneProps
```

## Licence

The components are MIT (see [`LICENSE.md`](./LICENSE.md)) and contain no artwork. The icons they draw come from the cores, which generate them from Andrew Gioia's Keyrune (icons GPL-3.0, font SIL OFL 1.1) and Mana (font SIL OFL 1.1, stylesheets MIT); see the licence sections of [`@mtgkit/keyrune`](https://github.com/Saeris/mtgkit/tree/main/packages/keyrune#licence) and [`@mtgkit/mana`](https://github.com/Saeris/mtgkit/tree/main/packages/mana#licence). mtgkit is unofficial fan content, not affiliated with or endorsed by Wizards of the Coast; set symbols and mana, tap and card type symbols are Wizards of the Coast's trademarks and copyright.
