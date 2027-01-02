import { defineHandler } from "void";
import { cardIndex } from "../../../src/scryfall.ts";
import { ADDRESSES_KEPT, searchAddresses } from "../../../src/search.ts";

// Where the parts of the card index's search file are (src/search.ts), for a page that was not sent them: the palette finds cards from any page (pages/_card-finds.tsx), and asks for this the first time a card is searched for there, so that the pages nobody searches from are sent nothing of it. For anyone, as the page that searches every card is, which is sent the same with its own props. It costs a request to the Worker, and R2 nothing where this data centre has read the addresses in the last five minutes; a browser keeps the answer as long, and asks once however much is typed.
export const GET = defineHandler(async (c) => {
  const search = await searchAddresses(cardIndex(), new URL(c.req.url));
  return search === undefined
    ? // The index cannot answer just now, or its generation has no search file: asked again at the next search.
      c.json({ search: null }, 200, { "Cache-Control": "no-store" })
    : c.json({ search }, 200, {
        "Cache-Control": `public, max-age=${ADDRESSES_KEPT}`
      });
});
