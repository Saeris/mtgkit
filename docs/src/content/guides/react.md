---
title: React
description: Keyrune and Mana components for React 18 and later, with a SpriteProvider and support for React Server Components.
section: Packages
order: 3
---

`@mtgkit/react` gives you `Keyrune` and `Mana` components for React 18 and later. They were tested on React 19.3 (the package's own tests) and React 18.3 (the packed package in a separate project: server rendering, refs and hydration). React 20 and later have not been tried.

```sh
npm install @mtgkit/react @mtgkit/keyrune @mtgkit/mana
```

The components depend on both cores, but you import the cores' stylesheets and sprites yourself, so list them as dependencies of your own; strict package managers such as pnpm only let you import direct dependencies.

## Set up

Load the stylesheets once, in your entry file or root layout:

```tsx
import "@mtgkit/keyrune/css";
import "@mtgkit/mana/css";
```

Then serve the sprites at `/keyrune.svg` and `/mana.svg` by copying them into `public/`. Frameworks that serve `public/` at the root, such as Next.js and React Router, should need nothing more, though the package has not been run inside either:

```sh
cp node_modules/@mtgkit/keyrune/src/generated/sprite.svg public/keyrune.svg
cp node_modules/@mtgkit/mana/src/generated/sprite.svg public/mana.svg
```

## Use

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

Pass a code (`set`, `symbol`) for sprite mode, or icon data for inline mode, which needs no sprite:

```tsx
import { ssLeg } from "@mtgkit/keyrune/icons";
import { msG } from "@mtgkit/mana/icons";

<Keyrune icon={ssLeg} rarity="mythic" />
<Mana icon={msG} cost />
```

Both components take `className`, `style`, `ref` and any other `<svg>` attribute or event handler, which go on the root `<svg>`. `className` is appended after the classes the props produce, so upstream's modifiers work as classes: `className="ss-duo"`, `className="ms-ci ms-ci-wu"`. Mana's `loyalty` is a number: `<Mana symbol="loyalty-up" loyalty={3} />`.

## Gradients in hidden content

Inline icons with a gradient each carry a `<defs>` with that gradient under a fixed id (`ss-grad-uncommon`, `ms-grad-multicolor`), so several of them on one page repeat the same id, and every copy paints with the first one in the page. If that first copy is inside `display: none` (a closed menu, a hidden tab), Chromium and Firefox paint the later icons with nothing; Chromium does the same when it is in a closed `<details>` or under `content-visibility: hidden`. WebKit was not tested. Sprite mode is unaffected: its gradients live in the sprite.

If a page can hide an inline gradient icon (`gradient` or `foil` on `Keyrune`, the `ms-grad` or `ms-mechanic` class on `Mana`), render `KeyruneDefs` and `ManaDefs` once in your root layout, before any icon and outside anything that can be hidden. Each holds every gradient of its family in a zero-size `<svg>`, which then is the first copy on the page.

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

## Sprite URLs

With Vite you can let the bundler emit the sprites under hashed names and pass the URLs to a `SpriteProvider`:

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

The URL resolves in this order: the icon's `sprite` prop, then the nearest `SpriteProvider`, then the default. A nested provider overrides only the families it names.

## React Server Components

`Keyrune` and `Mana` are not client components. Use them directly in server components: they render to plain SVG on the server and send no component code to the browser. This was tested with React 19.3's own Flight server (`react-server-dom-webpack`), not inside a framework; the Next.js App Router and other frameworks with server components are expected to behave the same, but have not been tried.

Server components cannot read context, so there the sprite URL comes from the `sprite` prop or the default, never from a `SpriteProvider`. Serve the sprites at the default URLs and nothing needs configuring; otherwise pass `sprite`, or wrap the component once in your own code. `SpriteProvider` is a client component, so a server layout can render it, and it applies to the icons that client components below it render.

## TypeScript

The package ships its types. `KeyruneProps` and `ManaProps` are unions of sprite mode and inline mode, so passing both a code and an icon, or neither, is an error. Codes autocomplete but accept any string, since they often come from card data.

The [package README](https://github.com/Saeris/mtgkit/tree/main/packages/react#readme) has the complete prop tables.
