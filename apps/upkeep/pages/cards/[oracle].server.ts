import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import { cardPath, isOracleId, pageOf } from "../../src/card.ts";
import { cardEmbed } from "../../src/discord-card-embed.ts";
import { home } from "../../src/home.ts";
import { oracleCard } from "../../src/scryfall.ts";

export type Props = InferProps<typeof loader>;

// A card at its own address, for anyone: `/cards/<the card's Oracle id>`, which is the card's own whichever printing of it is meant, so that a card has one page and a link to it leads to the same page for good. It is read from the card index and from nothing else (src/card.ts): the page costs the Worker this request and R2 two reads, and those once an hour in each data centre. Its pictures are asked of Scryfall's image host by whoever looks.
export const loader = defineHandler(async (c) => {
  const oracle = c.req.param("oracle") ?? "";
  // Anything that is not an id, written as Scryfall writes one, is no card's address: nothing is read to say so.
  if (!isOracleId(oracle)) {
    return c.notFound();
  }
  const found = await oracleCard(oracle, new URL(c.req.url));
  if (found === null) {
    return c.notFound();
  }
  if (found === undefined) {
    // The card may well be there: what cannot be done is read it, with the day's reads of R2 spent or the index not answering.
    throw new HTTPException(503, {
      message: "The cards cannot be read just now."
    });
  }
  return pageOf(found);
});

// What a link to the card unfurls as: its name, what it says in a line, and its picture, which whatever unfurls it asks of Scryfall's image host as a browser does.
export const head = defineHead<Props>((_c, page) => {
  const { oracle, name, says, picture, tint } = page;
  const canonical = `${home()}${cardPath(oracle)}`;
  // Discord draws this in place of the Open Graph card below, which it falls back to when it cannot (src/discord-card-embed.ts), as it does a deck's.
  const embed = cardEmbed({ page, url: canonical });
  return {
    title: name,
    link: [{ rel: "canonical", href: canonical }],
    script:
      embed === undefined
        ? []
        : [
            {
              id: "discord:component-embed",
              type: "application/json",
              innerHTML: embed
            }
          ],
    meta: [
      { name: "description", content: says },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Upkeep" },
      { property: "og:title", content: name },
      { property: "og:description", content: says },
      { property: "og:url", content: canonical },
      { property: "og:image", content: picture },
      { property: "og:image:type", content: "image/jpeg" },
      // Scryfall's `normal` picture of a card, which is upright: given, a platform lays it out without fetching it to measure it.
      { property: "og:image:width", content: "488" },
      { property: "og:image:height", content: "680" },
      { property: "og:image:alt", content: `${name}, the card` },
      // The picture small, beside the words: a card is upright, and drawn large under them it is taller than the window of a chat.
      { name: "twitter:card", content: "summary" },
      ...(tint === undefined ? [] : [{ name: "theme-color", content: tint }])
    ]
  };
});
