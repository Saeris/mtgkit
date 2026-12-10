/** Splits a component's props into the keys a core reads (its `propNames`), for `iconElement`, and the rest, which go on the root `<svg>`. */
export const partition = (
  props: object,
  propNames: readonly string[]
): [core: Record<string, unknown>, rest: Record<string, unknown>] => {
  const names = new Set(propNames);
  const core: Record<string, unknown> = {};
  const rest: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(props)) {
    (names.has(name) ? core : rest)[name] = value;
  }
  return [core, rest];
};

/** The markup of a core's root `<svg>` children, serialised by the core (the component renders the root itself, so that extra attributes land on it): the root without attributes is exactly `<svg>` and `</svg>` around them. */
export const children = <Element extends { readonly attributes: object }>(
  root: Element,
  serialize: (element: Element) => string
): string =>
  serialize({ ...root, attributes: {} }).slice(
    "<svg>".length,
    -"</svg>".length
  );
