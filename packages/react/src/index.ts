import { forwardRef, useContext } from "react";
import { renderKeyrune, type KeyruneProps } from "./keyrune";
import { renderMana, type ManaProps } from "./mana";
import { SpriteContext } from "./sprites";

export { KeyruneDefs, type KeyruneProps } from "./keyrune";
export { ManaDefs, type ManaProps } from "./mana";
export type { DefsProps } from "./svg";
export {
  SpriteProvider,
  type SpriteProviderProps,
  type Sprites
} from "./sprites";

/**
 * A Magic: The Gathering set symbol from Keyrune, as an `<svg>`.
 *
 * `<Keyrune set="leg" rarity="mythic" />` draws a `<use>` of the sprite (URL from `sprite`, then a `SpriteProvider`, then `/keyrune.svg`; a React Server Component cannot read the provider, so there it is `sprite`, then `/keyrune.svg`); `<Keyrune icon={ssLeg} />` draws the icon's paths in place. Load `@mtgkit/keyrune/css` once for sizes, rarities, gradients and foil. Decorative unless `title` is given.
 */
// Both calls are marked pure so a bundle that never renders the component drops it, and with it the core it imports.
export const Keyrune = /* @__PURE__ */ Object.assign(
  /* @__PURE__ */ forwardRef<SVGSVGElement, KeyruneProps>((props, ref) =>
    renderKeyrune(props, ref, useContext(SpriteContext).keyrune)
  ),
  { displayName: "Keyrune" }
);

/**
 * A Magic: The Gathering mana or card symbol from Mana, as an `<svg>`.
 *
 * `<Mana symbol="g" cost />` draws a `<use>` of the sprite (URL from `sprite`, then a `SpriteProvider`, then `/mana.svg`; a React Server Component cannot read the provider, so there it is `sprite`, then `/mana.svg`); `<Mana icon={msG} cost />` draws the icon's paths in place. Load `@mtgkit/mana/css` once for sizes, costs, shadows and halves. Decorative unless `title` is given.
 */
export const Mana = /* @__PURE__ */ Object.assign(
  /* @__PURE__ */ forwardRef<SVGSVGElement, ManaProps>((props, ref) =>
    renderMana(props, ref, useContext(SpriteContext).mana)
  ),
  { displayName: "Mana" }
);
