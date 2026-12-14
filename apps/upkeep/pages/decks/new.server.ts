import { parseArena } from "@mtgkit/arena";
import { importArena } from "@mtgkit/arena/deck";
import { saveDeck, type Card } from "@mtgkit/decklist-tile/decks";
import { RateLimitError } from "@mtgkit/scrykit";
import * as v from "valibot";
import { defineHandler, defineHead } from "void";
import { ValidationError } from "void/handler";
import { deckName } from "../../src/name.ts";
import {
  cardsNamed,
  catalogueFor,
  keepCardsOf,
  unanswered
} from "../../src/scryfall.ts";
import { signedIn } from "../../src/session.ts";
import {
  asErrors,
  describe,
  printingNames,
  unfound
} from "../../src/unknown.ts";

export const head = defineHead(() => ({ title: "Import a deck" }));

// Nobody imports a deck signed out: they are sent to the front page to sign in.
export const loader = defineHandler((c) => {
  signedIn(c);
  return {};
});

export const action = defineHandler.withValidator({
  body: v.object({
    arena: v.string(),
    // The deck is called what the form's field says, and nothing else: an export that names itself has filled that field in, where the person could change it.
    name: v.pipe(deckName, v.nonEmpty("Give the deck a name."))
  })
})(async (c, { body: { arena, name } }) => {
  const account = signedIn(c);
  let parsed;
  try {
    parsed = parseArena(arena);
  } catch (error) {
    // The parser says which line it could not read, which is what the person needs to fix.
    throw new ValidationError({
      arena: error instanceof Error ? error.message : "That is not a deck."
    });
  }
  if (parsed.blocks.length === 0) {
    throw new ValidationError({
      arena:
        "Paste a deck first: in MTG Arena, open the deck and choose Export."
    });
  }
  let catalogue;
  try {
    catalogue = await catalogueFor(parsed);
  } catch (error) {
    unanswered(error);
    throw new ValidationError({
      arena:
        error instanceof RateLimitError
          ? `Scryfall, where the cards are looked up, asked for a pause, so nothing was saved. Try again in ${error.seconds === 1 ? "a second" : `${error.seconds} seconds`}.`
          : "The cards could not be looked up on Scryfall just now, so nothing was saved. Try again in a moment."
    });
  }
  // A line that names a card Scryfall does not have would be saved as a card that no app can show, so the import is refused, with every such line and what is wrong with it.
  const missing = unfound(arena, catalogue);
  if (missing.length > 0) {
    // A printing that is not found may be of a card that is, which only asking for the card by its name can say. Not needed to refuse the import: if the asking fails, the lines are refused without saying it.
    const names = printingNames(missing, catalogue);
    let named: Card[] = [];
    if (names.length > 0) {
      try {
        named = await cardsNamed(names);
      } catch (error) {
        unanswered(error);
      }
    }
    throw new ValidationError(
      asErrors(
        describe(missing, {
          ...catalogue,
          cards: [...catalogue.cards, ...named]
        })
      )
    );
  }
  const deck = {
    ...importArena(arena, catalogue, new Date().toISOString()),
    name
  };
  const { uri } = await saveDeck(account, deck);
  await keepCardsOf(deck, catalogue);
  // To the deck's one page, at its public address, so that the address in the person's address bar is one they can share. Written by hand, because `routeUrl` escapes the colons of a DID, which a path has no need to.
  return c.redirect(
    `/at/${account.did}/${uri.slice(uri.lastIndexOf("/") + 1)}`
  );
});
