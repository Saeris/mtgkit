import { importArena } from "@mtgkit/arena/deck";
import { openSpace, saveDeck } from "@mtgkit/decklist-tile/decks";
import { DECKBOX, PERSONAL } from "@mtgkit/lexicons";
import * as v from "valibot";
import { defineHandler, defineHead, type InferProps } from "void";
import { ValidationError } from "void/handler";
import { everyone, tiles } from "../../durable-objects/account.ts";
import { readList, resolvedField } from "../../src/import.ts";
import { deckName } from "../../src/name.ts";
import { namesAddress } from "../../src/names.ts";
import { cardIndex, keepCardsOf } from "../../src/scryfall.ts";
import { privateOf } from "../../src/private.ts";
import { signedIn } from "../../src/session.ts";

export const head = defineHead(() => ({ title: "Import a deck" }));

export type Props = InferProps<typeof loader>;

// Nobody imports a deck signed out: they are sent to the front page to sign in. The page is told where the list of every card's name is, which it fetches once a line names a card by its name alone.
export const loader = defineHandler(async (c) => {
  signedIn(c);
  return { names: (await namesAddress(cardIndex())) ?? null };
});

export const action = defineHandler.withValidator({
  body: v.object({
    arena: v.string(),
    // The deck is called what the form's field says, and nothing else: an export that names itself has filled that field in, where the person could change it.
    name: v.pipe(deckName, v.nonEmpty("Give the deck a name.")),
    resolved: resolvedField,
    // Who may see the deck: anyone, as a deck saved without a word of it is, or its owner alone (src/private.ts).
    visibility: v.optional(v.picklist(["public", "private"]))
  })
})(async (c, { body: { arena, name, resolved: sent, visibility } }) => {
  const account = signedIn(c);
  // Asked for by an account the app keeps no private decks for, the deck is not saved at all: saved where it can be, it would be public, which is the one thing its owner said it was not to be.
  if (visibility === "private" && c.get("account")?.privately !== true) {
    throw new ValidationError({
      arena:
        "This deck was not saved: it was to be private, and this app does not have your account's leave to keep private decks."
    });
  }
  const { text, catalogue } = await readList(arena, sent);
  const deck = {
    ...importArena(text, catalogue, new Date().toISOString()),
    name
  };
  if (visibility === "private") {
    // The space is made the first time it is written to, and is there every time after.
    await openSpace(account, DECKBOX, PERSONAL);
  }
  const { uri } = await saveDeck(
    visibility === "private" ? privateOf(account) : account,
    deck
  );
  // What the deck's cards say is Scryfall's, kept under the cards' own ids and nothing of whose deck they are in (src/scryfall.ts), so a private deck's are kept as a public one's are.
  await keepCardsOf(deck, catalogue);
  const rkey = uri.slice(uri.lastIndexOf("/") + 1);
  // A private deck is in nobody's list and has no tile: both are public.
  if (visibility !== "private") {
    await everyone.changed(account.did);
    await tiles.changed(c.get("account"), rkey);
  }
  // To the deck's one page, at its own address, so that the address in the person's address bar is one they can share where the deck is theirs to share. Written by hand, because `routeUrl` escapes the colons of a DID, which a path has no need to.
  return c.redirect(`/at/${account.did}/${rkey}`);
});
