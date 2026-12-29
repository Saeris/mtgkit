import { importArena } from "@mtgkit/arena/deck";
import {
  PdsError,
  placeOf,
  readDeckVersion,
  recordAt,
  updateDeck,
  type Card
} from "@mtgkit/decklist-tile/decks";
import { DECK, format, slot } from "@mtgkit/lexicons";
import * as v from "valibot";
import {
  defineHandler,
  defineHead,
  definePageAction,
  type InferProps
} from "void";
import { ValidationError } from "void/handler";
import { everyone, tiles } from "../../../../durable-objects/account.ts";
import { readList, resolvedField } from "../../../../src/import.ts";
import { deckName } from "../../../../src/name.ts";
import { namesAddress } from "../../../../src/names.ts";
import { withOurPictures } from "../../../../src/pictures.ts";
import {
  cardIndex,
  cardLookups,
  cardsOf,
  sets,
  unanswered
} from "../../../../src/scryfall.ts";
import { searchAddresses } from "../../../../src/search.ts";
import { ownDeck, placedDeck, signedIn } from "../../../../src/session.ts";

export type Props = InferProps<typeof loader>;

// A deck, to be changed by its owner: its page as anyone sees it, with a way to change each card on it, worked out in the browser as it changes and saved as one change. The deck is read from its owner's own server, as it is now, with the version read, which the save names so that a deck changed somewhere else since is not written over. With it come its cards as Scryfall has them, with the addresses of their pictures already made this app's, since the browser has no key to make them with.
export const loader = defineHandler(async (c) => {
  const { did } = signedIn(c);
  const repo = c.req.param("repo") ?? "";
  const rkey = c.req.param("rkey") ?? "";
  // Someone else's deck has nothing here for them: its page has everything they may do with it.
  if (
    repo !== did &&
    repo.toLowerCase() !== c.get("account")?.handle.toLowerCase()
  ) {
    return c.redirect(`/at/${repo}/${rkey}`);
  }
  // Wherever it is: a private deck is edited as a public one is, and saved back to where it was read from.
  const { account, visibility } = await placedDeck(c);
  let found;
  try {
    found = await readDeckVersion(
      account.handle,
      recordAt(did, DECK, rkey, account.space)
    );
  } catch (error) {
    // No such deck, or a record this app cannot read as one.
    if (error instanceof PdsError && error.status < 500) {
      return c.notFound();
    }
    throw error;
  }
  const { deck, cid } = found;
  const index = cardIndex();
  // Without Scryfall the deck is still there to change, by its cards' names alone, as its page shows it.
  let cards: Card[] = [];
  try {
    cards = await cardsOf(deck);
  } catch (error) {
    unanswered(error);
  }
  return {
    did,
    rkey,
    cid,
    visibility,
    // Whether the deck was copied from one only its owner can see, which it would no longer name once made public (pages/decks/_move.tsx).
    hidden:
      deck.forkedFrom !== undefined &&
      placeOf(deck.forkedFrom.uri).space !== undefined,
    name: deck.name ?? "",
    slots: deck.slots,
    // The format the deck says it is for, or none.
    format: deck.format ?? "",
    createdAt: deck.createdAt,
    codes: await sets(),
    cards: cards.map(withOurPictures),
    names: (await namesAddress(index)) ?? null,
    search: (await searchAddresses(index)) ?? null
  };
});

export const head = defineHead<Props>((_c, { name }) => ({
  title: name === "" ? "Edit a deck" : `Edit ${name}`
}));

export const actions = {
  // The draft, saved over the deck as one change. The slots are the record's own, as the page changed them, so what another app wrote of a card stays with it; and whatever the page does not show of the deck (what was written of it, where it came from) is kept.
  default: defineHandler.withValidator({
    body: v.object({
      name: v.pipe(deckName, v.nonEmpty("Give the deck a name.")),
      slots: v.array(slot),
      // The format the deck is for, or empty for none. A page from before decks said theirs sends nothing, and the deck's is then left as it is.
      format: v.optional(v.union([v.literal(""), format])),
      // The version of the deck the page was given, which is the one the draft was made from.
      cid: v.pipe(v.string(), v.nonEmpty()),
      // What its owner says changed, kept with the version this save makes (the deck's history shows it).
      message: v.optional(
        v.pipe(
          v.string(),
          v.trim(),
          v.maxGraphemes(300, "Keep the note to 300 characters.")
        )
      )
    })
  })(async (c, { body: { name, slots, format: built, cid, message } }) => {
    const { account, rkey, visibility } = await placedDeck(c);
    let changed;
    try {
      ({ changed } = await updateDeck(
        account,
        rkey,
        ({ format: was, ...before }) => {
          const now = built ?? was;
          return {
            ...before,
            name,
            slots,
            ...(now === undefined || now === "" ? {} : { format: now })
          };
        },
        new Date().toISOString(),
        { from: cid, ...(message ? { message } : {}) }
      ));
    } catch (error) {
      // Another app, or another tab of this one, changed the deck after this page read it. Saved, the draft would undo that change unseen.
      if (error instanceof PdsError && error.code === "InvalidSwap") {
        throw new ValidationError({
          slots:
            "This deck was changed somewhere else after this page opened it, so nothing was saved. Your changes are kept in this browser: reload the page to see the deck as it is now, with your changes over it to save or discard."
        });
      }
      throw error;
    }
    // A save that changed nothing wrote nothing (`updateDeck`), and there is nothing new for the list of everyone's decks to read.
    if (changed && visibility === "public") {
      await everyone.changed(account.did);
      await tiles.changed(c.get("account"), rkey);
    }
    // Back to the deck's page, which shows it as it now is.
    return c.redirect(`/at/${account.did}/${rkey}`);
  }),

  // A list as text, read as the cards of a deck and not saved: the page puts them in the draft, as it does any change. Its errors are an import's, line by line.
  read: definePageAction(
    defineHandler.withValidator({
      body: v.object({ arena: v.string(), resolved: resolvedField })
    })(async (c, { body: { arena, resolved } }) => {
      // The loader does not run for this: only the deck's owner reads lists here, as only they save them.
      ownDeck(c);
      const { text, catalogue } = await readList(arena, resolved);
      const { name, slots } = importArena(
        text,
        catalogue,
        new Date().toISOString()
      );
      return {
        ...(name === undefined ? {} : { name }),
        slots,
        cards: catalogue.cards.map(withOurPictures)
      };
    }),
    { reload: false }
  ),

  // The cards a search found, as Scryfall has them: a search's row names a card and the printing that stands for it, and a deck's slot says more of that printing (its set, its number, its language), as its row on the page shows more (what it says, its pictures). Looked up as a deck's cards are, in the index first.
  cards: definePageAction(
    defineHandler.withValidator({
      body: v.object({
        ids: v.pipe(v.array(v.pipe(v.string(), v.uuid())), v.maxLength(75))
      })
    })(async (c, { body: { ids } }) => {
      ownDeck(c);
      const cards = await cardLookups()(ids.map((id) => ({ id })));
      return { cards: cards.map(withOurPictures) };
    }),
    { reload: false }
  )
};
