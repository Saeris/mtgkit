// The list of every card's name that the card index keeps (@mtgkit/scrykit/dataset), for matching a name as a person wrote it: the import's page matches each line as it is typed, and the import matches again the lines it could not find, so that a name written in another case, without its accents or its apostrophe, or a slip away from a card's, is read as the card it is. The list is read whole, every name at once, so it is kept: by the browser for good, since its address names its generation and a generation never changes, and by the Cache API in each of Cloudflare's data centres, so that R2 is read for it once a generation in each.
import { createNameMatcher, type NameMatcher } from "@mtgkit/scrykit/dataset";
import type { Cards } from "./cards.ts";

/** A generation's name, as the index names them: the time Scryfall made its file, to the second. */
export const isGeneration = (text: string): boolean =>
  /^\d{8}T\d{6}Z$/u.test(text);

/** Where the app serves a generation's list (routes/cards/names/[generation].ts). */
export const namesPath = (generation: string): string =>
  `/cards/names/${generation}`;

/** Where the import's page fetches the list: the live generation's, or nothing when the index cannot answer or its generation has no list, and the page matches no names. */
export const namesAddress = async (
  cards: Cards
): Promise<string | undefined> => {
  const live = await cards.generation();
  return live?.names === undefined ? undefined : namesPath(live.generation);
};

/** How the list is answered for: kept for good by whoever has it, as its address names a generation, which never changes. */
export const namesHeaders = {
  "Content-Type": "text/plain; charset=utf-8",
  "Cache-Control": "public, max-age=31536000, immutable",
  "X-Content-Type-Options": "nosniff"
};

/**
 * A generation's list, from this data centre's copy where it has one, and from the index otherwise (one read, charged), then kept there. Nothing when the generation has no list or the index cannot answer.
 * @param address the list's address on this app, which is its key in the Cache API.
 * @param keep what keeps the Worker running until the copy is made, once the answer has gone.
 */
export const namesAt = async (
  cards: Cards,
  generation: string,
  address: URL,
  keep: (work: Promise<unknown>) => void
): Promise<string | undefined> => {
  const cache = await caches.open("card-names");
  const kept = await cache.match(address);
  if (kept) {
    return kept.text();
  }
  const text = await cards.names(generation);
  if (typeof text !== "string") {
    return undefined;
  }
  keep(cache.put(address, new Response(text, { headers: namesHeaders })));
  return text;
};

// The matcher of the last generation an import needed, for as long as this instance of the Worker runs: making one reads every name, which an import that finds every card by its name as written never needs, and one that does need not do twice.
let made: { generation: string; matcher: NameMatcher } | undefined;

/** The matcher over the live generation's list, for an import: nothing when there is no list to be had, and the import then matches names only against the cards it found. */
export const liveMatcher = async (
  cards: Cards,
  origin: string,
  keep: (work: Promise<unknown>) => void
): Promise<NameMatcher | undefined> => {
  const live = await cards.generation();
  if (live?.names === undefined) {
    return undefined;
  }
  if (made?.generation === live.generation) {
    return made.matcher;
  }
  const text = await namesAt(
    cards,
    live.generation,
    new URL(namesPath(live.generation), origin),
    keep
  );
  if (text === undefined) {
    return undefined;
  }
  made = {
    generation: live.generation,
    matcher: createNameMatcher(text.split("\n"))
  };
  return made.matcher;
};
