// Scryfall's card data, as this app asks for it: every card of an Arena export when a deck is saved, the set codes when one is written back out, and the cards of a saved deck when it is shown. The cards are looked up in the card index first (src/cards.ts), and asked of Scryfall's API only where the index cannot give them.
import { env as bindings } from "cloudflare:workers";
import type { ArenaDeck } from "@mtgkit/arena";
import { isPrinting, type SetCode } from "@mtgkit/arena/deck";
import {
  cardOf,
  fetchCards,
  fetchCatalogue,
  fetchSets,
  fromScryfall,
  type Card,
  type Catalogue,
  type LookUp
} from "@mtgkit/decklist-tile/decks";
import type { Deck } from "@mtgkit/lexicons";
import {
  createScryfall,
  RateLimitError,
  ScryfallError,
  UnexpectedResponseError,
  type Scryfall
} from "@mtgkit/scrykit";
import { createCardIndex } from "@mtgkit/scrykit/dataset";
import * as v from "valibot";
import { env } from "void/env";
import { kv } from "void/kv";
import { budget } from "../durable-objects/account.ts";
import { cardBy, type Whole } from "./card.ts";
import { cardsFrom, type Cards } from "./cards.ts";

/** Says in the Worker's log that Scryfall could not be asked, and why. The reason is written out as text because the log Cloudflare keeps has an error's stack without its message, and the message is where the status Scryfall answered with is. Cut short, because what Scryfall answers with can be a whole page. */
export const unanswered = (error: unknown): void => {
  console.error(
    "Scryfall could not be asked:",
    (error instanceof Error ? error.message : String(error)).slice(0, 500),
    error
  );
};

// One client for as long as this instance of the Worker runs, across the requests it answers: the pace Scryfall asks for (half a second between card lookups) and its wait after a 429 (30 seconds, or longer where it says) are the client's own. Another instance, elsewhere on Cloudflare's network, keeps its own. Made when first asked for, as the address it asks is the Worker's to say.
let client: Scryfall | undefined;
const scryfall = (): Scryfall => {
  client ??= createScryfall({
    // Scryfall requires a User-Agent that names the application.
    userAgent: "mtgkit-upkeep/0.0 (+https://upkeep.mtgkit.dev)",
    origin: env.SCRYFALL_ORIGIN
  });
  return client;
};

const sleep = async (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

// Worth asking again: an error of Scryfall's own (5xx), or a request that did not arrive. Not a 429, which the client refuses to send again until its wait is over; not a request Scryfall refused for what it asked, or an answer that cannot be read, which would be the same again.
const passing = (error: unknown): boolean =>
  error instanceof ScryfallError
    ? error.status >= 500
    : !(
        error instanceof RateLimitError ||
        error instanceof UnexpectedResponseError ||
        v.isValiError(error)
      );

/** Asks again, a second later and then two seconds after that, when Scryfall answers with an error of its own (5xx) or cannot be reached. For an import, which has nothing to save without Scryfall and can wait a few seconds; a page shows what is kept instead. Never after a 429. The client does not retry by itself, so this is the app's. */
const patiently = async <T>(ask: () => Promise<T>): Promise<T> => {
  for (const wait of [1000, 2000]) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- each try waits for the one before it to fail.
      return await ask();
    } catch (error) {
      if (!passing(error)) {
        throw error;
      }
      console.warn(
        `Scryfall ${error instanceof ScryfallError ? `answered ${error.status}` : "could not be reached"}, asking again in ${wait / 1000} s:`,
        (error instanceof Error ? error.message : String(error)).slice(0, 500)
      );
    }
    // oxlint-disable-next-line no-await-in-loop -- as above.
    await sleep(wait);
  }
  return ask();
};

// The bucket the card index is kept in, where the Worker has one bound (README, "Deploying it"): a developer's machine or a test may not.
const isBucket = (
  value: unknown
): value is {
  get: (
    key: string
  ) => Promise<{ arrayBuffer: () => Promise<ArrayBuffer> } | null>;
} =>
  typeof value === "object" &&
  value !== null &&
  typeof Reflect.get(value, "get") === "function";
const bucket = (): unknown => Reflect.get(bindings, "CARDS");

// One reader for as long as this instance runs, so that requests share its copy of the index's pointer and manifest, read again once a minute.
const index = createCardIndex({
  get: async (key) => {
    const found = bucket();
    // As bytes: the index decodes what is text, and one of its objects, the ids of the search file, is not.
    return isBucket(found)
      ? ((await found.get(key))?.arrayBuffer() ?? null)
      : null;
  }
});

/** The card lookups of one request: the index, then Scryfall (`patiently`, for an import). */
const lookupsWith = (ask: LookUp = fromScryfall(scryfall())): Cards =>
  cardsFrom({
    index: isBucket(bucket()) ? index : undefined,
    budget,
    scryfall: ask
  });

const day = 60 * 60 * 24;

/** Keeps what Scryfall said. A namespace on Cloudflare's free plan takes 1,000 writes a day, and refuses the rest: what Scryfall said is then used once and not kept, rather than lost with the page that asked for it. */
const keep = async (key: string, value: unknown): Promise<void> => {
  try {
    await kv.put(key, value, {
      ttl: 30 * day,
      metadata: { asked: Date.now() }
    });
  } catch (error) {
    console.error("What Scryfall said could not be kept:", key, error);
  }
};

