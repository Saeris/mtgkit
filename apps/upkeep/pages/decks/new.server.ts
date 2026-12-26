import { importArena } from "@mtgkit/arena/deck";
import { saveDeck } from "@mtgkit/decklist-tile/decks";
import * as v from "valibot";
import { defineHandler, defineHead, type InferProps } from "void";
import { everyone, tiles } from "../../durable-objects/account.ts";
import { readList, resolvedField } from "../../src/import.ts";
import { deckName } from "../../src/name.ts";
import { namesAddress } from "../../src/names.ts";
import { cardIndex, keepCardsOf } from "../../src/scryfall.ts";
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
    resolved: resolvedField
  })
})(async (c, { body: { arena, name, resolved: sent } }) => {
  const account = signedIn(c);
  const { text, catalogue } = await readList(arena, sent);
  const deck = {
    ...importArena(text, catalogue, new Date().toISOString()),
    name
  };
  const { uri } = await saveDeck(account, deck);
  await keepCardsOf(deck, catalogue);
  const rkey = uri.slice(uri.lastIndexOf("/") + 1);
  await everyone.changed(account.did);
  await tiles.changed(c.get("account"), rkey);
  // To the deck's one page, at its public address, so that the address in the person's address bar is one they can share. Written by hand, because `routeUrl` escapes the colons of a DID, which a path has no need to.
  return c.redirect(`/at/${account.did}/${rkey}`);
});
