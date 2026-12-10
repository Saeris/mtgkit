import { getContext, setContext } from "svelte";

/** Where each family's sprite is served. A component's `sprite` prop wins over these; without either, the cores' defaults apply (`/keyrune.svg`, `/mana.svg`). */
export interface Sprites {
  readonly keyrune?: string | undefined;
  readonly mana?: string | undefined;
}

const key = Symbol("@mtgkit/svelte/sprites");

/**
 * Sets the sprite URLs for every `Keyrune` and `Mana` below this component, through Svelte's context: call it while the component initialises, typically in the root `+layout.svelte`. A family left out keeps the URL set further up. The URLs are read when icons render, so a `$state` object (or getters) can change them later.
 */
export const setSprites = (sprites: Sprites): void => {
  const above = getContext<Sprites | undefined>(key);
  setContext<Sprites>(
    key,
    above
      ? {
          get keyrune(): string | undefined {
            return sprites.keyrune ?? above.keyrune;
          },
          get mana(): string | undefined {
            return sprites.mana ?? above.mana;
          }
        }
      : sprites
  );
};

/** The sprite URLs set by `setSprites` above this component, or `{}`. Call it while the component initialises. */
export const getSprites = (): Sprites =>
  getContext<Sprites | undefined>(key) ?? {};
