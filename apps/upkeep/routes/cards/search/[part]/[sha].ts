import { defineHandler } from "void";
import { cardIndex } from "../../../../src/scryfall.ts";
import {
  isSearchPart,
  isSha256,
  searchPartAt
} from "../../../../src/search.ts";

// A part of the card index's search file (src/search.ts), which a page fetches to search the cards in the browser. For anyone, as the page that searches every card is (pages/cards/index.server.ts): what it holds of the cards is what Scryfall publishes of them for anyone to take. A part asked for costs a request to the Worker and nothing else, once this data centre has its copy.
export const GET = defineHandler(async (c) => {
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
