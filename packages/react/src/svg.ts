import type { SvgElement as KeyruneElement } from "@mtgkit/keyrune";
import type { SvgElement as ManaElement } from "@mtgkit/mana";
import {
  createElement,
  type ComponentPropsWithoutRef,
  type ReactElement,
  type Ref
} from "react";

/** The element tree either core's `iconElement` returns. */
type SvgElement = KeyruneElement | ManaElement;

/**
 * The attribute names the cores emit that React spells differently. Every other name they emit is the same in React: `viewBox`, `height`, `width`, `x`, `y`, `x1`–`y2`, `href`, `d`, `fill`, `stroke`, `color`, `transform`, `offset`, `id`, `role` and `aria-*`.
 *
 * The cores type attributes as plain records, so this list is read from what they produce: `class` on every root, `stop-color` on gradient stops, `stroke-width` on Mana's snow halo. A test walks every code of both cores through every mode and fails if a name outside this list contains a hyphen (other than `aria-*`).
 */
export const reactNames: Readonly<Record<string, string>> = {
  class: "className",
  "stop-color": "stopColor",
  "stroke-width": "strokeWidth"
};

/** The attributes a component passes through to its root `<svg>`: everything React allows on an `<svg>` except children and the component's own props. */
export type SvgProps<Own extends PropertyKey> = Omit<
  ComponentPropsWithoutRef<"svg">,
  "children" | "dangerouslySetInnerHTML" | Own
>;

/** Renders a core's element tree as React elements, with `root` (pass-through attributes and the ref) added to the outermost `<svg>`, where they win over the core's attributes. */
export const toReact = (
  { tag, attributes, children }: SvgElement,
  root?: object & { ref?: Ref<SVGSVGElement> | undefined }
): ReactElement =>
  createElement(
    tag,
    {
      ...Object.fromEntries(
        Object.entries(attributes).map(([name, value]) => [
          reactNames[name] ?? name,
          value
        ])
      ),
      ...root
    },
    ...children.map((child) =>
      typeof child === "string" ? child : toReact(child)
    )
  );

/** The props of `KeyruneDefs` and `ManaDefs`: any `<svg>` attribute, for the root `<svg>`. */
export type DefsProps = SvgProps<never>;

/** Renders a core's `sharedDefs()` with `className` appended to the core's class (which keeps the `<svg>` out of the layout) and the other attributes over the core's. */
export const renderDefs = (
  defs: SvgElement,
  { className, ...rest }: DefsProps
): ReactElement => {
  const root: DefsProps = {
    ...rest,
    className: [defs.attributes.class, className].filter(Boolean).join(" ")
  };
  return toReact(defs, root);
};

/**
 * Renders a React component's props through a core: the keys the core reads (its `propNames`) go to `iconElement`, `className` as its `class`, and everything else onto the root `<svg>` with the ref. `provided` is the sprite URL from a `SpriteProvider`, used in sprite mode when the `sprite` prop is absent; without either, the core's default applies.
 */
export const renderIcon = <Core>(
  iconElement: (props: Core) => SvgElement,
  propNames: ReadonlyArray<keyof Core & string>,
  { className, ...props }: { readonly className?: string | undefined },
  ref: Ref<SVGSVGElement> | undefined,
  provided: string | undefined
): ReactElement => {
  const names = new Set<string>(propNames);
  const core: Record<string, unknown> = {};
  const rest: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(props)) {
    (names.has(name) ? core : rest)[name] = value;
  }
  // `class` is not in the types, but plain JavaScript can pass it: merged with `className` rather than written beside it as a second class attribute.
  core.class = [className, core.class].filter(Boolean).join(" ");
  if (!core.icon) core.sprite ??= provided;
  // Only a ref that exists: an undefined one would still be serialised into a React Server Components payload.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the keys are the core's own (`propNames`), from a props type built on the core's.
  return toReact(iconElement(core as Core), ref ? { ...rest, ref } : rest);
};
