import { exportArena, importArena } from "@mtgkit/arena/deck";
import {
  PdsError,
  readDeckVersion,
  updateDeck
} from "@mtgkit/decklist-tile/decks";
import { DECK } from "@mtgkit/lexicons";
import * as v from "valibot";
import { defineHandler, defineHead, type InferProps } from "void";
import { ValidationError } from "void/handler";
import { edited, unlisted } from "../../../../src/edit.ts";
import { readList, resolvedField } from "../../../../src/import.ts";
import { deckName } from "../../../../src/name.ts";
import { namesAddress } from "../../../../src/names.ts";
import { cardIndex, keepCardsOf, sets } from "../../../../src/scryfall.ts";
import { ownDeck, signedIn } from "../../../../src/session.ts";

export type Props = InferProps<typeof loader>;

// A deck's list as text, to be edited by its owner: the text Arena would export, in the field the import has, with the same help as it is typed. The deck is read from its owner's own server, as it is now, with the version read, which the save names so that a deck changed somewhere else since is not written over.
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
  const { account } = ownDeck(c);
  let found;
  try {
    found = await readDeckVersion(
      account.handle,
      `at://${did}/${DECK}/${rkey}`
    );
  } catch (error) {
    // No such deck, or a record this app cannot read as one.
    if (error instanceof PdsError && error.status < 500) {
      return c.notFound();
    }
    throw error;
  }
  const { deck, cid } = found;
  return {
    did,
    rkey,
    name: deck.name ?? "",
    arena: exportArena(deck, { sets: await sets() }),
    cid,
    // What another app wrote that the list cannot show, which the page says is kept.
    unlisted: unlisted(deck),
    names: (await namesAddress(cardIndex())) ?? null
  };
});

export const head = defineHead<Props>((_c, { name }) => ({
  title: name === "" ? "Edit a deck" : `Edit ${name}`
}));

export const action = defineHandler.withValidator({
  body: v.object({
    arena: v.string(),
    name: v.pipe(deckName, v.nonEmpty("Give the deck a name.")),
    resolved: resolvedField,
    // The version of the deck the page was given, which is the one its list was edited from.
    cid: v.pipe(v.string(), v.nonEmpty())
  })
})(async (c, { body: { arena, name, resolved: sent, cid } }) => {
  const { account, rkey } = ownDeck(c);
  const { text, catalogue } = await readList(arena, sent);
  const now = new Date().toISOString();
  const listed = importArena(text, catalogue, now);
  try {
    await updateDeck(
      account,
      rkey,
      (before) => edited(before, listed.slots, name),
      now,
      { from: cid }
    );
  } catch (error) {
    // Another app, or another tab of this one, changed the deck after this page read it. Saved, the list would undo that change unseen.
    if (error instanceof PdsError && error.code === "InvalidSwap") {
      throw new ValidationError({
        arena:
          "This deck was changed somewhere else after this page opened it, so nothing was saved. Copy your list, then reload the page to start from the deck as it is now."
      });
    }
    throw error;
  }
  // The deck's cards are the list's, whatever else of it was kept, so the deck's page, shown next, asks for nothing.
  await keepCardsOf(listed, catalogue);
  // Back to the deck's page, which shows it as it now is.
  return c.redirect(`/at/${account.did}/${rkey}`);
});
