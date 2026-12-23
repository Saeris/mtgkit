import { defineHandler } from "void";
import { cardIndex } from "../../../../src/scryfall.ts";
import {
  isSearchPart,
  isSha256,
  searchPartAt
} from "../../../../src/search.ts";

// A part of the card index's search file (src/search.ts), which the deck editor fetches to search the cards in the browser. For whoever is signed in, as editing a deck is: it is the app's, to build decks with, and not a copy of Scryfall's data for anyone to take.
export const GET = defineHandler(async (c) => {
  if (!c.get("account")) {
    return new Response("Sign in to search the cards.", {
      status: 401,
      headers: { "Cache-Control": "no-store" }
    });
  }
  const part = c.req.param("part") ?? "";
  const sha256 = c.req.param("sha") ?? "";
  if (!isSearchPart(part) || !isSha256(sha256)) {
    return c.notFound();
  }
  const found = await searchPartAt(
    cardIndex(),
    part,
    sha256,
    new URL(c.req.url),
    (work) => {
      c.executionCtx.waitUntil(work);
    }
  );
  // No generation kept has a part of these bytes, or the index cannot answer just now: the page has no search, and asks again when it is loaded again.
  return (
    found ??
    new Response("There is no such part of the search file here.", {
      status: 404,
      headers: { "Cache-Control": "no-store" }
    })
  );
});
