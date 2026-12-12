import { exportArena } from "@mtgkit/arena/deck";
import { isActorIdentifier } from "@atcute/lexicons/syntax";
import {
  PdsError,
  readDeck,
  reader,
  viewDeck,
  type Card
} from "@mtgkit/decklist-tile/decks";
import { DECK } from "@mtgkit/lexicons";
import { defineHandler, defineHead, type InferProps } from "void";
import { legalityOf } from "../../../src/legality.ts";
import { actorResolver } from "../../../src/oauth.ts";
import { cardsOf, sets } from "../../../src/scryfall.ts";

export type Props = InferProps<typeof loader>;

// A deck at its own address, for anyone who has it: `/at/<handle or DID>/<record key>`, as the record's `at://` address has them. Deck records are public, so nobody signs in to see one: it is read from its account's own server, as any app would read it.
export const loader = defineHandler(async (c) => {
  const repo = c.req.param("repo") ?? "";
  const rkey = c.req.param("rkey") ?? "";
  if (!isActorIdentifier(repo) || rkey === "") {
    return c.notFound();
  }
  let actor;
  let deck;
  try {
    actor = await actorResolver().resolve(repo);
    deck = await readDeck(
      reader(actor.pds.replace(/\/$/u, "")),
      `at://${actor.did}/${DECK}/${rkey}`
    );
  } catch (error) {
    // An account's server that is failing is not a deck that is not there.
    if (error instanceof PdsError && error.status >= 500) {
      throw error;
    }
    // No such account, no such record, or a record this app cannot read as a deck: to whoever followed the link, there is no deck here.
    console.error("no deck could be read", repo, rkey, error);
    return c.notFound();
  }
  const codes = await sets();
  // As on the owner's page: without Scryfall the deck is still shown, by its cards' names alone.
  let cards: Card[] = [];
  try {
    cards = await cardsOf(deck);
  } catch (error) {
    console.error("Scryfall could not be asked", error);
  }
  return {
    did: actor.did,
    // An account whose handle does not lead back to it has none to show.
    handle: actor.handle === "handle.invalid" ? undefined : actor.handle,
    rkey,
    // Whether the deck is the viewer's own, which is all that being signed in changes here.
    mine: c.get("account")?.did === actor.did,
    view: viewDeck(deck, { sets: codes, cards }),
    formats: legalityOf(deck, cards),
    arena: exportArena(deck, { sets: codes })
  };
});

export const head = defineHead<Props>((c, { view, handle }) => {
  const description = `${view.summary}. A Magic: The Gathering deck${handle === undefined ? "" : ` by @${handle}`}.`;
  return {
    title: view.name,
    meta: [
      { name: "description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:title", content: view.name },
      { property: "og:description", content: description },
      { property: "og:url", content: c.req.url }
    ]
  };
});
