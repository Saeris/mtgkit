/** Props that Svelte tracks, as `$state` is only available in `.svelte` and `.svelte.ts` files. */
export const reactive = <T extends object>(value: T): T => {
  const state = $state(value);
  return state;
};
