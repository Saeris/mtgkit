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
