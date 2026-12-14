import { parseArena } from "@mtgkit/arena";
import { findCard, importArena } from "@mtgkit/arena/deck";
import {
  saveDeck,
  type Card,
  type Catalogue
} from "@mtgkit/decklist-tile/decks";
import { RateLimitError } from "@mtgkit/scrykit";
import { createNameMatcher } from "@mtgkit/scrykit/dataset";
import * as v from "valibot";
import { defineHandler, defineHead, type InferProps } from "void";
import { ValidationError } from "void/handler";
import { deckName } from "../../src/name.ts";
import { liveMatcher, namesAddress } from "../../src/names.ts";
import {
  cardIndex,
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
  renamed,
  renames,
  unfound
} from "../../src/unknown.ts";

export const head = defineHead(() => ({ title: "Import a deck" }));

export type Props = InferProps<typeof loader>;

// Nobody imports a deck signed out: they are sent to the front page to sign in. The page is told where the list of every card's name is, which it fetches once a line names a card by its name alone.
export const loader = defineHandler(async (c) => {
  signedIn(c);
  return { names: (await namesAddress(cardIndex())) ?? null };
});

/** Why nothing was saved when the cards could not be looked up. */
const unreachable = (error: unknown): ValidationError => {
  unanswered(error);
  return new ValidationError({
    arena:
      error instanceof RateLimitError
        ? `Scryfall, where the cards are looked up, asked for a pause, so nothing was saved. Try again in ${error.seconds === 1 ? "a second" : `${error.seconds} seconds`}.`
        : "The cards could not be looked up on Scryfall just now, so nothing was saved. Try again in a moment."
  });
};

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
  let catalogue: Catalogue;
  try {
    catalogue = await catalogueFor(parsed);
  } catch (error) {
    throw unreachable(error);
  }
  // A line that names a card by a name Scryfall does not write so is read as the card it names: first against the cards found, since Scryfall and the index find a name in any case; then against every card's name, for a name without its accents or its apostrophe, or a slip away from a card's, which is read as the nearest card, as the page warned. The list of every name is read only when the cards found do not answer, since making its matcher is most of what this request may spend of the Worker's CPU time. Without it, only the case is forgiven, as before.
  let text = arena;
  let missing = unfound(arena, catalogue);
  const byName = missing.filter(({ card }) => card.set === undefined);
  if (byName.length > 0) {
    const names = renames(
      byName,
      createNameMatcher(catalogue.cards.map(({ name: card }) => card)),
      { nearest: false }
    );
    const rest = byName.filter(({ at }) => !names.has(at));
    const matcher =
      rest.length === 0
        ? undefined
        : await liveMatcher(cardIndex(), c.req.url, (work) => {
            c.executionCtx.waitUntil(work);
          });
    for (const [at, card] of matcher
      ? renames(rest, matcher, { nearest: true })
      : []) {
      names.set(at, card);
    }
    const asking = [...new Set(names.values())].filter(
      (card) => findCard(catalogue, { name: card }) === undefined
    );
    if (asking.length > 0) {
      try {
        catalogue = {
          ...catalogue,
          cards: [...catalogue.cards, ...(await cardsNamed(asking))]
        };
      } catch (error) {
        throw unreachable(error);
      }
    }
    // What is refused is said as the person wrote it.
    const written = arena.split("\n");
    text = renamed(arena, names);
    missing = unfound(text, catalogue).map((line) => ({
      ...line,
      card: { ...line.card, raw: written[line.at - 1]?.trim() ?? line.card.raw }
    }));
  }
  // A line that names a card Scryfall does not have would be saved as a card that no app can show, so the import is refused, with every such line and what is wrong with it.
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
    ...importArena(text, catalogue, new Date().toISOString()),
    name
  };
  const { uri } = await saveDeck(account, deck);
  await keepCardsOf(deck, catalogue);
  // To the deck's one page, at its public address, so that the address in the person's address bar is one they can share. Written by hand, because `routeUrl` escapes the colons of a DID, which a path has no need to.
  return c.redirect(
    `/at/${account.did}/${uri.slice(uri.lastIndexOf("/") + 1)}`
  );
});
