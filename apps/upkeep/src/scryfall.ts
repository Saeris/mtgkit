// Scryfall, as this app asks it: every card of an Arena export when a deck is saved, the set codes when one is written back out, and the cards of a saved deck when it is shown.
import type { ArenaDeck } from "@mtgkit/arena";
import { isPrinting, type SetCode } from "@mtgkit/arena/deck";
import {
  fetchCards,
  fetchCatalogue,
  fetchSets,
  type Card,
  type Catalogue
} from "@mtgkit/decklist-tile/decks";
import type { Deck } from "@mtgkit/lexicons";
import { env } from "void/env";
import { kv } from "void/kv";

export const catalogueFor = async (deck: ArenaDeck): Promise<Catalogue> =>
  fetchCatalogue(deck, fetch, env.SCRYFALL_ORIGIN);

/** Scryfall's set codes beside Arena's. They change when a set is released, so a day-old copy is as good, and Scryfall asks its clients to keep one. */
export const sets = async (): Promise<SetCode[]> => {
  const kept = await kv.get<SetCode[]>("scryfall:sets");
  if (kept) {
    return kept;
  }
  const fresh = await fetchSets(fetch, env.SCRYFALL_ORIGIN);
  await kv.put("scryfall:sets", fresh, { ttl: 60 * 60 * 24 });
  return fresh;
};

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

/** What Scryfall says of the cards a saved deck names: their costs, types, text, pictures and where they are legal, which the record does not hold. Kept for a day, as the set codes are. */
export const cardsOf = async (deck: Deck): Promise<Card[]> => {
  const key = await cardsKey(deck);
  const kept = await kv.get<Card[]>(key);
  if (kept) {
    return kept;
  }
  const fresh = await fetchCards(deck, fetch, env.SCRYFALL_ORIGIN);
  await kv.put(key, fresh, { ttl: 60 * 60 * 24 });
  return fresh;
};
