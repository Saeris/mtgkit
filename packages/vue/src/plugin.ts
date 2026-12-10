import type { Plugin } from "vue";
import { Keyrune } from "./Keyrune";
import { Mana } from "./Mana";
import { spritesKey, type Sprites } from "./sprites";

/** Options for `app.use(mtgkit, options)`. */
export interface MtgkitOptions {
  /** The sprite URLs for the whole app; a `sprite` prop or `provideSprites` in a subtree overrides them. */
  sprites?: Sprites | undefined;
}

/** Registers `Keyrune` and `Mana` globally and provides the sprite URLs to the whole app: `app.use(mtgkit, { sprites: { keyrune: "/assets/keyrune.svg" } })`. */
export const mtgkit: Plugin<[options?: MtgkitOptions]> = {
  install: (app, options) => {
    app.component("Keyrune", Keyrune).component("Mana", Mana);
    if (options?.sprites) app.provide(spritesKey, options.sprites);
  }
};
