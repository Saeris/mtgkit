"use client";
import {
  createContext,
  useContext,
  useMemo,
  type ReactElement,
  type ReactNode
} from "react";

/** Sprite URLs per icon family. A family left out keeps the URL from an outer `SpriteProvider`, or the core's default (`/keyrune.svg`, `/mana.svg`). */
export interface Sprites {
  readonly keyrune?: string | undefined;
  readonly mana?: string | undefined;
}

export interface SpriteProviderProps {
  readonly sprites: Sprites;
  readonly children?: ReactNode;
}

export const SpriteContext = /* @__PURE__ */ createContext<Sprites>({});

/**
 * Sets the sprite URLs for sprite-mode `Keyrune` and `Mana` icons rendered below it, unless an icon has its own `sprite` prop. Nested providers merge: an inner one overrides only the families it names.
 *
 * A client component. In React Server Components it reaches the icons rendered in client components below it; icons rendered by a server component cannot read context, so they use their `sprite` prop or the default URL.
 */
export const SpriteProvider = ({
  sprites,
  children
}: SpriteProviderProps): ReactElement => {
  const outer = useContext(SpriteContext);
  const keyrune = sprites.keyrune ?? outer.keyrune;
  const mana = sprites.mana ?? outer.mana;
  const value = useMemo(() => ({ keyrune, mana }), [keyrune, mana]);
  return (
    <SpriteContext.Provider value={value}>{children}</SpriteContext.Provider>
  );
};
