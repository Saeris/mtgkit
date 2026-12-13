// How every schema of the client reads a value Scryfall picks from a list it adds to without notice: a layout, a frame effect, a set type, a game, a legality. Scryfall says it "may add fields at any time", and it adds values the same way (the `prepare` layout and the `tlr` format were added in 2026). So a value is read as any string, and the values known when this was written are in its type only, for an editor to offer: a card of a layout added later is read like any other, rather than failing the whole page of cards it came in.
import * as v from "valibot";

/** Any string, typed as one of `Known` or any other string. Unknown fields are kept the same way, by `v.looseObject`. */
export const open = <Known extends string>(): v.GenericSchema<
  string,
  Known | (string & Record<never, never>)
> => v.string();
