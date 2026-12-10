import type {
  InlineProps as KeyruneInlineProps,
  SpriteProps as KeyruneSpriteProps
} from "@mtgkit/keyrune";
import type {
  InlineProps as ManaInlineProps,
  SpriteProps as ManaSpriteProps
} from "@mtgkit/mana";
import type { ClassValue } from "clsx";
import type { SVGAttributes } from "svelte/elements";

/** Everything else the root `<svg>` accepts, passed through to it: `style`, `id`, `data-*`, `aria-*`, event handlers. */
export interface SvgAttributes extends Omit<
  SVGAttributes<SVGSVGElement>,
  "class" | "children"
> {
  /** Extra classes, appended to the ones the props give. Takes anything Svelte's `class` attribute takes: a string, an array or an object of class names. */
  class?: ClassValue;
}

/** The rendered root `<svg>`, for `bind:ref` (Svelte's `bind:this` on a component gives the component, not its element). Not an attribute. */
interface SvgRef {
  ref?: SVGSVGElement | undefined;
}

/** `Keyrune`'s props: a set code (`set`, sprite mode) or an icon from `@mtgkit/keyrune/icons` (`icon`, inline mode), the styling props, and attributes for the `<svg>`. */
export type KeyruneProps = (
  | Omit<KeyruneSpriteProps, "class">
  | Omit<KeyruneInlineProps, "class">
) &
  SvgAttributes &
  SvgRef;

/** `Mana`'s props: a symbol code (`symbol`, sprite mode) or an icon from `@mtgkit/mana/icons` (`icon`, inline mode), the styling props, and attributes for the `<svg>`. */
export type ManaProps = (
  | Omit<ManaSpriteProps, "class">
  | Omit<ManaInlineProps, "class">
) &
  SvgAttributes &
  SvgRef;

/** The props of `KeyruneDefs` and `ManaDefs`: attributes for the root `<svg>`, with `class` appended to the core's. */
export type DefsProps = SvgAttributes;
