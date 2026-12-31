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
  type About,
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

/** A card as its page has it: the printing that stands for it, and what the index keeps of the card apart from any printing, its every printing and the rulings on it, where the index's generation has that. */
export interface Whole {
  card: Card;
  about?: About;
}

/** A card as a data centre keeps it. A copy kept by a deploy that kept another shape is read from the index again. */
const whole = v.object({
  card: shape,
  about: v.exactOptional(
    v.object({
      printings: v.array(
        v.object({
          id: v.string(),
          set: v.string(),
          collector_number: v.string(),
          set_name: v.exactOptional(v.string()),
          rarity: v.exactOptional(v.string()),
          released_at: v.exactOptional(v.string())
        })
      ),
      rulings: v.array(
        v.object({
          published_at: v.string(),
          source: v.string(),
          comment: v.string()
        })
      )
    })
  )
});

/** The most objects reading what is kept of a card apart from its printings can read, after a lookup of the card: the pointer and the manifest, should the reader's copy of them have aged since, and the shard; and all of it again, as a lookup is charged, since a publish that lands while it reads makes the reader read everything again in the new generation. */
const ABOUT_READS = 2 * 3;

/**
 * The card of an Oracle id: the printing that stands for it, as a search shows it, with its every printing and the rulings on it. Null where the index has no such card, and nothing when the index cannot answer (no bucket bound, the day's reads spent, a read that failed), which is said in the Worker's log. From this data centre's copy where it has one; otherwise from the index, charged before it is read, and kept for `CARD_KEPT`. That there is no such card is not kept: every address that is not a card's would be a thing to keep.
 * @param at an address of this app, whose origin the copy is kept under.
 */
export const cardBy = async (
  { index, budget }: { index: CardIndex | undefined; budget: Spender },
  oracle: string,
  at: URL,
  kept?: CardKept
): Promise<Whole | null | undefined> => {
  const cache = kept ?? (await caches.open("cards"));
  const key = new URL(`/cards/kept/${oracle}`, at);
  const had = await cache.match(key);
  if (had) {
    const read = v.safeParse(whole, await had.json());
    if (read.success) {
      return read.output;
    }
  }
  if (index === undefined) {
    return undefined;
  }
  const identifiers = [{ oracle_id: oracle }];
  const most = mostReads(identifiers) + ABOUT_READS;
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
  const [card] = looked.found;
  if (card === undefined) {
    budget.refund({ "r2-reads": most - looked.reads }, charged);
    return null;
  }
  // The card is the page; its printings and rulings are more of it. Where they cannot be read the card is shown without them, and is not kept, so that the next asking reads them.
  let more;
  try {
    more = await index.about(oracle);
  } catch (error) {
    console.warn(
      "Upkeep's card index could not answer for a card's printings and rulings:",
      error instanceof Error ? error.message : String(error)
    );
    return { card };
  }
  budget.refund(
    { "r2-reads": most - looked.reads - (more?.reads ?? 0) },
    charged
  );
  const found: Whole = more?.about ? { card, about: more.about } : { card };
  await cache.put(
    key,
    Response.json(found, {
      headers: { "Cache-Control": `max-age=${CARD_KEPT}` }
    })
  );
  return found;
};

/** A side of a card as another printing of it has that side: Scryfall's picture of the same side, by that printing's id, as the cards a search finds are shown. `image` is the picture of the side the page has, which says which side it is. */
export const printingPicture = (image: string, id: string): string =>
  pictureOf(id, "normal").replace(
    "/front/",
    image.includes("/back/") ? "/back/" : "/front/"
  );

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
  /** The card's printings, the one shown first and then the newest first, no more than `PRINTINGS` of them: each by what names it, its picture's id, and its page on Scryfall. None where the index's generation keeps none. */
  printings: Array<{
    id: string;
    /** The set's name, or its code where the index has no name for it. */
    set: string;
    /** Its code and collector number, as a decklist names a printing: `FDC 213`. */
    numbered: string;
    rarity?: string;
    year?: string;
    scryfall: string;
  }>;
  /** How many printings the card has in all, and Scryfall's list of them, for a card with more than are listed here. */
  printed: number;
  everyPrinting: string;
  /** The rulings on the card, the oldest first. */
  rulings: Array<{ published: string; comment: string }>;
}

/** The most printings a card's page lists. A basic land has near a thousand, which is a page of nothing else and half a megabyte of it; the rest are a link away, on Scryfall. */
export const PRINTINGS = 60;

/** The longest a card is said in a line, in characters: about what an unfurled link shows of one. */
const SAID = 300;

/** What the page of `card` shows. Its pictures are asked of Scryfall's image host by whoever looks, as the cards a search finds are. */
export const pageOf = ({ card, about }: Whole): CardPage => {
  const every = about?.printings ?? [];
  // The printing the page shows is first, whatever its age, so that the list starts where the page does.
  const listed = [
    ...every.filter(({ id }) => id === card.id),
    ...every.filter(({ id }) => id !== card.id)
  ].slice(0, PRINTINGS);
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
    ...(colour === undefined ? {} : { tint: colour }),
    printings: listed.map((printing) => ({
      id: printing.id,
      set: printing.set_name ?? printing.set.toUpperCase(),
      numbered: `${printing.set.toUpperCase()} ${printing.collector_number}`,
      ...(printing.rarity === undefined ? {} : { rarity: printing.rarity }),
      ...(printing.released_at === undefined
        ? {}
        : { year: printing.released_at.slice(0, 4) }),
      scryfall: scryfallPage(printing)
    })),
    printed: every.length,
    everyPrinting: `https://scryfall.com/search?q=${encodeURIComponent(`oracleid:${card.oracle_id ?? ""}`)}&unique=prints&order=released`,
    rulings: (about?.rulings ?? []).map(({ published_at, comment }) => ({
      published: published_at,
      comment
    }))
  };
};
