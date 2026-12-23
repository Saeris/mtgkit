// An Arena export read as a deck's cards, for an import and for a deck's list edited as text: each line's card looked up, a line that names a card by a name Scryfall does not write read as the card it names, and the text refused, with every line that is wrong and why, when it is not a deck whose every card is known.
import { parseArena } from "@mtgkit/arena";
import { findCard } from "@mtgkit/arena/deck";
import type { Card, Catalogue } from "@mtgkit/decklist-tile/decks";
import { RateLimitError } from "@mtgkit/scrykit";
import { createNameMatcher } from "@mtgkit/scrykit/dataset";
import * as v from "valibot";
import { ValidationError } from "void/handler";
import { catalogueFor, cardsNamed, unanswered } from "./scryfall.ts";
import {
  asErrors,
  describe,
  printingNames,
  renamed,
  renames,
  resolved,
  unfound
} from "./unknown.ts";

/** The card the page read each line's name as (`resolutions`), which a form sent without the page's script, or by a page without the list of names, does not have. What is not that is read as nothing: the lines are then read as they are written. */
export const resolvedField = v.fallback(
  v.array(
    v.object({
      line: v.pipe(v.number(), v.integer(), v.minValue(1)),
      written: v.string(),
      name: v.pipe(v.string(), v.nonEmpty(), v.maxLength(200))
    })
  ),
  []
);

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

/** The text, with each line that named a card by a name Scryfall does not write so naming the card it was read as, and every card it names. Refused with a `ValidationError` on the field `arena`. */
export const readList = async (
  arena: string,
  sent: v.InferOutput<typeof resolvedField>
): Promise<{ text: string; catalogue: Catalogue }> => {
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
  // A line that names a card by a name Scryfall does not write so is read as the card it names: as the page read it, against every card's name, while the line says what the page read; otherwise against the cards found, for a name written in another case, since Scryfall and the index find a name in any case. The import matches no name against every card's itself: making that matcher would spend more of the Worker's CPU time than the free plan lets a request. The cards the lines are read as are looked up as any name is, and a line whose card is still not found is refused as written.
  let text = arena;
  let missing = unfound(arena, catalogue);
  const byName = missing.filter(({ card }) => card.set === undefined);
  if (byName.length > 0) {
    const names = resolved(arena, byName, sent);
    for (const [line, card] of renames(
      byName.filter(({ at }) => !names.has(at)),
      createNameMatcher(catalogue.cards.map(({ name: found }) => found))
    )) {
      names.set(line, card);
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
  // A line that names a card Scryfall does not have would be saved as a card that no app can show, so the text is refused, with every such line and what is wrong with it.
  if (missing.length > 0) {
    // A printing that is not found may be of a card that is, which only asking for the card by its name can say. Not needed to refuse the text: if the asking fails, the lines are refused without saying it.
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
  return { text, catalogue };
};
