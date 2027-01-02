// The search file the card index keeps (@mtgkit/scrykit/dataset), a row a card in six parts, which the deck editor and the page of every card (pages/cards/index.tsx) search in the browser: every search as it is typed, with nothing asked of the Worker but the parts, once. A part is asked for by the SHA-256 of its bytes, so it is kept as the list of names is (src/names.ts): by the browser for good, and one a day's cards did not change is not fetched again; and by the Cache API in each of Cloudflare's data centres, so that R2 is read for it once a generation in each. The rules text, and what fewer searches ask (power, keyword abilities, printings), are parts of their own that the page fetches only when a search reads them, and so are the cards' Oracle ids, which it fetches when a card found is first to be led on from to its own page (pages/cards/[oracle].tsx).
import { SEARCH_PARTS, type SearchPart } from "@mtgkit/scrykit/dataset";
import * as v from "valibot";
import type { Cards } from "./cards.ts";

export const isSearchPart = (text: string): text is SearchPart =>
  SEARCH_PARTS.some((part) => part === text);

/** A SHA-256 as the index's manifest writes it. */
export const isSha256 = (text: string): boolean => /^[0-9a-f]{64}$/u.test(text);

/** Where the app serves a part (routes/cards/search/[part]/[sha].ts). */
export const searchPath = (part: SearchPart, sha256: string): string =>
  `/cards/search/${part}/${sha256}`;

/** Where a page fetches each part of a search file. A generation built before the `more` part was written has none, and a search that reads it says so (src/search.worker.ts); one built before `oracles` was has none of that, and its cards lead to no page of their own. */
export type SearchPaths = Record<
  Exclude<SearchPart, "more" | "oracles">,
  string
> & {
  more?: string;
  oracles?: string;
};

/** Where a page fetches each part of the live generation's search file, and how many cards it has. */
export interface SearchAddresses {
  cards: number;
  parts: SearchPaths;
}

const addresses = v.object({
  cards: v.number(),
  parts: v.object({
    cards: v.string(),
    ids: v.string(),
    text: v.string(),
    rank: v.string(),
    more: v.optional(v.string()),
    oracles: v.optional(v.string())
  })
});

/** The addresses as something kept or sent has them (the Cache API's copy, the answer of routes/cards/search/addresses.ts), or nothing where that is not what it has. */
export const addressesOf = (kept: unknown): SearchAddresses | undefined => {
  const read = v.safeParse(addresses, kept);
  if (!read.success) {
    return undefined;
  }
  const { more, oracles, ...parts } = read.output.parts;
  return {
    cards: read.output.cards,
    parts: {
      ...parts,
      ...(more === undefined ? {} : { more }),
      ...(oracles === undefined ? {} : { oracles })
    }
  };
};

/** For how long, in seconds, a data centre gives the addresses it last read without reading them again. The page that searches the cards is anyone's to open (pages/cards/index.server.ts), and finding the live generation is two reads of R2: asked of the index at every visit, something that opened the page as often as the Worker's 100,000 requests a day allow would spend 200,000 of the day's 290,322 reads (src/budgets.ts) on it, and leave the decks' pages without their pictures. Kept this long, it is two reads every five minutes in each data centre, however many open it. A generation published meanwhile is found that much later, which costs nothing: the parts of the one before are kept by the index and by the data centre, and are still the cards of at most a day ago. */
export const ADDRESSES_KEPT = 300;

/** What keeps the addresses, which is the Cache API's cache where the Worker runs. */
export type AddressesKept = Pick<Cache, "match" | "put">;

/**
 * The addresses of the live generation's search file, or nothing when the index cannot answer or its generation has none, and the page has no search. From this data centre's copy where it has one, and from the index otherwise (charged), then kept there for `ADDRESSES_KEPT`. That there are none is not kept: the index is asked again at the next visit, which reads nothing where it cannot answer.
 * @param at an address of this app, whose origin the copy is kept under.
 */
export const searchAddresses = async (
  cards: Pick<Cards, "search">,
  at: URL,
  kept?: AddressesKept
): Promise<SearchAddresses | undefined> => {
  const cache = kept ?? (await caches.open("card-search"));
  const key = new URL("/cards/search/live", at);
  const had = await cache.match(key);
  if (had) {
    const read = addressesOf(await had.json());
    if (read !== undefined) {
      return read;
    }
  }
  const live = await cards.search();
  if (live === undefined) {
    return undefined;
  }
  const found: SearchAddresses = {
    cards: live.cards,
    parts: {
      cards: searchPath("cards", live.parts.cards.sha256),
      ids: searchPath("ids", live.parts.ids.sha256),
      text: searchPath("text", live.parts.text.sha256),
      rank: searchPath("rank", live.parts.rank.sha256),
      ...(live.parts.more === undefined
        ? {}
        : { more: searchPath("more", live.parts.more.sha256) }),
      ...(live.parts.oracles === undefined
        ? {}
        : { oracles: searchPath("oracles", live.parts.oracles.sha256) })
    }
  };
  await cache.put(
    key,
    Response.json(found, {
      headers: { "Cache-Control": `max-age=${ADDRESSES_KEPT}` }
    })
  );
  return found;
};

/** How a part is answered for: kept for good by whoever has it, as its address names its bytes. The ids, of the printings and of the cards, are bytes; the rest is text, said to be plain so that Cloudflare compresses it on its way. */
export const searchHeaders = (part: SearchPart): Record<string, string> => ({
  "Content-Type":
    part === "ids" || part === "oracles"
      ? "application/octet-stream"
      : "text/plain; charset=utf-8",
  "Cache-Control": "public, max-age=31536000, immutable",
  "X-Content-Type-Options": "nosniff"
});

/**
 * A part, from this data centre's copy where it has one, and from the index otherwise (charged), then kept there. Nothing when no generation has a part of those bytes or the index cannot answer.
 * @param address the part's address on this app, which is its key in the Cache API.
 * @param keep what keeps the Worker running until the copy is made, once the answer has gone.
 */
export const searchPartAt = async (
  cards: Cards,
  part: SearchPart,
  sha256: string,
  address: URL,
  keep: (work: Promise<unknown>) => void
): Promise<Response | undefined> => {
  const cache = await caches.open("card-search");
  const kept = await cache.match(address);
  if (kept) {
    return kept;
  }
  const body = await cards.searchPart(part, sha256);
  if (!(body instanceof Uint8Array)) {
    return undefined;
  }
  // A copy whose buffer is its own, which is what a Response takes.
  const answer = new Response(new Uint8Array(body), {
    headers: searchHeaders(part)
  });
  keep(cache.put(address, answer.clone()));
  return answer;
};
