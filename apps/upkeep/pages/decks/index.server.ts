import { defineHandler, defineHead, type InferProps } from "void";
import { everyone } from "../../durable-objects/account.ts";
import { addressOf, askedOf, PAGE } from "../../src/browse.ts";
import { home } from "../../src/home.ts";
import { ratedBy } from "../../src/rated-by.ts";
import { shown } from "./_everyone";

export type Props = InferProps<typeof loader>;

// Everyone's decks, for anyone: a deck record is public, so nobody signs in to see the list of them, as nobody does to see one (pages/at/[repo]/[rkey].server.ts). It is the list as it was last read (src/listing.ts), which no visit waits on, as it answers what the address asks of it (src/browse.ts): a search is its address, and the server answers it whole.
export const loader = defineHandler(async (c) => {
  // Every `c` an address has, since a form that is sent without the page's script sends one for each colour ticked.
  const asked = askedOf({
    ...c.req.query(),
    c: (c.req.queries("c") ?? []).join("")
  });
  const { decks, ...answer } = await everyone.find(asked);
  const prompt = ratedBy();
  return {
    asked,
    // Whether decks are rated here, and so whether the list can be put in the order of their ratings.
    rated: prompt !== undefined,
    decks: decks.map((deck) => shown(deck, asked.format, prompt)),
    ...answer
  };
});

export const head = defineHead<Props>((_c, { asked }) => ({
  title: asked.q === "" ? "Public decks" : `${asked.q} · Public decks`,
  // One address for one search, however its parts were ordered or spelt by whoever wrote it.
  link: [
    {
      rel: "canonical",
      href: `${home()}${addressOf({ ...asked, shown: PAGE })}`
    }
  ]
}));
