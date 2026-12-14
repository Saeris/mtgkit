import { defineHandler } from "void";
import { namesAt, namesHeaders, isGeneration } from "../../../src/names.ts";
import { cardIndex } from "../../../src/scryfall.ts";

// The list of every card's name of one generation of the card index (src/names.ts), which the import's page fetches to match the names in a pasted list as it is typed. For whoever is signed in, as importing is: it is the app's, to read decks with, and not a copy of Scryfall's data for anyone to take.
export const GET = defineHandler(async (c) => {
  if (!c.get("account")) {
    return new Response("Sign in to import a deck.", {
      status: 401,
      headers: { "Cache-Control": "no-store" }
    });
  }
  const generation = c.req.param("generation") ?? "";
  if (!isGeneration(generation)) {
    return c.notFound();
  }
  const text = await namesAt(
    cardIndex(),
    generation,
    new URL(c.req.url),
    (work) => {
      c.executionCtx.waitUntil(work);
    }
  );
  if (text === undefined) {
    // No such generation, or the index cannot answer just now: the page matches no names, and asks again when it is loaded again.
    return new Response("There is no list of card names here.", {
      status: 404,
      headers: { "Cache-Control": "no-store" }
    });
  }
  return new Response(text, { headers: namesHeaders });
});
