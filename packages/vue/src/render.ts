import type { SvgElement as KeyruneElement } from "@mtgkit/keyrune";
import type { SvgElement as ManaElement } from "@mtgkit/mana";
import { h, normalizeClass, type SVGAttributes, type VNode } from "vue";

/** The element description either core's `iconElement` returns. */
type SvgElement = KeyruneElement | ManaElement;

/** Every key of every member of a union (`keyof` alone keeps only the shared ones). */
type KeysOf<T> = T extends unknown ? keyof T : never;

/** A core's props for a Vue component: each member of the union without `class` (a fallthrough attribute in Vue, merged by `normalizeClass`), plus the `<svg>` attributes that fall through to the root, so TSX and strict templates accept `id`, `style`, `onClick` and the rest. Not `innerHTML` or `textContent`, which would replace the icon. */
export type WithAttributes<Props> = (Props extends unknown
  ? Omit<Props, "class">
  : never) &
  Omit<SVGAttributes, KeysOf<Props> | "innerHTML" | "textContent">;

/** The props of `KeyruneDefs` and `ManaDefs`: any `<svg>` attribute, for the root `<svg>`. */
export type DefsProps = WithAttributes<object>;

const toVNode = (node: SvgElement | string): VNode | string =>
  typeof node === "string"
    ? node
    : h(node.tag, { ...node.attributes }, node.children.map(toVNode));

/** The fallthrough `class` as the string the cores append to their own classes (`:class` may be an array or object). */
export const extraClass = (
  attrs: Record<string, unknown>
): string | undefined => normalizeClass(attrs.class) || undefined;

/** Renders a core's element description with `h()`, attribute names and values unchanged, and the component's other fallthrough attributes (everything but `class`, which the core has already merged) on the root `<svg>`. */
export const render = (
  { tag, attributes, children }: SvgElement,
  attrs: Record<string, unknown>
): VNode => {
  const { class: _class, ...rest } = attrs;
  return h(tag, { ...attributes, ...rest }, children.map(toVNode));
};
