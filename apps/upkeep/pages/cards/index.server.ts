import { defineHandler, defineHead, type InferProps } from "void";
import { home } from "../../src/home.ts";
import { cardIndex } from "../../src/scryfall.ts";
import { searchAddresses } from "../../src/search.ts";

export type Props = InferProps<typeof loader>;

/** The longest search an address is read for, in characters: more than anyone types, and less than would make the page's answer a thing to send large. */
const LONGEST = 512;

// Every card, searched by anyone: nobody signs in to look a card up, as nobody does to see a deck. The search is made in the browser (src/search.worker.ts), so the page costs the Worker this request and the parts of the search file a browser has not kept (routes/cards/search/[part]/[sha].ts), and R2 nothing where this data centre has read the file's addresses in the last five minutes (src/search.ts). The search an address asks for (`q`) is put in the field as the page is drawn, and made once the page's script runs.
export const loader = defineHandler(async (c) => ({
  asked: (c.req.query("q") ?? "").slice(0, LONGEST),
  search: (await searchAddresses(cardIndex(), new URL(c.req.url))) ?? null
}));

export const head = defineHead<Props>((_c, { asked }) => ({
  title: "Cards",
  meta: [
    {
      name: "description",
      content:
        "Search every Magic: The Gathering card by its name, its type, what it says and what it costs."
    },
    // The page of a search is one of as many as there are searches, and each is this page: nothing that reads the web is to follow them all.
    ...(asked === "" ? [] : [{ name: "robots", content: "noindex" }])
  ],
  link: [{ rel: "canonical", href: `${home()}/cards` }]
}));
