// A card by itself, at an address of its own (pages/cards/[oracle].tsx): what the card index has of it (@mtgkit/scrykit/dataset), found by the card's Oracle id, which every printing of it has and no other card. The page is anyone's to open, and there is one for each of about 35,000 cards, so what it may spend is said here. It reads the index and nothing else: never Scryfall's API, which shuts out a client that asks it as often as a page anyone can open may be opened, and never this app's copies of the pictures (src/pictures.ts), which would write every card's to R2 for whatever walked the pages. A card costs R2 two reads, charged as every read is (src/budgets.ts), and those once an hour in each data centre.
import {
  facesOf,
  scryfallPage,
  tint,
  type Face
} from "@mtgkit/decklist-tile/view";
import { formats } from "@mtgkit/formats";
import {
  card as shape,
  type Card,
  type CardIndex
} from "@mtgkit/scrykit/dataset";
import * as v from "valibot";
import type { Spender } from "./budgets.ts";
import { mostReads } from "./cards.ts";
import { likeOf, pictureOf } from "./finding.ts";

/** Whether `text` is an id as Scryfall writes one, in lower case: what a card's page is asked for by. */
export const isOracleId = (text: string): boolean =>
  /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(text);

/** Where a card's page is. */
export const cardPath = (oracle: string): `/cards/${string}` =>
  `/cards/${oracle}`;

/** For how long, in seconds, a data centre gives the card it last read without reading it again. A card changes when it is printed again, reworded, or banned somewhere, none of which the index has sooner than a day after: an hour more is not told from that. */
export const CARD_KEPT = 3600;

/** What keeps a card, which is the Cache API's cache where the Worker runs. */
export type CardKept = Pick<Cache, "match" | "put">;

/**
 * The card of an Oracle id: the printing that stands for it, as a search shows it. Null where the index has no such card, and nothing when the index cannot answer (no bucket bound, the day's reads spent, a read that failed), which is said in the Worker's log. From this data centre's copy where it has one; otherwise from the index, charged before it is read, and kept for `CARD_KEPT`. That there is no such card is not kept: every address that is not a card's would be a thing to keep.
 * @param at an address of this app, whose origin the copy is kept under.
 */
export const cardBy = async (
  { index, budget }: { index: CardIndex | undefined; budget: Spender },
  oracle: string,
  at: URL,
  kept?: CardKept
): Promise<Card | null | undefined> => {
  const cache = kept ?? (await caches.open("cards"));
  const key = new URL(`/cards/kept/${oracle}`, at);
  const had = await cache.match(key);
  if (had) {
    const read = v.safeParse(shape, await had.json());
    if (read.success) {
      return read.output;
    }
  }
  if (index === undefined) {
    return undefined;
  }
  const identifiers = [{ oracle_id: oracle }];
  const most = mostReads(identifiers);
  const charged = new Date();
  if (!(await budget.spend({ "r2-reads": most }))) {
    return undefined;
  }
  let looked;
  try {
    looked = await index.lookup(identifiers);
  } catch (error) {
    // Everything charged is kept: how much was read before it failed is not known.
    console.warn(
      "Upkeep's card index could not answer for a card's page:",
      error instanceof Error ? error.message : String(error)
    );
    return undefined;
  }
  budget.refund({ "r2-reads": most - looked.reads }, charged);
  const [found] = looked.found;
  if (found === undefined) {
    return null;
  }
  await cache.put(
    key,
    Response.json(found, {
      headers: { "Cache-Control": `max-age=${CARD_KEPT}` }
    })
  );
  return found;
};

/** How a card stands in a format, in the words its page says it in. */
const STANDINGS: Record<string, string> = {
  legal: "Legal",
  restricted: "Restricted",
  banned: "Banned"
};

/** What a card's page shows. */
export interface CardPage {
  oracle: string;
  /** The card's whole name, both of them for a card of two. */
  name: string;
  /** Its faces, each picture at Scryfall's own address for it. */
  faces: Face[];
  /** The page on Scryfall of the printing shown. */
  scryfall: string;
  /** Each format a deck is built for here, and how the card stands in it: `Legal`, `Restricted`, `Banned` or `Not legal`. */
  standings: Array<{ key: string; name: string; standing: string }>;
  /** The searches the card opens onto, each as it is typed (src/finding.ts, `likeOf`). */
  like: string[];
  /** The card in a line, for what unfurls a link to it: its type, and what it says. */
  says: string;
  /** The front of the printing shown, a JPEG, which more of what unfurls a link can draw than can a WebP. */
  picture: string;
  /** The colour of the card's first colour, for the edge of what a link unfurls as. */
  tint?: string;
}

/** The longest a card is said in a line, in characters: about what an unfurled link shows of one. */
const SAID = 300;

/** What the page of `card` shows. Its pictures are asked of Scryfall's image host by whoever looks, as the cards a search finds are. */
export const pageOf = (card: Card): CardPage => {
  const faces = facesOf(card, (url) => url);
  const said = faces
    .map(({ type, text }) => [type, text].filter(Boolean).join(": "))
    .join(" // ")
    .replaceAll(/\s+/gu, " ");
  const colour = tint(card.color_identity[0] ?? "");
  return {
    oracle: card.oracle_id ?? "",
    name: card.name,
    faces,
    scryfall: scryfallPage(card),
    standings: formats.map(({ key, name }) => ({
      key,
      name,
      standing: STANDINGS[card.legalities?.[key] ?? ""] ?? "Not legal"
    })),
    // The card's colours are not among what the index keeps of it, so the search for the cards that would take its place, which asks them, is offered for a land alone, whose place is by its identity.
    like: likeOf(
      {
        type: card.type_line,
        identity: ["W", "U", "B", "R", "G"]
          .filter((letter) => card.color_identity.includes(letter))
          .join(""),
        mv: card.cmc
      },
      card.keywords
    ),
    says: said.length > SAID ? `${said.slice(0, SAID - 1).trimEnd()}…` : said,
    picture: pictureOf(card.id, "normal"),
    ...(colour === undefined ? {} : { tint: colour })
  };
};
