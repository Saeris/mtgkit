/**
 * The entry React Server Components resolve (the `react-server` export condition). Server components cannot read context, and React's server build has no `createContext` or `useContext`, so these components resolve the sprite URL from their `sprite` prop or the core's default only. `SpriteProvider` comes from a `"use client"` module, so a server component can still render it for the client components below it.
 */
import { forwardRef } from "react";
import { renderKeyrune, type KeyruneProps } from "./keyrune";
import { renderMana, type ManaProps } from "./mana";

export { KeyruneDefs, type KeyruneProps } from "./keyrune";
export { ManaDefs, type ManaProps } from "./mana";
export type { DefsProps } from "./svg";
export {
  SpriteProvider,
  type SpriteProviderProps,
  type Sprites
} from "./sprites";

export const Keyrune = /* @__PURE__ */ Object.assign(
  /* @__PURE__ */ forwardRef<SVGSVGElement, KeyruneProps>((props, ref) =>
    renderKeyrune(props, ref)
  ),
  { displayName: "Keyrune" }
);

export const Mana = /* @__PURE__ */ Object.assign(
  /* @__PURE__ */ forwardRef<SVGSVGElement, ManaProps>((props, ref) =>
    renderMana(props, ref)
  ),
  { displayName: "Mana" }
);
