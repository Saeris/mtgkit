import {
  iconElement,
  propNames,
  sharedDefs,
  type InlineProps,
  type SpriteProps
} from "@mtgkit/mana";
import type { ReactElement, Ref } from "react";
import { renderDefs, renderIcon, type DefsProps, type SvgProps } from "./svg";

/**
 * `Mana`'s props: `@mtgkit/mana`'s props with React's `className` in place of `class`, plus any other `<svg>` attribute, which lands on the root `<svg>`.
 *
 * Either `symbol` (sprite mode: a code string, autocompleted but any string is accepted, since codes often come from card data at runtime) or `icon` (inline mode: an icon from `@mtgkit/mana/icons`), never both.
 */
export type ManaProps = (
  | Omit<SpriteProps, "class">
  | Omit<InlineProps, "class">
) &
  SvgProps<keyof SpriteProps | keyof InlineProps>;

/** Renders `props` through the core's `iconElement`. `provided` is the sprite URL from a `SpriteProvider`, used when the `sprite` prop is absent; without either, the core's default applies. */
export const renderMana = (
  props: ManaProps,
  ref: Ref<SVGSVGElement> | undefined,
  provided?: string
): ReactElement => renderIcon(iconElement, propNames, props, ref, provided);

/**
 * Both gradients Mana's inline icons use (`ms-grad`, `ms-mechanic`), once, in a zero-size `<svg class="ms-defs">` (`@mtgkit/mana/css` takes it out of the layout). Render it once in the root layout, before any icon and outside anything that can be hidden: inline gradient icons each carry a copy of their gradient under a shared id, and the page paints all of them with the first copy, which paints nothing when it sits in `display: none`.
 *
 * Reads no context, so it is the same component in React Server Components.
 */
export const ManaDefs = (props: DefsProps): ReactElement =>
  renderDefs(sharedDefs(), props);
