// The search file the card index keeps (@mtgkit/scrykit/dataset), a row a card in five parts, which the deck editor searches in the browser: every search as it is typed, with nothing asked of the Worker but the parts, once. A part is asked for by the SHA-256 of its bytes, so it is kept as the list of names is (src/names.ts): by the browser for good, and one a day's cards did not change is not fetched again; and by the Cache API in each of Cloudflare's data centres, so that R2 is read for it once a generation in each. The rules text, and what fewer searches ask (power, keyword abilities, printings), are parts of their own that the page fetches only when a search reads them.
import { SEARCH_PARTS, type SearchPart } from "@mtgkit/scrykit/dataset";
import type { Cards } from "./cards.ts";

export const isSearchPart = (text: string): text is SearchPart =>
  SEARCH_PARTS.some((part) => part === text);

/** A SHA-256 as the index's manifest writes it. */
export const isSha256 = (text: string): boolean => /^[0-9a-f]{64}$/u.test(text);

/** Where the app serves a part (routes/cards/search/[part]/[sha].ts). */
export const searchPath = (part: SearchPart, sha256: string): string =>
  `/cards/search/${part}/${sha256}`;

/** Where a page fetches each part of a search file. A generation built before the `more` part was written has none, and a search that reads it says so (src/search.worker.ts). */
export type SearchPaths = Record<Exclude<SearchPart, "more">, string> & {
  more?: string;
};

/** Where the editor's page fetches each part of the live generation's search file, and how many cards it has. */
export interface SearchAddresses {
  cards: number;
  parts: SearchPaths;
}

/** The addresses of the live generation's search file, or nothing when the index cannot answer or its generation has none, and the page has no search. */
export const searchAddresses = async (
  cards: Cards
): Promise<SearchAddresses | undefined> => {
  const live = await cards.search();
  return live === undefined
    ? undefined
    : {
        cards: live.cards,
        parts: {
          cards: searchPath("cards", live.parts.cards.sha256),
          ids: searchPath("ids", live.parts.ids.sha256),
          text: searchPath("text", live.parts.text.sha256),
          rank: searchPath("rank", live.parts.rank.sha256),
          ...(live.parts.more === undefined
            ? {}
            : { more: searchPath("more", live.parts.more.sha256) })
        }
      };
};

/** How a part is answered for: kept for good by whoever has it, as its address names its bytes. The ids are bytes; the rest is text, said to be plain so that Cloudflare compresses it on its way. */
export const searchHeaders = (part: SearchPart): Record<string, string> => ({
  "Content-Type":
    part === "ids" ? "application/octet-stream" : "text/plain; charset=utf-8",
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