/** What Scryfall said under `key`: used for a day, as Scryfall asks its clients to keep what it says, and asked for again after that. What was said before is kept for 30 days, to be shown when Scryfall cannot be asked again, which leaves a deck that was shown once showing its cards through anything short of a month without Scryfall. */
const kept = async <T>(key: string, ask: () => Promise<T>): Promise<T> => {
  const { value, metadata } = await kv.getWithMetadata<T, { asked?: number }>(
    key
  );
  if (value !== null && Date.now() - (metadata?.asked ?? 0) < day * 1000) {
    return value;
  }
  let fresh;
  try {
    fresh = await ask();
  } catch (error) {
    if (value === null) {
      throw error;
    }
    unanswered(error);
    return value;
  }
  await keep(key, fresh);
  return fresh;
};

/** Scryfall's set codes beside Arena's, for writing a deck back out. They change when a set is released, so a day-old copy is as good, and Scryfall asks its clients to keep one. */
export const sets = async (): Promise<SetCode[]> =>
  kept("scryfall:sets", async () => fetchSets(scryfall()));

// The lookups of an import, which asks Scryfall again when it fails for a moment, since nothing can be saved without it.
const importing = (): Cards =>
  lookupsWith(async (identifiers) =>
    patiently(async () => fromScryfall(scryfall())(identifiers))
  );

/** Every card of an Arena export, for an import, with the set codes the index has (the ones kept from Scryfall where it cannot answer). */
export const catalogueFor = async (deck: ArenaDeck): Promise<Catalogue> => {
  const lookups = importing();
  return fetchCatalogue(
    deck,
    (await lookups.sets()) ?? (await sets()),
    lookups.lookUp
  );
};

/** The cards of these names, asked for as an import's cards are: for an import refused for printings that neither the index nor Scryfall has, to say which of them are of a card that one of them has. A card of two names (Fire // Ice) is asked for by its first, as Scryfall finds it. */
export const cardsNamed = async (names: readonly string[]): Promise<Card[]> =>
  importing().lookUp(
    [...new Set(names.map((name) => name.split(" // ")[0] ?? name))].map(
      (name) => ({ name })
    )
  );

// One entry for each set of cards, whatever deck names them: a deck renamed, or saved twice, asks for nothing new.
const cardsKey = async (deck: Deck): Promise<string> => {
  const named = [
    ...new Set(
      deck.slots.map(({ card }) =>
        isPrinting(card) ? card.scryfallId : `name:${String(card["name"])}`
      )
    )
  ].toSorted();
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(named.join("\n"))
  );
  // The number goes up when what is kept changes: a card kept with more of what Scryfall says, or cards asked for another way, so that what was kept before is not read back as if it were what is kept now.
  return `scryfall:cards:4:${[...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")}`;
};

/** The card of an Oracle id, for the card's own page (src/card.ts): the index's alone, and null where it has none. Nothing when the index cannot answer: Scryfall is not asked in its place, for a page that anyone can open as often as they like. */
export const oracleCard = async (
  oracle: string,
  at: URL
): Promise<Whole | null | undefined> =>
  cardBy({ index: isBucket(bucket()) ? index : undefined, budget }, oracle, at);

/** The card index of one request, for its list of card names (src/names.ts), with its reads charged as a lookup's are. */
export const cardIndex = (): Cards => lookupsWith();

/** The lookups of one request, for `cardsOf`: a page that shows several decks makes one and shares it, so that an index that cannot answer is tried, and said so in the log, once. */
export const cardLookups = (): LookUp => lookupsWith().lookUp;

/** The lookups of the list of everyone's decks (src/public-decks.ts), which are the index's alone: what it does not have is not asked of Scryfall, and the deck is not shown until the index has it. The list is read behind a page, a great many decks at a time when it is new, and Scryfall's own word for lookups of that kind is that they "must use the bulk data files", which is what the index is. */
export const indexLookups = (): LookUp =>
  // oxlint-disable-next-line typescript/require-await -- a lookup is a promise of cards, and this one only refuses.
  lookupsWith(async () => {
    throw new Error("the list of everyone's decks asks Scryfall for no cards");
  }).lookUp;

/** What Scryfall's data says of the cards a saved deck names: their costs, types, text, pictures and where they are legal, which the record does not hold. Looked up in the index, then Scryfall, and kept as the set codes are, so that a deck seen today is not looked up again until tomorrow. */
export const cardsOf = async (
  deck: Deck,
  lookUp: LookUp = cardLookups()
): Promise<Card[]> =>
  kept(await cardsKey(deck), async () => fetchCards(deck, lookUp));

/** Keeps the cards an import was given as the cards of the deck it saved, so that the deck's page, which is shown next, asks for nothing. Only where every card of the deck is a printing the import found: a card named another way is looked up another way for a page, and could come back as another printing of it. */
export const keepCardsOf = async (
  deck: Deck,
  { sets: codes, cards }: Catalogue
): Promise<void> => {
  const found = deck.slots.map((slot) =>
    isPrinting(slot.card) ? cardOf(slot, { sets: codes, cards }) : undefined
  );
  if (found.every((card) => card !== undefined)) {
    await keep(await cardsKey(deck), [...new Set(found)]);
  }
};
