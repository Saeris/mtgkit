import type { KeyruneProps as KeyruneCoreProps } from "@mtgkit/keyrune";
import type { ManaProps as ManaCoreProps } from "@mtgkit/mana";
import type { HTMLAttributes } from "astro/types";

/** Every key of every member of a union (`keyof` alone keeps only the shared ones). */
type KeysOf<T> = T extends unknown ? keyof T : never;

/** The core's props, plus every attribute an `<svg>` takes (`style`, `id`, `data-*`, `class:list`, …), passed through to the root `<svg>`. Where a name is both, the core's meaning wins. */
type WithAttributes<Props> = Props & Omit<HTMLAttributes<"svg">, KeysOf<Props>>;

/** Props of `Keyrune`: `set` (sprite mode) or `icon` (inline mode), the styling props of `@mtgkit/keyrune`, `title` and `sprite`, and any `<svg>` attribute. */
export type KeyruneProps = WithAttributes<KeyruneCoreProps>;

/** Props of `Mana`: `symbol` (sprite mode) or `icon` (inline mode), the styling props of `@mtgkit/mana`, `title` and `sprite`, and any `<svg>` attribute. */
export type ManaProps = WithAttributes<ManaCoreProps>;

/** Props of `KeyruneDefs` and `ManaDefs`: any `<svg>` attribute, for the root `<svg>`, with `class` and `class:list` added to the core's class. */
export type DefsProps = HTMLAttributes<"svg">;
