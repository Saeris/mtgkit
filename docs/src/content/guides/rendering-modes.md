---
title: Rendering modes
description: Sprite, inline and CSS image mode compared, how icons take colour from CSS, and what linked parameters will add.
section: Concepts
order: 1
---

Every mtgkit icon can be drawn three ways. All three use the same stylesheet and look the same; they differ in what ships, what has to be served and which layers can be styled.

| Mode      | You pass                         | What ships                           | Needs                      | Best for                                             |
| --------- | -------------------------------- | ------------------------------------ | -------------------------- | ---------------------------------------------------- |
| Sprite    | a code: `set="leg"`              | a `<use>` of one cached sprite file  | the sprite, same origin    | codes that arrive at run time, such as card data     |
| Inline    | icon data: `icon={ssLeg}`        | the icon's paths, in your bundle     | nothing to serve           | a fixed set of icons known when you write the code   |
| CSS image | a class: `<i class="ss ss-leg">` | a mask pointing at the sprite's view | `icons.css` and the sprite | plain HTML with no JavaScript, and v1's font classes |

## Sprite

Pass a code and the icon is a `<use>` of the sprite sheet. Nothing about the icon ships in JavaScript, and one cached file serves every icon on the page.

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

Browsers only follow `<use>` references to the same origin, so the sprite has to be served by your site. [Serving the sprites](/guides/serving-the-sprites/) shows how.

## Inline

Pass icon data imported from a core's `icons` entry and the paths are drawn in place. There is nothing to serve and no extra request, and bundlers keep only the icons you import.

```tsx
import { ssLeg } from "@mtgkit/keyrune/icons";

<Keyrune icon={ssLeg} rarity="uncommon" gradient />;
```

An inline icon with a gradient carries it in `<defs>` under a fixed id (`ss-grad-uncommon`), so several such icons repeat the id and every copy paints with the first one in the page. If that first copy is inside `display: none` (a closed menu, a hidden tab), Chromium and Firefox paint the later icons with nothing; WebKit was not tested. Render each framework's `KeyruneDefs` and `ManaDefs` once in your root layout, before any icon and outside anything that can be hidden, and every icon paints with their copy; without a framework, put `serialize(sharedDefs())` from the core there. Sprite mode is unaffected: its gradients live in the sprite.

## CSS image

The drop-in replacement for the fonts' classes, with no JavaScript at all:

```js
import "@mtgkit/keyrune/css";
import "@mtgkit/keyrune/icons.css";
```

```html
<i class="ss ss-leg ss-rare"></i> <i class="ms ms-w ms-cost ms-shadow"></i>
```

Each class points `mask-image` at the icon's view in the sprite, relative to `icons.css`, so keep the two files together or let your bundler rewrite the URL. A mask has one paint: the text colour, or a gradient with `ss-grad`. Multi-layer styles (duo and border set symbols, the snow cost's halo, outlined loyalty) therefore show as plain silhouettes in this mode; use sprite or inline mode for those.

## Colour from CSS

Every layer of every icon reads a custom property, with `currentColor` as the default for the symbol itself:

```css
.deck-list .ss {
  --ss-fill: var(--accent);
}
.deck-list .ms-cost.ms-w {
  --ms-cost: ivory;
}
```

In sprite and inline mode the properties inherit from the `<svg>`, or any ancestor, into the drawing, including through `<use>`. That is how the [icon browser](/icons/) restyles all 989 icons from one toolbar without touching any of them: its controls set custom properties on the sheet. The full lists are on the [Keyrune](/guides/keyrune/#custom-properties) and [Mana](/guides/mana/#custom-properties) pages.

## Linked parameters

An icon used as an image (`<img src="/keyrune.svg#ss-leg-view">` or a CSS `mask-image`) is a separate document, and custom properties do not cross into it. That is why CSS image mode has one paint.

[CSS linked parameters](https://drafts.csswg.org/css-link-params/) are a proposal to pass values into such images. The paints are already written for it: each one is `env(--ss-fill, var(--ss-fill, currentColor))`, and the stylesheets have a branch behind `@supports (link-parameters: param(--ss-fill, red))`. Once a browser ships the feature, the same custom properties should colour image and CSS image icons, every layer included.

No stable browser ships linked parameters yet, so that branch has never run and is untested. Everything renders through the fallbacks today, and you lose nothing by ignoring it.
