// Scryfall, as this app asks it: every card of an Arena export when a deck is saved, the set codes when one is written back out, and the cards of a saved deck when it is shown.
import type { ArenaDeck } from "@mtgkit/arena";
import { isPrinting, type SetCode } from "@mtgkit/arena/deck";
import {
  cardOf,
  fetchCards,
  fetchCatalogue,
  fetchSets,
  type Card,
  type Catalogue
} from "@mtgkit/decklist-tile/decks";
import type { Deck } from "@mtgkit/lexicons";
import { env } from "void/env";
import { kv } from "void/kv";

/** Says in the Worker's log that Scryfall could not be asked, and why. The reason is written out as text because the log Cloudflare keeps has an error's stack without its message, and the message is where the status Scryfall answered with is. Cut short, because what Scryfall answers with can be a whole page. */
export const unanswered = (error: unknown): void => {
  console.error(
    "Scryfall could not be asked:",
    (error instanceof Error ? error.message : String(error)).slice(0, 500),
    error
  );
};

/** Scryfall answered 429, Too Many Requests: it is not to be asked again for `seconds`, and is not. */
export class AskedToWaitError extends Error {
  override readonly name = "AskedToWaitError";

  constructor(
    readonly seconds: number,
    message = `Scryfall asked to be left alone for ${seconds} seconds more`
  ) {
    super(message);
  }
}

const sleep = async (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

// What this Worker has been told by Scryfall, kept for as long as the Worker runs, across the requests it answers: when it may next ask, and when it may ask at all.
let next = 0;
let quietUntil = 0;

/** Asks Scryfall as its rules say to: no two requests within half a second of each other, which is the rate of its card lookups, and none at all for as long as a 429 said to wait (30 seconds, where it does not say). A deck list that looks up every deck's cards at once asks one after another. This is the pace of one instance of the Worker: another, elsewhere on Cloudflare's network, keeps its own. */
const politely: typeof fetch = async (input, init) => {
  const at = Math.max(Date.now(), next);
  next = at + 500;
  await sleep(at - Date.now());
  if (Date.now() < quietUntil) {
    throw new AskedToWaitError(Math.ceil((quietUntil - Date.now()) / 1000));
  }
  const response = await fetch(input, init);
  if (response.status === 429) {
    const said = Number(response.headers.get("Retry-After"));
    const seconds = Number.isInteger(said) && said > 0 ? said : 30;
    quietUntil = Date.now() + seconds * 1000;
    throw new AskedToWaitError(
      seconds,
      `Scryfall answered 429 for ${response.url}: ${await response.text()}`
    );
  }
  return response;
};

/** Asks again, a second later and then two seconds after that, when Scryfall answers with an error of its own (5xx) or cannot be reached. For an import, which has nothing to show without Scryfall and can wait a few seconds; a page shows what is kept instead. Never after a 429. The request is asked for as a URL and its options, which can be sent again, as the card lookups ask. */
const patiently: typeof fetch = async (input, init) => {
  for (const wait of [1000, 2000]) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- each try waits for the one before it to fail.
      const response = await politely(input, init);
      if (response.status < 500) {
        return response;
      }
      console.warn(
        `Scryfall answered ${response.status}, asking again in ${wait / 1000} s:`,
        // oxlint-disable-next-line no-await-in-loop -- as above.
        (await response.text()).slice(0, 500)
      );
    } catch (error) {
      if (error instanceof AskedToWaitError) {
        throw error;
      }
      console.warn(
        `Scryfall could not be reached, asking again in ${wait / 1000} s:`,
        error
      );
    }
    // oxlint-disable-next-line no-await-in-loop -- as above.
    await sleep(wait);
  }
  return politely(input, init);
};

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

/** Scryfall's set codes beside Arena's. They change when a set is released, so a day-old copy is as good, and Scryfall asks its clients to keep one. */
export const sets = async (): Promise<SetCode[]> =>
  kept("scryfall:sets", async () => fetchSets(politely, env.SCRYFALL_ORIGIN));

/** Every card of an Arena export, for an import, with the set codes as they are kept. Asked again when Scryfall fails for a moment, since nothing can be saved without it. */
export const catalogueFor = async (deck: ArenaDeck): Promise<Catalogue> =>
  fetchCatalogue(deck, patiently, env.SCRYFALL_ORIGIN, await sets());

// One entry for each set of cards, whatever deck names them: a deck renamed, or saved twice, asks Scryfall nothing new.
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
  return `scryfall:cards:3:${[...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("")}`;
};

/** What Scryfall says of the cards a saved deck names: their costs, types, text, pictures and where they are legal, which the record does not hold. Kept as the set codes are. */
export const cardsOf = async (deck: Deck): Promise<Card[]> =>
  kept(await cardsKey(deck), async () =>
    fetchCards(deck, politely, env.SCRYFALL_ORIGIN)
  );

/** Keeps the cards an import was given as the cards of the deck it saved, so that the deck's page, which is shown next, asks Scryfall nothing. Only where every card of the deck is a printing the import found: a card named another way is looked up another way for a page, and could come back as another printing of it. */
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
