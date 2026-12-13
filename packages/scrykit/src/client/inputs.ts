// What the endpoints' request schemas share. A request is checked against its schema before it is sent, so that one Scryfall would refuse is not sent at all, and spends none of the client's pace.
import * as v from "valibot";

/** Scryfall's id for a card, a set, a bulk file or a migration: a UUID. */
export const scryfallId = v.pipe(v.string(), v.uuid());

/** Another site's id for a card or a set: Gatherer's multiverse id, MTGO's, Arena's, TCGplayer's or Cardmarket's. */
export const numericId = v.pipe(v.number(), v.integer(), v.minValue(1));

/** A set code, a collector number, a name or a search: anything but nothing. */
export const text = v.pipe(v.string(), v.nonEmpty());

/** A part of a path, as it is sent: a collector number can have a `★` in it, and a set code is the user's. */
export const segment = (value: string | number): string =>
  encodeURIComponent(String(value));
