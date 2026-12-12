import { DECK } from "@mtgkit/lexicons";
import { exportArena } from "@mtgkit/arena/deck";
import {
  deleteDeck,
  PdsError,
  readDeck,
  updateDeck,
  viewDeck,
  type Card
} from "@mtgkit/decklist-tile/decks";
import * as v from "valibot";
import { defineHandler, defineHead, type InferProps } from "void";
import { ValidationError } from "void/handler";
import { legalityOf } from "../../src/legality.ts";
import { cardsOf, sets } from "../../src/scryfall.ts";
import { signedIn } from "../../src/session.ts";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async (c) => {
  const account = signedIn(c);
  const rkey = c.req.param("rkey");
  if (rkey === undefined) {
    return c.notFound();
  }
  const uri = `at://${account.did}/${DECK}/${rkey}`;
  let deck;
  try {
    deck = await readDeck(account.handle, uri);
  } catch (error) {
    // No such record, or none this app can read as a deck: either way there is no deck at this address.
    if (error instanceof PdsError && error.code === "RecordNotFound") {
      return c.notFound();
    }
    throw error;
  }
  const codes = await sets();
  // The record names its cards; what they cost and say is Scryfall's. Without Scryfall the deck is still the person's and still shown, by its cards' names alone.
  let cards: Card[] = [];
  try {
    cards = await cardsOf(deck);
  } catch (error) {
    console.error("Scryfall could not be asked", error);
  }
  return {
    uri,
    // The deck's own page, which anyone can open: what sharing it gives out. Written by hand, because `routeUrl` escapes the colons of a DID, which a path has no need to.
    path: `/at/${account.did}/${rkey}`,
    name: deck.name ?? "Untitled deck",
    createdAt: deck.createdAt,
    updatedAt: deck.updatedAt,
    view: viewDeck(deck, { sets: codes, cards }),
    formats: legalityOf(deck, cards),
    arena: exportArena(deck, { sets: codes })
  };
});

export const head = defineHead<Props>((_c, { name }) => ({ title: name }));

// What the lexicon lets a deck be called.
const LONG = "A deck's name can be 128 characters at most.";

export const actions = {
  rename: defineHandler.withValidator({
    body: v.object({
      name: v.pipe(
        v.string(),
        v.trim(),
        v.nonEmpty("Give the deck a name."),
        v.maxGraphemes(128, LONG),
        v.maxBytes(1280, LONG)
      )
    })
  })(async (c, { body: { name } }) => {
    const account = signedIn(c);
    const rkey = c.req.param("rkey");
    if (rkey === undefined) {
      return c.notFound();
    }
    try {
      await updateDeck(
        account,
        rkey,
        (deck) => ({ ...deck, name }),
        new Date().toISOString()
      );
    } catch (error) {
      // The record is the account's, and another app, or another tab of this one, may have changed it since this page read it.
      if (error instanceof PdsError && error.code === "InvalidSwap") {
        throw new ValidationError({
          name: "This deck was changed somewhere else just now. Reload the page and try again."
        });
      }
      throw error;
    }
    // Nothing to answer: the page is read again, with the new name.
    return undefined;
  }),

  delete: defineHandler(async (c) => {
    const account = signedIn(c);
    const rkey = c.req.param("rkey");
    if (rkey === undefined) {
      return c.notFound();
    }
    await deleteDeck(account, rkey);
    return c.redirect("/");
  })
};
