import { listDecks, viewDeck, type Card } from "@mtgkit/decklist-tile/decks";
import type { Deck } from "@mtgkit/lexicons";
import { defineHandler, defineHead, type InferProps } from "void";
import { legalityOf } from "../src/legality.ts";
import { cardsOf, sets } from "../src/scryfall.ts";
import { signedIn } from "../src/session.ts";

export type Props = InferProps<typeof loader>;

// Why a sign-in sent the person back here, in words for them. The address says which (`/?problem=…`).
const problems: Record<string, string> = {
  handle:
    "That does not look like a handle. It is the name you sign in with, such as alice.bsky.social.",
  account:
    "No account could be found with that handle. Check the spelling and try again.",
  refused: "The sign-in was not completed. Nothing was changed.",
  ended:
    "You have been signed out: access for this app was removed from your account. Sign in again to carry on."
};

/** What tells one deck from another in the list: the art that stands for it, its colours, and the first format it is legal in. Scryfall's, so without Scryfall a deck is listed by its name and size alone. */
const lookOf = async (
  deck: Deck
): Promise<{
  cover: ReturnType<typeof viewDeck>["cover"];
  colours: string[];
  format: string | undefined;
}> => {
  let cards: Card[] = [];
  try {
    cards = await cardsOf(deck);
  } catch (error) {
    console.error("Scryfall could not be asked", error);
  }
  const { cover, colours } = viewDeck(deck, { sets: await sets(), cards });
  return {
    cover,
    colours,
    format: legalityOf(deck, cards).find(({ legal }) => legal)?.name
  };
};

// The front page is titled with the app's name alone, outside the template every other page's title is wrapped in (void.config.ts).
export const head = defineHead(() => ({ title: "Upkeep", titleTemplate: "" }));

export const loader = defineHandler(async (c) => {
  const problem = problems[c.req.query("problem") ?? ""];
  if (!c.get("account")) {
    return { problem, decks: undefined };
  }
  const { did, handle } = signedIn(c);
  return {
    problem,
    decks: await Promise.all(
      (await listDecks(handle, did)).map(async ({ uri, deck }) => ({
        rkey: uri.slice(uri.lastIndexOf("/") + 1),
        // A record another tool wrote under the same collection, which this app cannot read as a deck, has none of these.
        name: deck ? (deck.name ?? "Untitled deck") : undefined,
        cards: deck?.slots
          .filter(({ section }) => section === "mainboard")
          .reduce((count, { quantity }) => count + quantity, 0),
        ...(deck ? await lookOf(deck) : {})
      }))
    )
  };
});
