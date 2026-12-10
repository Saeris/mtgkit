import {
  iconElement,
  propNames,
  sharedDefs,
  type InlineProps,
  type SpriteProps
} from "@mtgkit/keyrune";
import type { ReactElement, Ref } from "react";
import { renderDefs, renderIcon, type DefsProps, type SvgProps } from "./svg";

/**
 * `Keyrune`'s props: `@mtgkit/keyrune`'s props with React's `className` in place of `class`, plus any other `<svg>` attribute, which lands on the root `<svg>`.
 *
 * Either `set` (sprite mode: a code string, autocompleted but any string is accepted, since codes often come from card data at runtime) or `icon` (inline mode: an icon from `@mtgkit/keyrune/icons`), never both.
 */
export type KeyruneProps = (
  | Omit<SpriteProps, "class">
  | Omit<InlineProps, "class">
) &
  SvgProps<keyof SpriteProps | keyof InlineProps>;

/** Renders `props` through the core's `iconElement`. `provided` is the sprite URL from a `SpriteProvider`, used when the `sprite` prop is absent; without either, the core's default applies. */
export const renderKeyrune = (
  props: KeyruneProps,
  ref: Ref<SVGSVGElement> | undefined,
  provided?: string
): ReactElement => renderIcon(iconElement, propNames, props, ref, provided);

/**
 * Every gradient Keyrune's inline icons use, once, in a zero-size `<svg class="ss-defs">` (`@mtgkit/keyrune/css` takes it out of the layout). Render it once in the root layout, before any icon and outside anything that can be hidden: inline gradient icons each carry a copy of their gradient under a shared id, and the page paints all of them with the first copy, which paints nothing when it sits in `display: none`.
 *
 * Reads no context, so it is the same component in React Server Components.
 */
export const KeyruneDefs = (props: DefsProps): ReactElement =>
  renderDefs(sharedDefs(), props);
