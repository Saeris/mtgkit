import {
  listVersions,
  PdsError,
  readVersion,
  recordAt,
  updateDeck
} from "@mtgkit/decklist-tile/decks";
import { DECK_VERSION } from "@mtgkit/lexicons";
import { HTTPException } from "hono/http-exception";
import * as v from "valibot";
import { defineHandler, defineHead, type InferProps } from "void";
import { everyone, tiles } from "../../../../durable-objects/account.ts";
import { historyOf, restored } from "../../../../src/history.ts";
import { findDeck } from "../../../../src/public-deck.ts";
import { placedDeck, privateReader } from "../../../../src/session.ts";

export type Props = InferProps<typeof loader>;

// A deck's history, for anyone who has its address: every save that changed it, the last first, each with what it changed. The versions are records in the deck's owner's repository, as public as the deck is, so nobody signs in to read them; they are read from that account's own server, as the deck is. A private deck's versions are in the space the deck is in, and its history is its owner's alone to read, as the deck is.
export const loader = defineHandler(async (c) => {
  const found = await findDeck(
    c.req.param("repo") ?? "",
    c.req.param("rkey") ?? "",
    undefined,
    privateReader(c)
  );
  if (!found) {
    return c.notFound();
  }
  const { did, handle, rkey, read, deck, space } = found;
  if (space !== undefined) {
    c.header("Cache-Control", "private, no-store");
    c.header("X-Robots-Tag", "noindex");
  }
  const { versions, whole } = await listVersions(read, did, rkey, { space });
  return {
    did,
    handle,
    rkey,
    name: deck.name ?? "",
    // Its owner can go back to a version.
    mine: c.get("account")?.did === did,
    // Whether these are all the versions the deck has: an account with a great many, across all its decks, is read only so far back.
    whole,
    entries: historyOf(versions, {
      head: deck.head?.rkey,
      copied: deck.forkedFrom !== undefined,
      whole
    })
  };
});

export const head = defineHead<Props>((_c, { name }) => ({
  title: name === "" ? "History of a deck" : `History of ${name}`
}));

export const actions = {
  // The deck gone back to one of its versions, as a new version made from the one it is at: nothing of the history is taken away, and going back can itself be gone back on. A deck that is already as that version was is left as it is.
  restore: defineHandler.withValidator({
    body: v.object({ at: v.pipe(v.string(), v.nonEmpty()) })
  })(async (c, { body: { at } }) => {
    const { account, rkey, visibility } = await placedDeck(c);
    let found;
    try {
      found = await readVersion(
        account.handle,
        recordAt(account.did, DECK_VERSION, at, account.space)
      );
    } catch (error) {
      if (!(error instanceof PdsError) || error.status >= 500) {
        throw error;
      }
    }
    // A version of another of the account's decks is not this deck's to go back to.
    if (found?.version.deck !== rkey) {
      throw new HTTPException(404, {
        message: "That version is no longer there to go back to."
      });
    }
    const { version } = found;
    const { changed } = await updateDeck(
      account,
      rkey,
      (deck) => restored(deck, version),
      new Date().toISOString(),
      // The day it was saved, as the record has it: a note is read by anyone, in any time zone.
      { message: `Restored the version of ${version.createdAt.slice(0, 10)}` }
    );
    if (changed && visibility === "public") {
      await everyone.changed(account.did);
      await tiles.changed(c.get("account"), rkey);
    }
    return c.redirect(`/at/${account.did}/${rkey}`);
  })
};
