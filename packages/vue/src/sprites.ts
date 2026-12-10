import { inject, provide, type InjectionKey } from "vue";

/** Where sprite-mode icons find each family's sprite sheet. Unset families fall back to the cores' defaults, `/keyrune.svg` and `/mana.svg`. */
export interface Sprites {
  readonly keyrune?: string | undefined;
  readonly mana?: string | undefined;
}

/** The injection key `provideSprites` and the `mtgkit` plugin provide the sprite URLs under. */
export const spritesKey: InjectionKey<Sprites> = Symbol("mtgkit sprites");

/** The sprite URLs provided above the current component, or none. */
export const injectSprites = (): Sprites => inject(spritesKey, {});

/** Sets the sprite URLs for the calling component's subtree (call it in `setup`). A family it leaves out or passes as `undefined` keeps the URL provided above it. The URLs are read when icons render, so a `reactive()` object (or getters over props) can change them later. */
export const provideSprites = (sprites: Sprites): void => {
  const above = injectSprites();
  provide(spritesKey, {
    get keyrune(): string | undefined {
      return sprites.keyrune ?? above.keyrune;
    },
    get mana(): string | undefined {
      return sprites.mana ?? above.mana;
    }
  });
};
