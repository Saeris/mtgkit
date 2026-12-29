import { listDecks, saveDeck } from "@mtgkit/decklist-tile/decks";
import { defineHandler, defineHead, type InferProps } from "void";
import { everyone } from "../durable-objects/account.ts";
import { lookOf } from "../src/look.ts";
import { listPrivate } from "../src/private.ts";
import { ratedBy } from "../src/rated-by.ts";
import { cardLookups, sets } from "../src/scryfall.ts";
import { privateReader, signedIn } from "../src/session.ts";
import { keyOf, together } from "../src/visibility.ts";
import { shown } from "./decks/_everyone";

export type Props = InferProps<typeof loader>;

// Why a sign-in sent the person back here, in words for them. The address says which (`/?problem=…`).
const problems: Record<string, string> = {
  handle:
    "That does not look like a handle. It is the name you sign in with, such as alice.bsky.social.",
  account:
    "No account could be found with that handle. Check the spelling and try again.",
  refused: "The sign-in was not completed. Nothing was changed.",
  ended:
    "You have been signed out: access for this app was removed from your account. Sign in again to carry on.",
  undone:
    "You are no longer signed in, so that was not done. Sign in again to carry on.",
  private:
    "Your account's server would not let this app keep private decks, so nothing was changed. Private decks need a server that keeps data only its account reads, which not every one does yet."
};

// The front page is titled with the app's name alone, outside the template every other page's title is wrapped in (void.config.ts).
export const head = defineHead(() => ({ title: "Upkeep", titleTemplate: "" }));

export const loader = defineHandler(async (c) => {
  const problem = problems[c.req.query("problem") ?? ""];
  if (!c.get("account")) {
    // Whoever is not signed in is shown what needs no sign-in beside the way in: everyone's decks (src/listing.ts).
    return {
      problem,
      did: undefined,
      decks: undefined,
      everyone: (await everyone.find()).decks.map((deck) =>
        shown(deck, "", ratedBy())
      )
    };
  }
  const { did, handle } = signedIn(c);
  const reader = privateReader(c);
  // The account's public decks, and its private ones where it keeps any, as one list (src/visibility.ts).
  const [open, hidden] = await Promise.all([
    listDecks(handle, did),
    reader ? listPrivate(reader) : []
  ]);
  const listed = together(open, hidden);
  // Once for every deck: asked for by each, the set codes were asked of Scryfall as many times at once whenever none were kept.
  const codes = listed.some(({ deck }) => deck) ? await sets() : [];
  // One request's lookups for every deck, so that a card index that cannot answer is tried, and said so in the log, once.
  const lookUp = cardLookups();
  return {
    problem,
    // Whose decks they are, which is what the browser keeps a deck's unsaved changes under.
    did,
    everyone: [],
    decks: await Promise.all(
      listed.map(async ({ uri, deck, visibility }) => {
        const rkey = keyOf(uri);
        return {
          rkey,
          visibility,
          // The deck's one page, at its public address: the address its owner shares is the one in their address bar. Written by hand, because `routeUrl` escapes the colons of a DID, which a path has no need to.
          path: `/at/${did}/${rkey}` as const,
          // A record another tool wrote under the same collection, which this app cannot read as a deck, has none of these.
          name: deck ? (deck.name ?? "Untitled deck") : undefined,
          cards: deck?.slots
            .filter(({ section }) => section === "mainboard")
            .reduce((count, { quantity }) => count + quantity, 0),
          ...(deck ? await lookOf(deck, codes, lookUp) : {})
        };
      })
    )
  };
});

export const actions = {
  // A deck with no cards, to be built by searching: saved at once, so that it has an address and its editor a record to save over, and opened there. It is called something, as a deck has to be to be saved again, and its editor's first field is where it is called something else.
  start: defineHandler(async (c) => {
    const account = signedIn(c);
    const { uri } = await saveDeck(account, {
      $type: "dev.mtgkit.test.deck",
      name: "New deck",
      slots: [],
      createdAt: new Date().toISOString()
    });
    return c.redirect(
      `/at/${account.did}/${uri.slice(uri.lastIndexOf("/") + 1)}/edit`
    );
  })
};
